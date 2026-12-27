/**
 * Gemini Live API WebSocket Client
 *
 * Connects directly to Google's BidiGenerateContent WebSocket endpoint
 * using a short-lived server-minted ephemeral token (access_token).
 * Never accepts or exposes permanent API keys in browser code.
 */

import { bytesToBase64, downsampleTo16k, float32ToInt16PCM } from './audio';
import type { GeminiLiveResponse, VoiceConnectionState } from '@/types/voice';

export interface GeminiLiveConfig {
  ephemeralToken: string;
  model?: string;
  systemInstruction?: string;
  voiceName?: string;
  sampleRate?: number;
  maxReconnectAttempts?: number;
}

type ResponseListener = (response: GeminiLiveResponse) => void;
type StateListener = (state: VoiceConnectionState) => void;

const GEMINI_LIVE_WS_BASE =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

interface BidiServerMessage {
  setupComplete?: Record<string, unknown>;
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    modelTurn?: {
      parts?: Array<{
        text?: string;
        inlineData?: {
          mimeType?: string;
          data?: string;
        };
      }>;
    };
  };
  error?: { message?: string };
}

export class GeminiLiveClient {
  private ws: WebSocket | null = null;
  private state: VoiceConnectionState = 'idle';
  private responseListeners = new Set<ResponseListener>();
  private stateListeners = new Set<StateListener>();
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private manuallyStopped = false;
  private interruptRecoveryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly config: GeminiLiveConfig) {}

  getState(): VoiceConnectionState {
    return this.state;
  }

  onResponse(listener: ResponseListener): () => void {
    this.responseListeners.add(listener);
    return () => {
      this.responseListeners.delete(listener);
    };
  }

  onStateChange(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private setState(next: VoiceConnectionState): void {
    this.state = next;
    for (const listener of this.stateListeners) {
      listener(next);
    }
  }

  private emit(response: GeminiLiveResponse): void {
    for (const listener of this.responseListeners) {
      listener(response);
    }
  }

  start(): void {
    if (typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.manuallyStopped = false;
    this.setState('connecting');

    const url = `${GEMINI_LIVE_WS_BASE}?access_token=${encodeURIComponent(this.config.ephemeralToken)}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      const model = this.config.model || 'models/gemini-4-live';
      const normalizedModel = model.startsWith('models/') ? model : `models/${model}`;

      const setupPayload: Record<string, unknown> = {
        setup: {
          model: normalizedModel,
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: this.config.voiceName || 'Puck',
                },
              },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          ...(this.config.systemInstruction
            ? {
                systemInstruction: {
                  parts: [{ text: this.config.systemInstruction }],
                },
              }
            : {}),
        },
      };

      ws.send(JSON.stringify(setupPayload));
      this.setState('connected');
      this.emit({ type: 'connected' });
    };

    ws.onmessage = async (event: MessageEvent) => {
      try {
        const raw = event.data instanceof Blob ? await event.data.text() : String(event.data);
        const message = JSON.parse(raw) as BidiServerMessage;
        this.handleServerMessage(message);
      } catch (err) {
        this.emit({
          type: 'error',
          error: err instanceof Error ? err.message : 'Failed to parse live message',
        });
      }
    };

    ws.onerror = () => {
      this.setState('error');
      this.emit({ type: 'error', error: 'Live voice connection encountered an error.' });
    };

    ws.onclose = () => {
      this.ws = null;
      if (this.manuallyStopped) {
        this.setState('disconnected');
        return;
      }

      const maxAttempts = this.config.maxReconnectAttempts ?? 3;
      if (this.reconnectAttempts < maxAttempts) {
        const delayMs = Math.min(8000, 1000 * 2 ** this.reconnectAttempts);
        this.reconnectAttempts += 1;
        this.setState('connecting');
        this.reconnectTimer = setTimeout(() => this.start(), delayMs);
      } else {
        this.setState('disconnected');
      }
    };
  }

  private handleServerMessage(message: BidiServerMessage): void {
    if (message.error?.message) {
      this.setState('error');
      this.emit({ type: 'error', error: message.error.message });
      return;
    }

    if (message.setupComplete) {
      this.setState('listening');
      return;
    }

    const content = message.serverContent;
    if (!content) return;

    if (content.interrupted) {
      this.enterInterruptedState();
      this.emit({ type: 'interruption' });
      return;
    }

    if (content.inputTranscription?.text) {
      this.emit({
        type: 'input_transcript',
        text: content.inputTranscription.text,
      });
    }

    if (content.outputTranscription?.text) {
      this.emit({
        type: 'text',
        text: content.outputTranscription.text,
      });
    }

    const parts = content.modelTurn?.parts ?? [];
    for (const part of parts) {
      if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/')) {
        if (this.state !== 'speaking' && this.state !== 'interrupted') {
          this.setState('speaking');
        }
        this.emit({
          type: 'audio',
          audioBase64: part.inlineData.data,
          mimeType: part.inlineData.mimeType,
        });
      }
      if (part.text) {
        this.emit({
          type: 'text',
          text: part.text,
        });
      }
    }

    if (content.turnComplete) {
      if (this.state === 'speaking') {
        this.setState('listening');
      }
      this.emit({ type: 'turn_complete' });
    }
  }

  private enterInterruptedState(): void {
    if (this.interruptRecoveryTimer) {
      clearTimeout(this.interruptRecoveryTimer);
    }
    this.setState('interrupted');
    this.interruptRecoveryTimer = setTimeout(() => {
      if (!this.manuallyStopped && this.state === 'interrupted') {
        this.setState('listening');
      }
    }, 900);
  }

  sendAudio(audio: Float32Array, inputSampleRate = 16000): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.state === 'disconnected' || this.state === 'error' || this.state === 'idle') return;

    const resampled = downsampleTo16k(audio, inputSampleRate, 16000);
    const pcm16 = float32ToInt16PCM(resampled);
    const base64 = bytesToBase64(new Uint8Array(pcm16.buffer));

    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            mimeType: 'audio/pcm;rate=16000',
            data: base64,
          },
        },
      })
    );
  }

  sendTextTurn(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !text.trim()) return;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: text.trim() }] }],
          turnComplete: true,
        },
      })
    );
  }

  /**
   * Immediately interrupts active AI speech and notifies the live session.
   */
  interrupt(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          JSON.stringify({
            clientContent: {
              turnComplete: true,
            },
          })
        );
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              activityStart: {},
            },
          })
        );
      } catch {
        // Ignore send errors while interrupting
      }
    }
    this.enterInterruptedState();
    this.emit({ type: 'interruption' });
  }

  /**
   * Gracefully closes the current WebSocket connection and starts a clean session.
   */
  restartSession(): void {
    this.stop();
    this.manuallyStopped = false;
    this.reconnectAttempts = 0;
    this.start();
  }

  stop(): void {
    this.manuallyStopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.interruptRecoveryTimer) {
      clearTimeout(this.interruptRecoveryTimer);
      this.interruptRecoveryTimer = null;
    }
    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      try {
        socket.close(1000, 'Session ended by user');
      } catch {
        // Socket already closed
      }
    }
    this.setState('disconnected');
  }
}

export function createGeminiLiveClient(config: GeminiLiveConfig): GeminiLiveClient {
  return new GeminiLiveClient(config);
}
