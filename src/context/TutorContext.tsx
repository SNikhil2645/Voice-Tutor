'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  clearAllConversations,
  deleteConversation as removeStoredConversation,
  deriveConversationTitle,
  getActiveConversationId,
  getConversation,
  loadConversations,
  loadPreferences,
  saveConversation,
  savePreferences,
  setActiveConversationId,
} from '@/lib/storage/local';
import type { ChatMessage, ChatMode } from '@/types/chat';
import type { TutorContextValue } from '@/types/context';
import type { Difficulty, Subject } from '@/types/prompts';
import type { MasteryScore, StoredConversation, TutoringStyle } from '@/types/storage';

const TutorContext = createContext<TutorContextValue | null>(null);

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function TutorProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [conversationId, setConversationId] = useState<string>('conv_initial');
  const [subject, setSubjectState] = useState<Subject>('programming');
  const [difficulty, setDifficultyState] = useState<Difficulty>('beginner');
  const [mode, setModeState] = useState<ChatMode>('text');
  const [tutoringStyle, setTutoringStyleState] = useState<TutoringStyle>('direct');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [masteryScore, setMasteryScoreState] = useState<MasteryScore | null>(null);
  const [history, setHistory] = useState<StoredConversation[]>([]);
  const [scrollPosition, setScrollPosition] = useState<number>(0);
  const [interruptedCount, setInterruptedCount] = useState<number>(0);
  const [lastInterruptedAt, setLastInterruptedAt] = useState<number | null>(null);
  const [aiStatus, setAiStatus] = useState<'idle' | 'thinking' | 'speaking' | 'error'>('idle');
  const createdAtRef = useRef<number>(0);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const prefs = loadPreferences();
      if (prefs.subject) setSubjectState(prefs.subject);
      if (prefs.difficulty) setDifficultyState(prefs.difficulty);
      if (prefs.mode) setModeState(prefs.mode);
      if (prefs.tutoringStyle === 'socratic' || prefs.tutoringStyle === 'direct') {
        setTutoringStyleState(prefs.tutoringStyle);
      }

      const savedHistory = loadConversations();
      setHistory(savedHistory);

      const activeId = getActiveConversationId();
      const activeConv = activeId ? getConversation(activeId) : savedHistory[0] ?? null;

      if (activeConv) {
        setConversationId(activeConv.id);
        setSubjectState(activeConv.subject);
        setDifficultyState(activeConv.difficulty);
        setModeState(activeConv.mode);
        setMessages(activeConv.messages);
        setMasteryScoreState(activeConv.masteryScore ?? null);
        createdAtRef.current = activeConv.createdAt;
      } else {
        const nextId = createId('conv');
        setConversationId(nextId);
        setActiveConversationId(nextId);
        createdAtRef.current = Date.now();
      }

      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    savePreferences({ subject, difficulty, mode, tutoringStyle });
  }, [hydrated, subject, difficulty, mode, tutoringStyle]);

  const title = useMemo(
    () => deriveConversationTitle(messages),
    [messages]
  );

  useEffect(() => {
    if (!hydrated || messages.length === 0) return;

    const record: StoredConversation = {
      id: conversationId,
      title,
      subject,
      difficulty,
      mode,
      messages,
      ...(masteryScore ? { masteryScore } : {}),
      createdAt: createdAtRef.current || Date.now(),
      updatedAt: Date.now(),
    };

    saveConversation(record);
    setActiveConversationId(conversationId);
  }, [hydrated, conversationId, title, subject, difficulty, mode, messages, masteryScore]);

  const syncHistorySnapshot = useCallback((nextRecord?: StoredConversation) => {
    if (nextRecord && nextRecord.messages.length > 0) {
      setHistory((prev) => {
        const others = prev.filter((item) => item.id !== nextRecord.id);
        return [nextRecord, ...others].sort((a, b) => b.updatedAt - a.updatedAt);
      });
    } else {
      setHistory(loadConversations());
    }
  }, []);

  const setSubject = useCallback((next: Subject) => setSubjectState(next), []);
  const setDifficulty = useCallback((next: Difficulty) => setDifficultyState(next), []);
  const setMode = useCallback((next: ChatMode) => setModeState(next), []);
  const setTutoringStyle = useCallback((next: TutoringStyle) => setTutoringStyleState(next), []);

  const addMessage = useCallback(
    (input: Omit<ChatMessage, 'id' | 'timestamp'> & { id?: string; timestamp?: number }): ChatMessage => {
      const msg: ChatMessage = {
        id: input.id ?? createId('msg'),
        timestamp: input.timestamp ?? Date.now(),
        role: input.role,
        content: input.content,
        mode: input.mode,
        interrupted: input.interrupted,
      };
      setMessages((prev) => {
        const nextMessages = [...prev, msg];
        syncHistorySnapshot({
          id: conversationId,
          title: deriveConversationTitle(nextMessages),
          subject,
          difficulty,
          mode,
          messages: nextMessages,
          ...(masteryScore ? { masteryScore } : {}),
          createdAt: createdAtRef.current || Date.now(),
          updatedAt: Date.now(),
        });
        return nextMessages;
      });
      return msg;
    },
    [conversationId, difficulty, masteryScore, mode, subject, syncHistorySnapshot]
  );

  const updateMessage = useCallback(
    (id: string, patch: Partial<ChatMessage>) => {
      setMessages((prev) => {
        const nextMessages = prev.map((msg) => (msg.id === id ? { ...msg, ...patch } : msg));
        syncHistorySnapshot({
          id: conversationId,
          title: deriveConversationTitle(nextMessages),
          subject,
          difficulty,
          mode,
          messages: nextMessages,
          ...(masteryScore ? { masteryScore } : {}),
          createdAt: createdAtRef.current || Date.now(),
          updatedAt: Date.now(),
        });
        return nextMessages;
      });
    },
    [conversationId, difficulty, masteryScore, mode, subject, syncHistorySnapshot]
  );

  const appendToMessage = useCallback((id: string, delta: string) => {
    if (!delta) return;
    setMessages((prev) =>
      prev.map((msg) => (msg.id === id ? { ...msg, content: msg.content + delta } : msg))
    );
  }, []);

  const saveMasteryScore = useCallback(
    (score: MasteryScore) => {
      setMasteryScoreState(score);
      const record: StoredConversation = {
        id: conversationId,
        title,
        subject,
        difficulty,
        mode,
        messages,
        masteryScore: score,
        createdAt: createdAtRef.current || Date.now(),
        updatedAt: Date.now(),
      };
      if (messages.length > 0) {
        saveConversation(record);
        syncHistorySnapshot(record);
      }
    },
    [conversationId, difficulty, messages, mode, subject, syncHistorySnapshot, title]
  );

  const recordInterruption = useCallback(() => {
    setInterruptedCount((count) => count + 1);
    setLastInterruptedAt(Date.now());
    setAiStatus('idle');
    setMessages((prev) => {
      const lastAssistantIdx = [...prev].reverse().findIndex((m) => m.role === 'assistant');
      if (lastAssistantIdx >= 0) {
        const targetIdx = prev.length - 1 - lastAssistantIdx;
        return prev.map((m, idx) => (idx === targetIdx ? { ...m, interrupted: true } : m));
      }
      return prev;
    });
  }, []);

  const startNewConversation = useCallback(
    (options?: { subject?: Subject; difficulty?: Difficulty; mode?: ChatMode }): string => {
      const nextId = createId('conv');
      createdAtRef.current = Date.now();
      setConversationId(nextId);
      setActiveConversationId(nextId);
      setMessages([]);
      setMasteryScoreState(null);
      setScrollPosition(0);
      setInterruptedCount(0);
      setLastInterruptedAt(null);
      setAiStatus('idle');
      if (options?.subject) setSubjectState(options.subject);
      if (options?.difficulty) setDifficultyState(options.difficulty);
      if (options?.mode) setModeState(options.mode);
      syncHistorySnapshot();
      return nextId;
    },
    [syncHistorySnapshot]
  );

  const loadConversation = useCallback((id: string): boolean => {
    const found = getConversation(id);
    if (!found) return false;
    setConversationId(found.id);
    setActiveConversationId(found.id);
    setSubjectState(found.subject);
    setDifficultyState(found.difficulty);
    setModeState(found.mode);
    setMessages(found.messages);
    setMasteryScoreState(found.masteryScore ?? null);
    setScrollPosition(0);
    setAiStatus('idle');
    createdAtRef.current = found.createdAt;
    return true;
  }, []);

  const deleteConversation = useCallback(
    (id: string) => {
      removeStoredConversation(id);
      const updated = loadConversations();
      setHistory(updated);
      if (id === conversationId) {
        startNewConversation();
      }
    },
    [conversationId, startNewConversation]
  );

  const clearAllHistory = useCallback(() => {
    clearAllConversations();
    setHistory([]);
    startNewConversation();
  }, [startNewConversation]);

  const refreshHistory = useCallback(() => {
    setHistory(loadConversations());
  }, []);

  const value = useMemo<TutorContextValue>(
    () => ({
      hydrated,
      conversationId,
      title,
      subject,
      difficulty,
      mode,
      tutoringStyle,
      messages,
      history,
      masteryScore,
      scrollPosition,
      interruptedCount,
      lastInterruptedAt,
      aiStatus,
      setSubject,
      setDifficulty,
      setMode,
      setTutoringStyle,
      setScrollPosition,
      setAiStatus,
      addMessage,
      updateMessage,
      appendToMessage,
      saveMasteryScore,
      recordInterruption,
      startNewConversation,
      loadConversation,
      deleteConversation,
      clearAllHistory,
      refreshHistory,
    }),
    [
      hydrated,
      conversationId,
      title,
      subject,
      difficulty,
      mode,
      tutoringStyle,
      messages,
      history,
      masteryScore,
      scrollPosition,
      interruptedCount,
      lastInterruptedAt,
      aiStatus,
      setSubject,
      setDifficulty,
      setMode,
      setTutoringStyle,
      addMessage,
      updateMessage,
      appendToMessage,
      saveMasteryScore,
      recordInterruption,
      startNewConversation,
      loadConversation,
      deleteConversation,
      clearAllHistory,
      refreshHistory,
    ]
  );

  return <TutorContext.Provider value={value}>{children}</TutorContext.Provider>;
}

export function useTutor(): TutorContextValue {
  const ctx = useContext(TutorContext);
  if (!ctx) {
    throw new Error('useTutor must be used inside a <TutorProvider>.');
  }
  return ctx;
}
