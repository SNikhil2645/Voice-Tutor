'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Award, Loader2, PanelLeft, RotateCcw, X } from 'lucide-react';
import { ChatComposer } from '@/components/chat/ChatComposer';
import { MessageBubble, type QuickActionKind } from '@/components/chat/MessageBubble';
import { MasteryQuizCard } from '@/components/quiz/MasteryQuizCard';
import { ChatSidebar } from '@/components/sidebar/ChatSidebar';
import { FloatingVoiceBall } from '@/components/voice/FloatingVoiceBall';
import { LiveVoiceOverlay } from '@/components/voice/LiveVoiceOverlay';
import { useTutor } from '@/context/TutorContext';
import type { MasteryQuiz } from '@/types/quiz';
import {
  extractSpeakableChunks,
  getDocumentPiP,
  getSpeechRecognitionConstructor,
  pickPreferredVoice,
  stripMarkdownForSpeech,
  type DocumentPictureInPictureWindow,
  type LiveOrbState,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
} from '@/lib/voice/live-speech';
import { triggerInterruptHaptic } from '@/lib/voice/audio';

const STARTER_SUGGESTIONS = [
  'Explain how neural networks learn using a simple analogy',
  'Walk me through recursion in Python with a short example',
  'Help me practice natural English phrasing for interviews',
];

interface TutorWorkspaceProps {
  autoStartVoice?: boolean;
}

