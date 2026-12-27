import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getGeminiLiveApiKey, getGeminiLiveModel } from '@/lib/ai/gemini';
import { voiceSessionRequestSchema } from '@/lib/validation/chat';

const GEMINI_AUTH_TOKENS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/auth_tokens';

/**
 * POST /api/voice/create-session
 *
 * Mints a short-lived ephemeral token for Gemini Live API on the server.
 * The permanent GEMINI_LIVE_KEY / GEMINI_API_KEY never leaves the server.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json().catch(() => ({}));
    const parsed = voiceSessionRequestSchema.safeParse(rawBody);
    const subject = parsed.success ? parsed.data.subject : 'programming';
    const difficulty = parsed.success ? parsed.data.difficulty : 'beginner';

    const apiKey = getGeminiLiveApiKey();
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const model = getGeminiLiveModel();

    if (!apiKey) {
      return NextResponse.json(
        {
          status: 'unconfigured',
          configured: false,
          sessionId,
          model,
          message:
            'GEMINI_LIVE_KEY (or GEMINI_API_KEY) is not configured on the server yet. Add it to .env.local or Vercel Environment Variables to enable live voice.',
        },
        { status: 503 }
      );
    }

    const expireTime = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    const tokenResponse = await fetch(GEMINI_AUTH_TOKENS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        uses: 1,
        expireTime,
        bidiGenerateContentSetup: {
          model,
        },
      }),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text().catch(() => '');
      console.error('Failed to mint Gemini Live ephemeral token:', tokenResponse.status, errorText);
      return NextResponse.json(
        {
          status: 'error',
          configured: true,
          message: 'Unable to mint a Gemini Live session token. Verify API key permissions and quota.',
        },
        { status: 502 }
      );
    }

    const tokenPayload = (await tokenResponse.json()) as { name?: string };
    if (!tokenPayload.name) {
      return NextResponse.json(
        {
          status: 'error',
          configured: true,
          message: 'Gemini Live did not return an ephemeral session token.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      status: 'ok',
      configured: true,
      sessionId,
      ephemeralToken: tokenPayload.name,
      model,
      expiresAt: expireTime,
      subject,
      difficulty,
    });
  } catch (error) {
    console.error('Voice session creation error:', error);
    return NextResponse.json(
      {
        status: 'error',
        configured: false,
        message: 'Failed to create voice session.',
      },
      { status: 500 }
    );
  }
}
