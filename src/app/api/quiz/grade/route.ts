import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { completeGeminiText, getActiveTextProvider, isGeminiConfigured } from '@/lib/ai/gemini';
import { completeOllamaText } from '@/lib/ai/ollama';
import { quizGradeRequestSchema } from '@/lib/validation/chat';
import type { ShortGradeResult } from '@/types/quiz';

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

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = quizGradeRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Question and answer are required to grade.' },
        { status: 400 }
      );
    }

    const { concept, question, sampleAnswer, keyPoints, userAnswer } = parsed.data;

    const systemPrompt = `You are a fair, encouraging tutor grading a student's short "explain in your own words" answer.
Return ONLY valid JSON with this exact shape:
{
  "correct": true,
  "feedback": "2-3 concise sentences explaining what they got right and any missing nuance.",
  "weakConcept": ""
}
Mark "correct": true if the student captures the core idea reasonably well (even informally).
If "correct": false, set "weakConcept" to a short 2-4 word label of what to review.`;

    const userPrompt = [
      `Concept: ${concept}`,
      `Question: ${question}`,
      sampleAnswer ? `Ideal answer: ${sampleAnswer}` : '',
      keyPoints && keyPoints.length > 0 ? `Key points: ${keyPoints.join('; ')}` : '',
      `Student answer: ${userAnswer}`,
    ]
      .filter(Boolean)
      .join('\n');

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

    const parsedJson = extractJsonObject(rawOutput);
    const isCorrect = Boolean(parsedJson?.correct);
    const feedback =
      typeof parsedJson?.feedback === 'string' && parsedJson.feedback.trim().length > 0
        ? parsedJson.feedback.trim()
        : isCorrect
          ? 'Nice job — you captured the core idea in your own words.'
          : `Good attempt. Try revisiting the core idea of ${concept}.`;
    const weakConcept =
      !isCorrect && typeof parsedJson?.weakConcept === 'string' && parsedJson.weakConcept.trim()
        ? parsedJson.weakConcept.trim()
        : !isCorrect
          ? concept
          : undefined;

    const result: ShortGradeResult = {
      correct: isCorrect,
      score: isCorrect ? 1 : 0,
      feedback,
      ...(weakConcept ? { weakConcept } : {}),
    };

    return NextResponse.json(result);
  } catch (error) {
    console.error('Quiz grade error:', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Unable to grade answer right now.',
      },
      { status: 503 }
    );
  }
}