export function TutorWorkspace({ autoStartVoice = false }: TutorWorkspaceProps) {
  const {
    messages,
    tutoringStyle,
    masteryScore,
    scrollPosition,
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
  } = useTutor();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);

  // 5-Question Mastery Check state
  const [activeQuiz, setActiveQuiz] = useState<MasteryQuiz | null>(null);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizBannerDismissed, setQuizBannerDismissed] = useState(false);

  // Live Voice Mode state
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceState, setVoiceState] = useState<LiveOrbState>('idle');
  const [audioLevel, setAudioLevel] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [dimmed, setDimmed] = useState(true);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [interruptedNotice, setInterruptedNotice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Floating Always-On-Top Voice Ball state
  const [pipWindow, setPipWindow] = useState<DocumentPictureInPictureWindow | null>(null);
  const [fallbackFloating, setFallbackFloating] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);

  // Mutable refs for clean event/stream coordination
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const restoredScrollRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const analyserCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pipWindowRef = useRef<DocumentPictureInPictureWindow | null>(null);

  const voiceActiveRef = useRef(false);
  const voiceStateRef = useRef<LiveOrbState>('idle');
  const isMutedRef = useRef(false);
  const messagesRef = useRef(messages);

  // TTS sentence queue refs
  const ttsQueueRef = useRef<string[]>([]);
  const ttsSpeakingRef = useRef(false);
  const ttsStartedAtRef = useRef(0);
  const ttsGenerationRef = useRef(0);
  const streamDoneRef = useRef(true);
  const autoStartedRef = useRef(false);
  const drainTtsQueueRef = useRef<() => void>(() => {});

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setPipSupported(Boolean(getDocumentPiP()));
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setSidebarOpen(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    voiceActiveRef.current = voiceActive;
  }, [voiceActive]);

  useEffect(() => {
    voiceStateRef.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Restore scroll position on mount
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || restoredScrollRef.current) return;
    el.scrollTop = scrollPosition > 0 ? scrollPosition : el.scrollHeight;
    restoredScrollRef.current = true;
  }, [scrollPosition]);

  // Auto-scroll smoothly when messages grow or stream
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !restoredScrollRef.current) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'auto' });
  }, [messages, isStreaming]);

  const setLiveState = useCallback((next: LiveOrbState) => {
    voiceStateRef.current = next;
    setVoiceState(next);
  }, []);

  const flashInterruptedNotice = useCallback(() => {
    setInterruptedNotice(true);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setInterruptedNotice(false), 2400);
  }, []);

  const cancelSpeechSynthesis = useCallback(() => {
    ttsGenerationRef.current += 1;
    ttsQueueRef.current = [];
    ttsSpeakingRef.current = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
  }, []);

  const drainTtsQueue = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (streamDoneRef.current && voiceActiveRef.current) {
        setLiveState('listening');
      }
      return;
    }

    if (ttsSpeakingRef.current) return;

    let spokenText = '';
    while (ttsQueueRef.current.length > 0 && !spokenText) {
      const nextRaw = ttsQueueRef.current.shift();
      if (nextRaw) {
        spokenText = stripMarkdownForSpeech(nextRaw);
      }
    }

    if (!spokenText) {
      if (streamDoneRef.current && voiceActiveRef.current && voiceStateRef.current === 'speaking') {
        setLiveState('listening');
        setAiStatus('idle');
      }
      return;
    }

    const generation = ttsGenerationRef.current;
    const utterance = new SpeechSynthesisUtterance(spokenText);
    const preferred = pickPreferredVoice();
    if (preferred) utterance.voice = preferred;
    utterance.rate = 1.02;
    utterance.pitch = 1;

    ttsSpeakingRef.current = true;
    ttsStartedAtRef.current = Date.now();
    setLiveState('speaking');
    setAiStatus('speaking');

    utterance.onend = () => {
      if (generation !== ttsGenerationRef.current) return;
      ttsSpeakingRef.current = false;
      drainTtsQueueRef.current();
    };

    utterance.onerror = () => {
      if (generation !== ttsGenerationRef.current) return;
      ttsSpeakingRef.current = false;
      drainTtsQueueRef.current();
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      ttsSpeakingRef.current = false;
      if (streamDoneRef.current && voiceActiveRef.current) {
        setLiveState('listening');
      }
    }
  }, [setAiStatus, setLiveState]);

  useEffect(() => {
    drainTtsQueueRef.current = drainTtsQueue;
  }, [drainTtsQueue]);

  const enqueueSpeech = useCallback(
    (text: string) => {
      if (!voiceActiveRef.current) return;
      if (!text.trim()) return;
      ttsQueueRef.current.push(text);
      drainTtsQueue();
    },
    [drainTtsQueue]
  );

  /**
   * Barge-in interruption: immediately cancels TTS playback and aborts
   * any active LLM stream so the user's new question takes over seamlessly.
   */
  const interruptTurn = useCallback(
    (options?: { showNotice?: boolean }) => {
      triggerInterruptHaptic();
      cancelSpeechSynthesis();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      streamDoneRef.current = true;
      setIsStreaming(false);
      recordInterruption();

      if (voiceActiveRef.current) {
        setLiveState('interrupted');
        if (options?.showNotice !== false) {
          flashInterruptedNotice();
        }
        setTimeout(() => {
          if (voiceActiveRef.current && voiceStateRef.current === 'interrupted') {
            setLiveState('listening');
          }
        }, 420);
      }
    },
    [cancelSpeechSynthesis, flashInterruptedNotice, recordInterruption, setLiveState]
  );

  const stopMicAnalyser = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (analyserCtxRef.current) {
      void analyserCtxRef.current.close().catch(() => undefined);
      analyserCtxRef.current = null;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startMicAnalyser = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      analyserCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!voiceActiveRef.current) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          sum += data[i];
        }
        const avg = sum / data.length / 255;
        setAudioLevel(isMutedRef.current ? 0 : Math.min(1, avg * 2.6));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // SpeechRecognition may still run even if analyser permission fails
    }
  }, []);

  const sendMessage = useCallback(
    async (rawText: string, options?: { fromVoice?: boolean }) => {
      const content = rawText.trim();
      if (!content) return;

      // Abort any previous stream cleanly before starting the new turn
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }

      const fromVoice = Boolean(options?.fromVoice);
      if (fromVoice) {
        cancelSpeechSynthesis();
        setLiveState('thinking');
      } else {
        setInput('');
      }

      setChatError(null);
      setLastPrompt(content);
      setIsStreaming(true);
      streamDoneRef.current = false;
      setAiStatus('thinking');

      const userMsg = addMessage({
        role: 'user',
        content,
        mode: fromVoice ? 'voice' : 'text',
      });

      const assistantMsg = addMessage({
        role: 'assistant',
        content: '',
        mode: fromVoice ? 'voice' : 'text',
      });

      const controller = new AbortController();
      abortControllerRef.current = controller;

      let speechBuffer = '';

      try {
        const payloadMessages = [...messagesRef.current, userMsg]
          .filter((m) => m.role !== 'system' && m.content.trim().length > 0)
          .slice(-24)
          .map((m) => ({ role: m.role, content: m.content }));

        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            messages: payloadMessages,
            voiceMode: fromVoice || voiceActiveRef.current,
            tutoringStyle,
          }),
        });

        if (!response.ok || !response.body) {
          const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errPayload?.error || `Request failed (${response.status})`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let receivedAny = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          if (!chunk) continue;

          receivedAny = true;
          appendToMessage(assistantMsg.id, chunk);

          if (voiceActiveRef.current) {
            speechBuffer += chunk;
            const { chunks, remainder } = extractSpeakableChunks(speechBuffer);
            speechBuffer = remainder;
            for (const sentence of chunks) {
              enqueueSpeech(sentence);
            }
          }
        }

        streamDoneRef.current = true;

        if (voiceActiveRef.current && speechBuffer.trim().length > 0) {
          enqueueSpeech(speechBuffer);
          speechBuffer = '';
        }

        if (!receivedAny) {
          updateMessage(assistantMsg.id, {
            content: 'I did not receive a response. Please try asking again.',
          });
        }

        if (voiceActiveRef.current && !ttsSpeakingRef.current && ttsQueueRef.current.length === 0) {
          setLiveState('listening');
        }
        setAiStatus('idle');
      } catch (err) {
        streamDoneRef.current = true;
        if (controller.signal.aborted) {
          updateMessage(assistantMsg.id, { interrupted: true });
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Unable to reach the AI tutor right now.';
        setChatError(message);
        setAiStatus('error');
        updateMessage(assistantMsg.id, {
          content: 'I could not connect just now. Please try again in a moment.',
        });
        if (voiceActiveRef.current) {
          setVoiceError(message);
          setLiveState('listening');
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [
      addMessage,
      appendToMessage,
      cancelSpeechSynthesis,
      enqueueSpeech,
      setAiStatus,
      setLiveState,
      tutoringStyle,
      updateMessage,
    ]
  );

  const handleGenerateQuiz = useCallback(async () => {
    if (quizLoading || messages.length === 0) return;
    setQuizLoading(true);
    setQuizError(null);
    setQuizBannerDismissed(true);
    try {
      const payloadMessages = messages
        .filter((m) => m.role !== 'system' && m.content.trim().length > 0)
        .slice(-16)
        .map((m) => ({ role: m.role, content: m.content }));

      const response = await fetch('/api/quiz/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: payloadMessages }),
      });

      const data = (await response.json()) as MasteryQuiz & { error?: string };
      if (!response.ok || !Array.isArray(data.questions)) {
        throw new Error(data.error || 'Could not create the 5-Question Check.');
      }
      setActiveQuiz(data);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Unable to generate quiz right now.');
    } finally {
      setQuizLoading(false);
    }
  }, [messages, quizLoading]);

  const handleQuickAction = useCallback(
    (kind: QuickActionKind) => {
      if (isStreaming) return;
      const promptMap: Record<QuickActionKind, string> = {
        analogy: 'Explain your previous answer again using a much simpler everyday analogy.',
        example: 'Give me a concrete real-world example of what you just explained.',
        summary: 'Give me a crisp 3-bullet quick summary of your previous answer.',
      };
      void sendMessage(promptMap[kind]);
    },
    [isStreaming, sendMessage]
  );

  const handleTeachBackSubmit = useCallback(
    (explanation: string, _sourceContent: string, fromVoice: boolean) => {
      if (isStreaming) return;
      const prompt = `Here is my explanation in my own words (Teach It Back):\n\n"${explanation}"\n\nPlease evaluate my understanding warmly: tell me what I got right, gently fill in any gaps or inaccuracies, and give one quick tip to remember it.`;
      void sendMessage(prompt, { fromVoice: fromVoice && voiceActiveRef.current });
    },
    [isStreaming, sendMessage]
  );

  const stopSpeechRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.abort();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setInterimTranscript('');
  }, []);

  const startSpeechRecognition = useCallback(() => {
    const Recognition = getSpeechRecognitionConstructor();
    if (!Recognition) {
      setVoiceError(
        'Voice recognition is not supported in this browser. Try Chrome or Edge, or type below.'
      );
      return;
    }

    stopSpeechRecognition();

    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      if (isMutedRef.current || !voiceActiveRef.current) return;

      let interim = '';
      let finalText = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalText += `${transcript} `;
        } else {
          interim += transcript;
        }
      }

      const trimmedInterim = interim.trim();
      const trimmedFinal = finalText.trim();

      // Detect barge-in when user starts speaking during AI speech or thinking
      const wordCount = trimmedInterim.split(/\s+/).filter(Boolean).length;
      const elapsedSinceTts = Date.now() - ttsStartedAtRef.current;
      const isBargeIn =
        (voiceStateRef.current === 'speaking' || voiceStateRef.current === 'thinking') &&
        elapsedSinceTts > 450 &&
        (trimmedFinal.length > 0 || wordCount >= 2 || trimmedInterim.length >= 7);

      if (isBargeIn) {
        interruptTurn({ showNotice: true });
      }

      setInterimTranscript(trimmedInterim);

      if (trimmedFinal.length > 0) {
        setInterimTranscript('');
        void sendMessage(trimmedFinal, { fromVoice: true });
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setVoiceError('Microphone permission was denied. Allow mic access in browser settings.');
        return;
      }
      setVoiceError(`Voice input error: ${event.error}`);
    };

    recognition.onend = () => {
      // Auto-restart while Live Voice Mode remains active
      if (voiceActiveRef.current && recognitionRef.current === recognition) {
        try {
          recognition.start();
        } catch {
          // Ignore rapid restart conflicts
        }
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      // Already started
    }
  }, [interruptTurn, sendMessage, stopSpeechRecognition]);

  const closePipWindow = useCallback(() => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
    }
    pipWindowRef.current = null;
    setPipWindow(null);
    setFallbackFloating(false);
  }, []);

  const launchVoiceMode = useCallback(() => {
    setVoiceError(null);
    setInterruptedNotice(false);
    setVoiceActive(true);
    voiceActiveRef.current = true;
    setDimmed(true);
    setLiveState('listening');
    startSpeechRecognition();
    void startMicAnalyser();
  }, [setLiveState, startMicAnalyser, startSpeechRecognition]);

  const endVoiceMode = useCallback(() => {
    voiceActiveRef.current = false;
    setVoiceActive(false);
    setVoiceError(null);
    setInterruptedNotice(false);
    setIsMuted(false);
    setLiveState('idle');
    cancelSpeechSynthesis();
    stopSpeechRecognition();
    stopMicAnalyser();
    closePipWindow();
  }, [cancelSpeechSynthesis, closePipWindow, setLiveState, stopMicAnalyser, stopSpeechRecognition]);

  const handleFloatOut = useCallback(async () => {
    const pipApi = getDocumentPiP();
    if (!pipApi) {
      setFallbackFloating(true);
      return;
    }

    try {
      const win = await pipApi.requestWindow({ width: 220, height: 220 });

      // Clone document stylesheets into the PiP window so animations and fonts carry over
      for (const sheet of Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))) {
        win.document.head.appendChild(sheet.cloneNode(true));
      }
      win.document.body.style.margin = '0';
      win.document.body.style.padding = '0';
      win.document.body.style.backgroundColor = '#111110';
      win.document.body.style.overflow = 'hidden';

      win.addEventListener('pagehide', () => {
        pipWindowRef.current = null;
        setPipWindow(null);
      });

      pipWindowRef.current = win;
      setPipWindow(win);
      setFallbackFloating(false);
    } catch {
      // Gracefully fall back to draggable in-app floating ball
      setFallbackFloating(true);
    }
  }, []);

  const handlePopBackIn = useCallback(() => {
    closePipWindow();
  }, [closePipWindow]);

  const handleStopTextStream = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    setAiStatus('idle');
  }, [setAiStatus]);

  // Allow optional /voice route to launch Live Voice automatically once on arrival
  useEffect(() => {
    if (autoStartVoice && !autoStartedRef.current) {
      autoStartedRef.current = true;
      queueMicrotask(() => launchVoiceMode());
    }
  }, [autoStartVoice, launchVoiceMode]);

  // Escape key interrupts during active speech/thinking in voice mode
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        voiceActiveRef.current &&
        (voiceStateRef.current === 'speaking' || voiceStateRef.current === 'thinking')
      ) {
        event.preventDefault();
        interruptTurn({ showNotice: true });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [interruptTurn]);

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      voiceActiveRef.current = false;
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      cancelSpeechSynthesis();
      stopSpeechRecognition();
      stopMicAnalyser();
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
    };
  }, [cancelSpeechSynthesis, stopMicAnalyser, stopSpeechRecognition]);

  const isFloating = Boolean(pipWindow && !pipWindow.closed) || fallbackFloating;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-obsidian text-alabaster">
      {/* Collapsible Left Sidebar */}
      <ChatSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onNewChat={() => {
          handleStopTextStream();
          if (voiceActive) interruptTurn({ showNotice: false });
          startNewConversation();
          setChatError(null);
          setActiveQuiz(null);
          setQuizError(null);
          setQuizBannerDismissed(false);
          if (typeof window !== 'undefined' && window.innerWidth < 768) {
            setSidebarOpen(false);
          }
        }}
        onSelectChat={(id) => {
          handleStopTextStream();
          loadConversation(id);
          setChatError(null);
          setActiveQuiz(null);
          setQuizError(null);
          setQuizBannerDismissed(false);
          if (typeof window !== 'undefined' && window.innerWidth < 768) {
            setSidebarOpen(false);
          }
        }}
      />

      {/* Main Chat-First Column */}
      <div className="relative flex min-w-0 flex-1 flex-col bg-obsidian">
        {/* Minimalist sidebar toggle only — no dropdowns, no mode switchers on top */}
        {!sidebarOpen && (
          <div className="pointer-events-none absolute left-3.5 top-3.5 z-20">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-border bg-espresso/90 text-sand backdrop-blur-sm transition-colors hover:border-champagne/50 hover:text-alabaster cursor-pointer"
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Scrollable transcript (always visible behind Live Voice Orb) */}
        <div
          ref={scrollContainerRef}
          onScroll={(e) => setScrollPosition(e.currentTarget.scrollTop)}
          className="flex-1 overflow-y-auto px-4 pb-6 pt-12 sm:px-6"
        >
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col">
            {messages.length === 0 ? (
              <div className="my-auto flex flex-col items-center px-2 py-12 text-center">
                <h1 className="font-serif text-3xl font-normal tracking-tight text-alabaster sm:text-4xl">
                  What would you like to learn?
                </h1>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-sand">
                  Ask anything by text or tap the voice orb below to speak freely. I&apos;ll adapt
                  to your topic and pace automatically.
                </p>

                <div className="mt-8 flex flex-wrap justify-center gap-2">
                  {STARTER_SUGGESTIONS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-xl border border-stone-border bg-espresso px-3.5 py-2 text-xs text-sand transition-colors hover:border-champagne/50 hover:text-alabaster cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col space-y-5 pb-4">
                {messages.map((msg, idx) => (
                  <MessageBubble
                    key={msg.id}
                    role={msg.role}
                    content={msg.content}
                    mode={msg.mode}
                    interrupted={msg.interrupted}
                    isStreaming={
                      isStreaming && msg.role === 'assistant' && idx === messages.length - 1
                    }
                    disabledActions={isStreaming}
                    onQuickAction={handleQuickAction}
                    onTeachBackSubmit={handleTeachBackSubmit}
                  />
                ))}

                {/* Inline 5-Question Mastery Check card */}
                {activeQuiz && (
                  <MasteryQuizCard
                    quiz={activeQuiz}
                    onComplete={(score) => saveMasteryScore(score)}
                    onReviewWeakConcepts={(concepts) => {
                      setActiveQuiz(null);
                      void sendMessage(
                        `Help me review these concepts I missed in the mastery check: ${concepts.join(', ')}. Give concise explanations and a quick example for each.`
                      );
                    }}
                    onRetake={() => {
                      setActiveQuiz(null);
                      void handleGenerateQuiz();
                    }}
                    onClose={() => setActiveQuiz(null)}
                  />
                )}
              </div>
            )}
          </div>
        </div>

        {/* Auto-suggested 5-Question Check banner after 4+ messages */}
        {!activeQuiz &&
          !quizBannerDismissed &&
          !masteryScore &&
          messages.length >= 4 &&
          messages.filter((m) => m.role === 'user').length >= 2 && (
            <div className="mx-auto mb-2 w-full max-w-3xl px-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-champagne/30 bg-espresso px-3.5 py-2 text-xs text-alabaster">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 shrink-0 text-champagne" aria-hidden="true" />
                  <span>Ready to lock this in? Try a quick 5-Question Check on this topic.</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={quizLoading || isStreaming}
                    onClick={() => void handleGenerateQuiz()}
                    className="inline-flex items-center gap-1 rounded-lg bg-champagne px-2.5 py-1 text-[11px] font-medium text-obsidian hover:bg-champagne-hover disabled:opacity-45 cursor-pointer"
                  >
                    {quizLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                    Start Check
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuizBannerDismissed(true)}
                    aria-label="Dismiss quiz suggestion"
                    className="rounded p-0.5 text-sand hover:text-alabaster cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}

        {quizError && (
          <div className="mx-auto mb-2 w-full max-w-3xl px-4 sm:px-6">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-terracotta/40 bg-terracotta/12 px-3.5 py-2 text-xs text-[#f0b49e]">
              <span>{quizError}</span>
              <button
                type="button"
                onClick={() => setQuizError(null)}
                className="text-sand hover:text-alabaster cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Non-blocking inline error banner */}
        {chatError && (
          <div
            role="alert"
            className="mx-auto mb-2 w-full max-w-3xl px-4 sm:px-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-terracotta/40 bg-terracotta/12 px-3.5 py-2 text-xs text-[#f0b49e]">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{chatError}</span>
              </div>
              <div className="flex items-center gap-2">
                {lastPrompt && (
                  <button
                    type="button"
                    onClick={() => void sendMessage(lastPrompt)}
                    className="inline-flex items-center gap-1 rounded-lg bg-champagne px-2.5 py-1 text-[11px] font-medium text-obsidian hover:bg-champagne-hover cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setChatError(null)}
                  className="text-sand hover:text-alabaster cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Input Composer (Text + Voice + Socratic Toggle + 5-Question Check) */}
        <div className="mx-auto w-full max-w-3xl px-4 pb-4 pt-1 sm:px-6">
          {messages.some((m) => m.role === 'assistant' && m.content.trim().length > 0) &&
            !activeQuiz && (
              <div className="mb-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={quizLoading || isStreaming}
                  onClick={() => void handleGenerateQuiz()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-border bg-espresso px-3 py-1 text-[11px] font-medium text-sand transition-colors hover:border-champagne/50 hover:text-champagne disabled:opacity-45 cursor-pointer"
                >
                  {quizLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin text-champagne" aria-hidden="true" />
                  ) : (
                    <Award className="h-3 w-3 text-champagne" aria-hidden="true" />
                  )}
                  {quizLoading
                    ? 'Creating Check…'
                    : masteryScore
                      ? `5-Question Check (${masteryScore.score}/${masteryScore.total})`
                      : '5-Question Check'}
                </button>
              </div>
            )}

          <ChatComposer
            value={input}
            onChange={setInput}
            onSend={() => void sendMessage(input)}
            onStop={handleStopTextStream}
            onLaunchVoice={() => {
              if (voiceActive && isFloating) {
                handlePopBackIn();
              } else if (!voiceActive) {
                launchVoiceMode();
              }
            }}
            tutoringStyle={tutoringStyle}
            onChangeTutoringStyle={setTutoringStyle}
            isStreaming={isStreaming}
            voiceActive={voiceActive}
            voiceState={voiceState}
          />
        </div>
      </div>

      {/* Live Voice Orb Overlay (background transcript stays visible & scrollable) */}
      <LiveVoiceOverlay
        visible={voiceActive && !isFloating}
        state={voiceState}
        audioLevel={audioLevel}
        isMuted={isMuted}
        dimmed={dimmed}
        interimTranscript={interimTranscript}
        interruptedNotice={interruptedNotice}
        pipSupported={pipSupported}
        errorMessage={voiceError}
        onToggleDim={() => setDimmed((prev) => !prev)}
        onToggleMute={() => setIsMuted((prev) => !prev)}
        onInterrupt={() => interruptTurn({ showNotice: true })}
        onFloatOut={() => void handleFloatOut()}
        onEnd={endVoiceMode}
      />

      {/* Floating Always-On-Top Voice Ball (Document PiP or draggable fallback) */}
      <FloatingVoiceBall
        pipWindow={pipWindow}
        fallbackFloating={fallbackFloating}
        state={voiceState}
        audioLevel={audioLevel}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted((prev) => !prev)}
        onInterrupt={() => interruptTurn({ showNotice: true })}
        onPopBackIn={handlePopBackIn}
        onEnd={endVoiceMode}
      />
    </div>
  );
}
