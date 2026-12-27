import type { ChatMessage, ChatMode } from './chat';
import type { Difficulty, Subject } from './prompts';

export type TutoringStyle = 'direct' | 'socratic';

export interface MasteryScore {
  score: number;
  total: number;
  weakConcepts: string[];
  completedAt: number;
}

export interface StoredConversation {
  id: string;
  title: string;
  subject: Subject;
  difficulty: Difficulty;
  mode: ChatMode;
  messages: ChatMessage[];
  masteryScore?: MasteryScore;
  createdAt: number;
  updatedAt: number;
}

export interface ConversationSearchOptions {
  query?: string;
  subject?: Subject | 'all';
  difficulty?: Difficulty | 'all';
}

export interface ConversationStore {
  list: () => StoredConversation[];
  get: (id: string) => StoredConversation | null;
  save: (conversation: StoredConversation) => void;
  remove: (id: string) => void;
  clear: () => void;
}
