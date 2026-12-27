import type { ChatMessage, ChatMode } from './chat';
import type { Difficulty, Subject } from './prompts';
import type { MasteryScore, StoredConversation, TutoringStyle } from './storage';

export interface TutorContextValue {
  hydrated: boolean;
  conversationId: string;
  title: string;
  subject: Subject;
  difficulty: Difficulty;
  mode: ChatMode;
  tutoringStyle: TutoringStyle;
  messages: ChatMessage[];
  history: StoredConversation[];
  masteryScore: MasteryScore | null;
  scrollPosition: number;
  interruptedCount: number;
  lastInterruptedAt: number | null;
  aiStatus: 'idle' | 'thinking' | 'speaking' | 'error';
  setSubject: (subject: Subject) => void;
  setDifficulty: (difficulty: Difficulty) => void;
  setMode: (mode: ChatMode) => void;
  setTutoringStyle: (style: TutoringStyle) => void;
  setScrollPosition: (position: number) => void;
  setAiStatus: (status: 'idle' | 'thinking' | 'speaking' | 'error') => void;
  addMessage: (message: Omit<ChatMessage, 'id' | 'timestamp'> & { id?: string; timestamp?: number }) => ChatMessage;
  updateMessage: (id: string, patch: Partial<ChatMessage>) => void;
  appendToMessage: (id: string, delta: string) => void;
  saveMasteryScore: (score: MasteryScore) => void;
  recordInterruption: () => void;
  startNewConversation: (options?: { subject?: Subject; difficulty?: Difficulty; mode?: ChatMode }) => string;
  loadConversation: (id: string) => boolean;
  deleteConversation: (id: string) => void;
  clearAllHistory: () => void;
  refreshHistory: () => void;
}
