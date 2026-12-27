'use client';

import { useRef, useState, type ReactNode } from 'react';
import {
  Check,
  Copy,
  Lightbulb,
  MessageCircle,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Wrench,
  X,
  AlignLeft,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  getSpeechRecognitionConstructor,
  type SpeechRecognitionLike,
} from '@/lib/voice/live-speech';
import type { ChatMode, ChatRole } from '@/types/chat';

export type QuickActionKind = 'analogy' | 'example' | 'summary';

interface MessageBubbleProps {
  role: ChatRole;
  content: string;
  mode?: ChatMode;
  interrupted?: boolean;
  isStreaming?: boolean;
  disabledActions?: boolean;
  onQuickAction?: (kind: QuickActionKind, sourceContent: string) => void;
  onTeachBackSubmit?: (explanation: string, sourceContent: string, fromVoice: boolean) => void;
  className?: string;
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-stone-border bg-[#161513]">
      <div className="flex items-center justify-between border-b border-stone-border bg-espresso/70 px-3.5 py-1.5 text-[11px] text-sand">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-sand transition-colors hover:text-alabaster cursor-pointer"
          aria-label="Copy code block"
        >
          {copied ? (
            <Check className="h-3 w-3 text-eucalyptus" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[12.5px] leading-relaxed text-alabaster">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}

function renderInlineFormatting(text: string): ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="rounded-md border border-stone-border bg-[#161513] px-1.5 py-0.5 font-mono text-[0.86em] text-[#e8caa6]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-alabaster">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return (
        <em key={idx} className="italic text-[#e5dfd3]">
          {token.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{token}</span>;
  });
}

function renderMarkdown(content: string): ReactNode {
  const segments = content.split(/(```[\s\S]*?```)/g);
  return segments.map((segment, index) => {
    if (segment.startsWith('```') && segment.endsWith('```')) {
      const inner = segment.slice(3, -3);
      const newlineIdx = inner.indexOf('\n');
      const language = newlineIdx >= 0 ? inner.slice(0, newlineIdx).trim() : '';
      const code = newlineIdx >= 0 ? inner.slice(newlineIdx + 1).replace(/\n$/, '') : inner;
      return <CodeBlock key={index} code={code} language={language || undefined} />;
    }

    const lines = segment.split('\n');
    return (
      <div key={index} className="space-y-2 break-words">
        {lines.map((line, lineIdx) => {
          const trimmed = line.trim();
          if (!trimmed) return <div key={lineIdx} className="h-1" />;

          const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
          if (headingMatch) {
            return (
              <h3
                key={lineIdx}
                className="pt-1 font-serif text-base font-medium tracking-tight text-alabaster"
              >
                {renderInlineFormatting(headingMatch[2])}
              </h3>
            );
          }

          if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
            return (
              <div key={lineIdx} className="flex items-start gap-2.5 pl-1">
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-champagne/80"
                  aria-hidden="true"
                />
                <span className="leading-relaxed">{renderInlineFormatting(trimmed.slice(2))}</span>
              </div>
            );
          }

          const orderedMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
          if (orderedMatch) {
            return (
              <div key={lineIdx} className="flex items-start gap-2.5 pl-1">
                <span className="min-w-4 font-mono text-xs text-champagne">
                  {orderedMatch[1]}.
                </span>
                <span className="leading-relaxed">{renderInlineFormatting(orderedMatch[2])}</span>
              </div>
            );
          }

          return (
            <p key={lineIdx} className="leading-[1.68]">
              {renderInlineFormatting(line)}
            </p>
          );
        })}
      </div>
    );
  });
}

const EXPLAIN_CHIPS: Array<{
  kind: QuickActionKind;
  label: string;
  icon: typeof Lightbulb;
}> = [
  { kind: 'analogy', label: 'Simpler analogy', icon: Lightbulb },
  { kind: 'example', label: 'Real-world example', icon: Wrench },
  { kind: 'summary', label: 'Quick summary', icon: AlignLeft },
];

export function MessageBubble({
  role,
  content,
  mode,
  interrupted,
  isStreaming,
  disabledActions = false,
  onQuickAction,
  onTeachBackSubmit,
  className,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [teachOpen, setTeachOpen] = useState(false);
  const [teachText, setTeachText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [usedVoice, setUsedVoice] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  if (role === 'system') {
    return (
      <div className={cn('my-2 flex justify-center', className)}>
        <span className="rounded-full border border-stone-border bg-espresso px-3 py-1 text-xs text-sand">
          {content}
        </span>
      </div>
    );
  }

  const isUser = role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const stopRecording = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setIsRecording(false);
  };

  const toggleVoiceInput = () => {
    if (isRecording) {
      stopRecording();
      return;
    }
    const Recognition = getSpeechRecognitionConstructor();
    if (!Recognition) return;

    const rec = new Recognition();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      let spoken = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          spoken += `${event.results[i][0]?.transcript ?? ''} `;
        }
      }
      if (spoken.trim()) {
        setUsedVoice(true);
        setTeachText((prev) => `${prev}${prev ? ' ' : ''}${spoken.trim()}`);
      }
    };
    rec.onerror = () => setIsRecording(false);
    rec.onend = () => setIsRecording(false);
    recognitionRef.current = rec;
    try {
      rec.start();
      setIsRecording(true);
    } catch {
      setIsRecording(false);
    }
  };

