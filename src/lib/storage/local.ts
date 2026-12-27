/**
 * LocalStorage-backed conversation store.
 * Designed around the ConversationStore interface so Supabase or another
 * remote provider can be plugged in later without changing UI code.
 */

import type {
  ConversationSearchOptions,
  ConversationStore,
  StoredConversation,
} from '@/types/storage';
import type { ChatMessage } from '@/types/chat';

const STORAGE_KEY = 'ai-tutor:conversations:v1';
const ACTIVE_ID_KEY = 'ai-tutor:active-conversation-id:v1';
const PREFERENCES_KEY = 'ai-tutor:preferences:v1';
const MAX_CONVERSATIONS = 50;

export interface TutorPreferences {
  subject: StoredConversation['subject'];
  difficulty: StoredConversation['difficulty'];
  mode: StoredConversation['mode'];
  tutoringStyle?: 'direct' | 'socratic';
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function deriveConversationTitle(messages: ChatMessage[], fallbackSubject?: string): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.content.trim().length > 0);
  if (!firstUser) {
    return fallbackSubject ? `${fallbackSubject.charAt(0).toUpperCase()}${fallbackSubject.slice(1)} chat` : 'New chat';
  }
  const cleaned = firstUser.content.trim().replace(/\s+/g, ' ');
  return cleaned.length > 42 ? `${cleaned.slice(0, 42).trimEnd()}…` : cleaned;
}

export function loadConversations(): StoredConversation[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is StoredConversation => {
        return (
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          Array.isArray(item.messages)
        );
      })
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  } catch {
    return [];
  }
}

function writeConversations(conversations: StoredConversation[]): void {
  if (!isBrowser()) return;
  try {
    const trimmed = conversations
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .slice(0, MAX_CONVERSATIONS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch (err) {
    console.warn('Unable to persist conversations to localStorage:', err);
  }
}

export function getConversation(id: string): StoredConversation | null {
  return loadConversations().find((conv) => conv.id === id) ?? null;
}

export function saveConversation(conversation: StoredConversation): void {
  const list = loadConversations();
  const idx = list.findIndex((item) => item.id === conversation.id);
  if (idx >= 0) {
    list[idx] = conversation;
  } else {
    list.unshift(conversation);
  }
  writeConversations(list);
}

export function deleteConversation(id: string): void {
  const filtered = loadConversations().filter((item) => item.id !== id);
  writeConversations(filtered);
  if (getActiveConversationId() === id) {
    setActiveConversationId(null);
  }
}

export function clearAllConversations(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(ACTIVE_ID_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function searchConversations(
  conversations: StoredConversation[],
  options: ConversationSearchOptions
): StoredConversation[] {
  const normalizedQuery = options.query?.trim().toLowerCase() ?? '';
  return conversations.filter((conv) => {
    if (options.subject && options.subject !== 'all' && conv.subject !== options.subject) {
      return false;
    }
    if (options.difficulty && options.difficulty !== 'all' && conv.difficulty !== options.difficulty) {
      return false;
    }
    if (!normalizedQuery) return true;
    if (conv.title.toLowerCase().includes(normalizedQuery)) return true;
    return conv.messages.some((m) => m.content.toLowerCase().includes(normalizedQuery));
  });
}

export function getActiveConversationId(): string | null {
  if (!isBrowser()) return null;
  try {
    return window.localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function setActiveConversationId(id: string | null): void {
  if (!isBrowser()) return;
  try {
    if (id) {
      window.localStorage.setItem(ACTIVE_ID_KEY, id);
    } else {
      window.localStorage.removeItem(ACTIVE_ID_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadPreferences(): Partial<TutorPreferences> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<TutorPreferences>;
  } catch {
    return {};
  }
}

export function savePreferences(prefs: TutorPreferences): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
    window.localStorage.setItem('tutorMode', prefs.mode);
  } catch {
    // Ignore storage errors
  }
}

export function exportConversationAsMarkdown(conversation: StoredConversation): string {
  const header = [
    `# ${conversation.title}`,
    '',
    `- **Subject:** ${conversation.subject}`,
    `- **Difficulty:** ${conversation.difficulty}`,
    `- **Updated:** ${new Date(conversation.updatedAt).toLocaleString()}`,
    '',
    '---',
    '',
  ];

  const body = conversation.messages.map((msg) => {
    const speaker = msg.role === 'user' ? 'You' : msg.role === 'assistant' ? 'AI Tutor' : 'System';
    const modeTag = msg.mode ? ` (${msg.mode})` : '';
    const interruptedTag = msg.interrupted ? ' _[interrupted]_' : '';
    return `### ${speaker}${modeTag}${interruptedTag}\n\n${msg.content}\n`;
  });

  return [...header, ...body].join('\n');
}

export function exportConversationAsJSON(conversation: StoredConversation): string {
  return JSON.stringify(conversation, null, 2);
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  if (!isBrowser()) return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const localConversationStore: ConversationStore = {
  list: loadConversations,
  get: getConversation,
  save: saveConversation,
  remove: deleteConversation,
  clear: clearAllConversations,
};
