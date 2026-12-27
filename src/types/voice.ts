export type VoiceConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'listening'
  | 'speaking'
  | 'interrupted'
  | 'error'
  | 'disconnected';

export interface VoiceSessionResponse {
  status: 'ok' | 'unconfigured' | 'error';
  configured: boolean;
  sessionId?: string;
  ephemeralToken?: string;
  model?: string;
  expiresAt?: string;
  message?: string;
}

export interface GeminiLiveResponse {
  type: 'audio' | 'text' | 'input_transcript' | 'turn_complete' | 'interruption' | 'error' | 'connected';
  text?: string;
  audioBase64?: string;
  mimeType?: string;
  error?: string;
}
