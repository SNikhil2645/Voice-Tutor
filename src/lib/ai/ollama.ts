/**
 * Ollama AI Provider Integration (Local development only).
 *
 * Cloud/production deployments use Google Gemini via src/lib/ai/gemini.ts.
 */

import { getSystemPrompt, SOCRATIC_TUTOR_ADDENDUM } from '@/lib/prompts/tutor';
import type { Difficulty, Subject } from '@/types/prompts';

export { getSystemPrompt };

export interface OllamaMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

function getOllamaBaseUrl(): string {
  return process.env.OLLAMA_BASE_URL?.trim() || 'http://localhost:11434';
}

function getOllamaModel(): string {
  return process.env.OLLAMA_MODEL?.trim() || 'llama3';
}

/**
 * Send messages to local Ollama and return a plain-text streaming ReadableStream.
 */
export async function streamOllamaChat(
  messages: OllamaMessage[],
  subject?: Subject,
  difficulty?: Difficulty,
  options?: { voiceMode?: boolean; tutoringStyle?: 'direct' | 'socratic'; signal?: AbortSignal }
): Promise<{ stream: ReadableStream<Uint8Array>; model: string }> {
  const model = getOllamaModel();
  let systemPrompt = getSystemPrompt(subject, difficulty);
  if (options?.tutoringStyle === 'socratic') {
    systemPrompt = `${systemPrompt}\n${SOCRATIC_TUTOR_ADDENDUM}`;
  }
  if (options?.voiceMode) {
    systemPrompt = `${systemPrompt}\n\nThe user is currently in Live Voice Mode. Keep your answer crisp, well-structured (short paragraphs, bullet points, or brief code blocks when relevant), and easy to listen to aloud.`;
  }
  const baseUrl = getOllamaBaseUrl();

  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: options?.signal,
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.filter((m) => m.role !== 'system'),
      ],
      stream: true,
    }),
  });

  if (!response.ok || !response.body) {
    const errorText = await response.text().catch(() => 'Unknown Ollama error');
    throw new Error(`Ollama error (${response.status}): ${errorText.slice(0, 300)}`);
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = response.body.getReader();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            try {
              const json = JSON.parse(line) as { message?: { content?: string } };
              if (json.message?.content) {
                controller.enqueue(encoder.encode(json.message.content));
              }
            } catch {
              // Ignore incomplete JSON line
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
        reader.releaseLock();
      }
    },
    cancel() {
      void reader.cancel().catch(() => undefined);
    },
  });

  return { stream, model };
}

/**
 * Non-streaming completion helper for structured tasks (quiz generation & grading).
 */
export async function completeOllamaText(
  systemPrompt: string,
  userPrompt: string,
  options?: { json?: boolean; maxTokens?: number }
): Promise<string> {
  const response = await fetch(`${getOllamaBaseUrl()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify({
      model: getOllamaModel(),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      stream: false,
      ...(options?.json ? { format: 'json' } : {}),
      options: {
        temperature: 0.3,
        num_predict: options?.maxTokens ?? 900,
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => 'Unknown Ollama error');
    throw new Error(`Ollama error (${response.status}): ${errorText.slice(0, 300)}`);
  }

  const data = (await response.json()) as { message?: { content?: string } };
  return data.message?.content ?? '';
}

/**
 * Check if local Ollama is reachable.
 */
export async function checkOllamaHealth(): Promise<{
  ok: boolean;
  models: string[];
  message: string;
}> {
  try {
    const response = await fetch(`${getOllamaBaseUrl()}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return { ok: false, models: [], message: `Ollama returned status ${response.status}` };
    }
    const data = (await response.json()) as { models?: Array<{ name?: string }> };
    const models = (data.models ?? [])
      .map((m) => m.name)
      .filter((name): name is string => Boolean(name));
    return { ok: true, models, message: 'Ollama is running and ready' };
  } catch {
    return {
      ok: false,
      models: [],
      message: 'Ollama is not running or not reachable at localhost:11434',
    };
  }
}