  const handleSubmitTeachBack = () => {
    const trimmed = teachText.trim();
    if (!trimmed) return;
    stopRecording();
    onTeachBackSubmit?.(trimmed, content, usedVoice);
    setTeachText('');
    setUsedVoice(false);
    setTeachOpen(false);
  };

  if (isUser) {
    return (
      <div
        className={cn(
          'flex w-full flex-col items-end animate-[fade-up_180ms_ease-out]',
          className
        )}
      >
        <div className="max-w-[85%] rounded-2xl rounded-br-md border border-user-border bg-user-bubble px-4 py-2.5 text-[14.5px] leading-relaxed text-alabaster sm:max-w-[76%]">
          <p className="whitespace-pre-wrap break-words">{content}</p>
        </div>
        {mode === 'voice' && (
          <span className="mt-1 inline-flex items-center gap-1 px-1 text-[11px] text-sand/80">
            <Mic className="h-3 w-3 text-eucalyptus" aria-hidden="true" />
            spoken
          </span>
        )}
      </div>
    );
  }

  const showActions = !isStreaming && content.trim().length > 0;

  return (
    <div
      className={cn(
        'group flex w-full flex-col items-start animate-[fade-up_200ms_ease-out]',
        className
      )}
    >
      <div className="w-full rounded-2xl border border-stone-border bg-stone px-4 py-3.5 text-[14.5px] text-alabaster sm:px-5 sm:py-4">
        {content.trim().length > 0 ? (
          renderMarkdown(content)
        ) : isStreaming ? (
          <div className="flex items-center gap-1.5 py-1 text-xs text-sand" aria-live="polite">
            <span
              className="h-1.5 w-1.5 rounded-full bg-amber-sand"
              style={{ animation: 'typing-dot 1.2s infinite ease-in-out' }}
            />
            <span
              className="h-1.5 w-1.5 rounded-full bg-amber-sand"
              style={{ animation: 'typing-dot 1.2s 0.16s infinite ease-in-out' }}
            />
            <span
              className="h-1.5 w-1.5 rounded-full bg-amber-sand"
              style={{ animation: 'typing-dot 1.2s 0.32s infinite ease-in-out' }}
            />
          </div>
        ) : null}
      </div>

      {/* Subtle meta + "Explain Differently" & "Teach It Back" chips */}
      {showActions && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 px-0.5">
          {onQuickAction &&
            EXPLAIN_CHIPS.map((chip) => {
              const Icon = chip.icon;
              return (
                <button
                  key={chip.kind}
                  type="button"
                  disabled={disabledActions}
                  onClick={() => onQuickAction(chip.kind, content)}
                  className="inline-flex items-center gap-1 rounded-full border border-stone-border bg-espresso px-2.5 py-1 text-[11px] text-sand transition-colors hover:border-champagne/45 hover:text-champagne disabled:opacity-45 cursor-pointer"
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {chip.label}
                </button>
              );
            })}

          {onTeachBackSubmit && (
            <button
              type="button"
              disabled={disabledActions}
              onClick={() => setTeachOpen((prev) => !prev)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-45 cursor-pointer',
                teachOpen
                  ? 'border-champagne/60 bg-champagne/15 text-champagne'
                  : 'border-stone-border bg-espresso text-sand hover:border-eucalyptus/60 hover:text-[#9ec5b9]'
              )}
            >
              <MessageCircle className="h-3 w-3" aria-hidden="true" />
              Teach it back
            </button>
          )}

          <div className="ml-1 flex items-center gap-2.5 text-[11px] text-sand/75">
            {mode === 'voice' && (
              <span className="inline-flex items-center gap-1">
                <Mic className="h-3 w-3 text-terracotta" aria-hidden="true" />
                voice
              </span>
            )}
            {interrupted && <span className="text-[#e69a7f]">interrupted</span>}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 text-sand/75 transition-colors hover:text-alabaster cursor-pointer"
              aria-label="Copy response"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-eucalyptus" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Inline Teach It Back input card */}
      {teachOpen && (
        <div className="mt-2.5 w-full rounded-2xl border border-eucalyptus/35 bg-espresso p-3.5 animate-[fade-up_160ms_ease-out]">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9ec5b9]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Teach it back in your own words
            </span>
            <button
              type="button"
              onClick={() => {
                stopRecording();
                setTeachOpen(false);
              }}
              aria-label="Close teach it back"
              className="rounded-md p-1 text-sand hover:text-alabaster cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <textarea
            rows={2}
            value={teachText}
            onChange={(e) => setTeachText(e.target.value)}
            placeholder="Explain this concept as if teaching a friend — by typing or tapping the mic…"
            className="w-full resize-none rounded-xl border border-stone-border bg-stone px-3 py-2 text-sm text-alabaster placeholder:text-sand/65 focus:border-eucalyptus/60 focus:outline-none"
          />

          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={toggleVoiceInput}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer',
                isRecording
                  ? 'border-terracotta/50 bg-terracotta/15 text-[#f0b49e]'
                  : 'border-stone-border bg-stone text-sand hover:border-eucalyptus/50 hover:text-alabaster'
              )}
            >
              {isRecording ? (
                <>
                  <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                  Stop mic
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  Speak it
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSubmitTeachBack}
              disabled={!teachText.trim() || disabledActions}
              className="inline-flex items-center gap-1.5 rounded-lg bg-champagne px-3 py-1.5 text-xs font-medium text-obsidian transition-colors hover:bg-champagne-hover disabled:opacity-45 cursor-pointer"
            >
              <Send className="h-3 w-3" aria-hidden="true" />
              Grade my explanation
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
