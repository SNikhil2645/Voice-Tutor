import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getGeminiLiveModel } from '@/lib/ai/gemini';
import { voiceConnectRequestSchema } from '@/lib/validation/chat';

/**
 * POST /api/voice/connect
 *
 * Validates that the client holds a non-empty transient token returned by
 * /api/voice/create-session and returns the WebSocket metadata.
 * No permanent API keys are ever returned to the browser.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = voiceConnectRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'sessionId and ephemeralToken are required.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      status: 'ready',
      sessionId: parsed.data.sessionId,
      model: getGeminiLiveModel(),
      wsBaseUrl:
        'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent',
    });
  } catch (error) {
    console.error('Voice connection error:', error);
    return NextResponse.json(
      { error: 'Failed to validate voice session.' },
      { status: 500 }
    );
  }
}
