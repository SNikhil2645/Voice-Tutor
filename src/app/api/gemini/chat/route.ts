import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  getGeminiTextModel,
  isGeminiConfigured,
  streamGeminiChat,
} from '@/lib/ai/gemini';
import { chatRequestSchema } from '@/lib/validation/chat';

export async function GET() {
  return NextResponse.json({
    provider: 'gemini',
    configured: isGeminiConfigured(),
    model: getGeminiTextModel(),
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

    if (!isGeminiConfigured()) {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured on the server. Add it to .env.local (local) or Vercel Environment Variables (production).',
          code: 'GEMINI_NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }

    const { message, messages, subject, difficulty, voiceMode, tutoringStyle } = parsed.data;
    const conversation =
      messages && messages.length > 0
        ? messages
        : [{ role: 'user' as const, content: message!.trim() }];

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
  } catch (error) {
    if (request.signal.aborted) {
      return new NextResponse(null, { status: 499 });
    }
    console.error('Gemini chat route error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to generate a response from Google Gemini.',
      },
      { status: 502 }
    );
  }
}
