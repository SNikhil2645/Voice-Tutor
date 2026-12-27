import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { completeGeminiText, getActiveTextProvider, isGeminiConfigured } from '@/lib/ai/gemini';
import { completeOllamaText } from '@/lib/ai/ollama';
import { quizGenerateRequestSchema } from '@/lib/validation/chat';
import type { MasteryQuiz, QuizMCQQuestion, QuizQuestion, QuizShortQuestion } from '@/types/quiz';

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function normalizeQuiz(raw: Record<string, unknown> | null): MasteryQuiz | null {
  if (!raw || !Array.isArray(raw.questions)) return null;

  const topic =
    typeof raw.topic === 'string' && raw.topic.trim().length > 0
      ? raw.topic.trim()
      : 'Recent Topic';

  const mcqs: QuizMCQQuestion[] = [];
  let shortQuestion: QuizShortQuestion | null = null;

  for (let i = 0; i < raw.questions.length; i += 1) {
    const item = raw.questions[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;

    const questionText = typeof item.question === 'string' ? item.question.trim() : '';
    const concept =
      typeof item.concept === 'string' && item.concept.trim() ? item.concept.trim() : topic;

    if (!questionText) continue;

    if (item.type === 'short' && !shortQuestion) {
      shortQuestion = {
        id: `q_short_${i}`,
        type: 'short',
        concept,
        question: questionText,
        sampleAnswer:
          typeof item.sampleAnswer === 'string' ? item.sampleAnswer.trim() : '',
        keyPoints: Array.isArray(item.keyPoints)
          ? item.keyPoints.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          : [],
      };
      continue;
    }

    if (Array.isArray(item.options) && item.options.length >= 4 && mcqs.length < 4) {
      const options = item.options.slice(0, 4).map((o) => String(o).trim()) as [
        string,
        string,
        string,
        string,
      ];
      if (options.some((o) => o.length === 0)) continue;

      const rawIdx = Number(item.correctIndex);
      const correctIndex =
        Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < 4 ? rawIdx : 0;
      const explanation =
        typeof item.explanation === 'string' && item.explanation.trim().length > 0
          ? item.explanation.trim()
          : `The correct answer is "${options[correctIndex]}".`;

      mcqs.push({
        id: `q_mcq_${mcqs.length + 1}`,
        type: 'mcq',
        concept,
        question: questionText,
        options,
        correctIndex,
        explanation,
      });
    }
  }

  if (mcqs.length < 2) return null;

  if (!shortQuestion) {
    shortQuestion = {
      id: 'q_short_final',
      type: 'short',
      concept: topic,
      question: `In your own words, explain the main idea of ${topic} and why it matters.`,
      sampleAnswer: '',
      keyPoints: [],
    };
  }

  const questions: QuizQuestion[] = [...mcqs.slice(0, 4), shortQuestion];
  return { topic, questions };
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = quizGenerateRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Conversation messages are required to generate a quiz.' },
        { status: 400 }
      );
    }

    const transcript = parsed.data.messages
      .filter((m) => m.role !== 'system')
      .slice(-14)
      .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.content.slice(0, 800)}`)
      .join('\n\n');

    const systemPrompt = `You are a skilled tutor creating a concise 5-question mastery check based strictly on the conversation transcript.
Return ONLY valid JSON with this exact shape:
{
  "topic": "Short 2-5 word topic name",
  "questions": [
    {
      "type": "mcq",
      "concept": "Short concept label",
      "question": "Clear question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "1-2 sentence explanation of why the correct option is right."
    },
    {
      "type": "short",
      "concept": "Short concept label",
      "question": "In your own words, explain...",
      "sampleAnswer": "Concise ideal answer.",
      "keyPoints": ["key idea 1", "key idea 2"]
    }
  ]
}
Rules:
- Exactly 4 "mcq" items followed by exactly 1 "short" item (5 items total).
- Test genuine understanding from the conversation's exact topic, not trivia.
- Every MCQ must have exactly 4 distinct options and a valid correctIndex (0, 1, 2, or 3).
- No markdown fences, no extra prose outside JSON.`;

    const userPrompt = `Create a 5-question mastery check from this conversation:\n\n${transcript}`;

    const provider = getActiveTextProvider();
    let rawOutput = '';

    if (provider === 'gemini') {
      if (!isGeminiConfigured()) {
        return NextResponse.json(
          { error: 'GEMINI_API_KEY is not configured on the server.' },
          { status: 503 }
        );
      }
      rawOutput = await completeGeminiText(systemPrompt, userPrompt, { json: true });
    } else {
      rawOutput = await completeOllamaText(systemPrompt, userPrompt, { json: true });
    }

    const quiz = normalizeQuiz(extractJsonObject(rawOutput));
    if (!quiz) {
      return NextResponse.json(
        { error: 'The model returned an unexpected quiz format. Please try again.' },
        { status: 502 }
      );
    }

    return NextResponse.json(quiz);
  } catch (error) {
    console.error('Quiz generate error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Unable to generate mastery quiz right now.',
      },
      { status: 503 }
    );
  }
}
