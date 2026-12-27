/**
 * Client-side Speech Recognition, TTS sanitization, and Document PiP types.
 */

export type LiveOrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted';

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

export interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onend: ((this: SpeechRecognitionLike, ev: Event) => void) | null;
  onerror: ((this: SpeechRecognitionLike, ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((this: SpeechRecognitionLike, ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export interface DocumentPictureInPictureWindow extends Window {
  closed: boolean;
}

export interface DocumentPictureInPictureAPI {
  window: DocumentPictureInPictureWindow | null;
  requestWindow: (options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
  }) => Promise<DocumentPictureInPictureWindow>;
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function getDocumentPiP(): DocumentPictureInPictureAPI | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    documentPictureInPicture?: DocumentPictureInPictureAPI;
  };
  return win.documentPictureInPicture ?? null;
}

/**
 * Strips markdown syntax and replaces code blocks with a spoken cue
 * so browser TTS sounds natural and conversational.
 */
export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Here is a code example shown in your transcript. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts completed speakable sentences from a streaming buffer.
 */
export function extractSpeakableChunks(buffer: string): {
  chunks: string[];
  remainder: string;
} {
  const chunks: string[] = [];
  let remaining = buffer;

  // Don't split inside an unclosed fenced code block
  const fenceCount = (remaining.match(/```/g) ?? []).length;
  if (fenceCount % 2 === 1) {
    return { chunks, remainder: remaining };
  }

  const sentenceBoundary = /([.!?]+|\n{2,})(?=\s|$)/;
  while (true) {
    const match = sentenceBoundary.exec(remaining);
    if (!match || match.index === undefined) break;
    const endIdx = match.index + match[0].length;
    const segment = remaining.slice(0, endIdx).trim();
    if (segment.length >= 12) {
      chunks.push(segment);
      remaining = remaining.slice(endIdx);
    } else {
      break;
    }
  }

  return { chunks, remainder: remaining };
}

/**
 * Chooses a natural-sounding English voice when available.
 */
export function pickPreferredVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;

  const preferredNames = [
    'Samantha',
    'Google US English',
    'Microsoft Aria',
    'Microsoft Jenny',
    'Daniel',
    'Karen',
    'Moira',
    'Serena',
  ];

  for (const name of preferredNames) {
    const match = voices.find((v) => v.name.includes(name));
    if (match) return match;
  }

  return voices.find((v) => v.lang.startsWith('en')) ?? voices[0];
}
