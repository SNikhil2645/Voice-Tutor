/**
 * Google Gemini Cloud Text Inference Client (server-side only).
 *
 * Uses GEMINI_API_KEY from server environment variables.
 * Never import this file from client components.
 */

import { getSystemPrompt, SOCRATIC_TUTOR_ADDENDUM } from '@/lib/prompts/tutor';
import type { Difficulty, Subject } from '@/types/prompts';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiConversationMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export function getGeminiApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY?.trim() || undefined;
}

export function getGeminiLiveApiKey(): string | undefined {
  return process.env.GEMINI_LIVE_KEY?.trim() || getGeminiApiKey();
}

export function getGeminiTextModel(): string {
  return process.env.GEMINI_TEXT_MODEL?.trim() || 'gemini-3.8-flash';
}

export function getGeminiLiveModel(): string {
  const configured = process.env.GEMINI_LIVE_MODEL?.trim() || 'models/gemini-4-live';
  return configured.startsWith('models/') ? configured : `models/${configured}`;
}

export function isGeminiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

export function getActiveTextProvider(): 'gemini' | 'ollama' {
  if (process.env.NODE_ENV === 'production') {
    return 'gemini';
  }
  const explicit = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (explicit === 'ollama') return 'ollama';
  if (explicit === 'gemini') return 'gemini';
  return isGeminiConfigured() ? 'gemini' : 'ollama';
}

interface GeminiStreamChunk {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: { message?: string };
}

/**
 * Calls Gemini streamGenerateContent (SSE) and returns a ReadableStream of UTF-8 plain text deltas.
 */
export async function streamGeminiChat(
  messages: GeminiConversationMessage[],
  subject?: Subject,
  difficulty?: Difficulty,
  options?: { voiceMode?: boolean; tutoringStyle?: 'direct' | 'socratic'; signal?: AbortSignal }
): Promise<{ stream: ReadableStream<Uint8Array>; model: string }> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const model = getGeminiTextModel();
  let systemPrompt = getSystemPrompt(subject, difficulty);
  if (options?.tutoringStyle === 'socratic') {
    systemPrompt = `${systemPrompt}\n${SOCRATIC_TUTOR_ADDENDUM}`;
  }
  if (options?.voiceMode) {
    systemPrompt = `${systemPrompt}\n\nThe user is currently in Live Voice Mode. Keep your answer crisp, well-structured (short paragraphs, bullet points, or brief code blocks when relevant), and easy to listen to aloud.`;
  }

  const contents = messages
    .filter((m) => m.role !== 'system' && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;

  const response = await fetch(endpoint, {
    method: 'POST',
    signal: options?.signal,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: systemPrompt }],
      },
      contents,
      generationConfig: {
        temperature: 0.7,
      },
    }),
  });

  if (!response.ok || !response.body) {
    const errorText = await response.text().catch(() => 'Unknown upstream error');
    throw new Error(`Gemini API error (${response.status}): ${errorText.slice(0, 300)}`);
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const upstreamReader = response.body.getReader();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await upstreamReader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const jsonText = line.slice(5).trim();
            if (!jsonText || jsonText === '[DONE]') continue;

            try {
              const payload = JSON.parse(jsonText) as GeminiStreamChunk;
              if (payload.error?.message) {
                controller.enqueue(encoder.encode(`\n[Error: ${payload.error.message}]`));
                continue;
              }
              const parts = payload.candidates?.[0]?.content?.parts ?? [];
              for (const part of parts) {
                if (part.text) {
                  controller.enqueue(encoder.encode(part.text));
                }
              }
            } catch {
              // Ignore malformed partial SSE frames
            }
          }
        }
        controller.close();
      } catch (err) {
        if (options?.signal?.aborted) {
          controller.close();
        } else {
          controller.error(err);
        }
      } finally {
        upstreamReader.releaseLock();
      }
    },
    cancel() {
      void upstreamReader.cancel().catch(() => undefined);
    },
  });

  return { stream, model };
}

/**
 * Non-streaming Gemini completion helper for structured tasks (quiz generation & grading).
 */
export async function completeGeminiText(
  systemPrompt: string,
  userPrompt: string,
  options?: { json?: boolean }
): Promise<string> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const model = getGeminiTextModel();
  const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.3,
        ...(options?.json ? { responseMimeType: 'application/json' } : {}),
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown Gemini error');
    throw new Error(`Gemini API error (${response.status}): ${errorText.slice(0, 300)}`);
  }

  const data = (await response.json()) as GeminiStreamChunk;
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p) => p.text ?? '').join('');
}

