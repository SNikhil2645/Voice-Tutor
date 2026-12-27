import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  getActiveTextProvider,
  getGeminiTextModel,
  isGeminiConfigured,
  streamGeminiChat,
} from '@/lib/ai/gemini';
import { checkOllamaHealth, streamOllamaChat } from '@/lib/ai/ollama';
import { chatRequestSchema } from '@/lib/validation/chat';

export async function GET() {
  const provider = getActiveTextProvider();
  if (provider === 'gemini') {
    return NextResponse.json({
      provider: 'gemini',
      configured: isGeminiConfigured(),
      model: getGeminiTextModel(),
    });
  }

  const health = await checkOllamaHealth();
  return NextResponse.json({
    provider: 'ollama',
    configured: health.ok,
    models: health.models,
    message: health.message,
  });
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = chatRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid chat request', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { message, messages, subject, difficulty, voiceMode, tutoringStyle } = parsed.data;
    const conversation =
      messages && messages.length > 0
        ? messages
        : [{ role: 'user' as const, content: message!.trim() }];

    const provider = getActiveTextProvider();

    if (provider === 'gemini') {
      if (!isGeminiConfigured()) {
        return NextResponse.json(
          {
            error:
              'Cloud AI is not configured yet. Set GEMINI_API_KEY in .env.local or your Vercel project settings.',
            code: 'GEMINI_NOT_CONFIGURED',
          },
          { status: 503 }
        );
      }

      const { stream, model } = await streamGeminiChat(conversation, subject, difficulty, {
        voiceMode,
        tutoringStyle,
        signal: request.signal,
      });
      return new NextResponse(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-AI-Provider': 'gemini',
          'X-AI-Model': model,
        },
      });
    }

    // Local development fallback when using Ollama
    const { stream, model } = await streamOllamaChat(conversation, subject, difficulty, {
      voiceMode,
      tutoringStyle,
      signal: request.signal,
    });
    return new NextResponse(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-AI-Provider': 'ollama',
        'X-AI-Model': model,
      },
    });
  } catch (error) {
    if (request.signal.aborted) {
      return new NextResponse(null, { status: 499 });
    }
    console.error('Chat API error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to reach AI provider. Please check your configuration.',
      },
      { status: 503 }
    );
  }
}
