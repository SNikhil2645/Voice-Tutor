'use client';

import { useEffect, useRef } from 'react';
import { ArrowUp, Compass, Square, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LiveOrbState } from '@/lib/voice/live-speech';
import type { TutoringStyle } from '@/types/storage';

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop?: () => void;
  onLaunchVoice: () => void;
  tutoringStyle: TutoringStyle;
  onChangeTutoringStyle: (style: TutoringStyle) => void;
  isStreaming?: boolean;
  voiceActive?: boolean;
  voiceState?: LiveOrbState;
  placeholder?: string;
  className?: string;
}

/**
 * Gemini Live–style 4-bar vertical audio waveform icon with subtle hover animation.
 */
function WaveformVoiceIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={cn(
        'overflow-visible transition-colors duration-200',
        active ? 'text-obsidian' : 'text-champagne group-hover:text-alabaster'
      )}
    >
      <rect
        x="2.5"
        y="7.5"
        width="2.4"
        height="5"
        rx="1.2"
        fill="currentColor"
        className="origin-center transition-transform duration-200 group-hover:scale-y-125"
        style={
          active
            ? { animation: 'waveform-bar 0.9s ease-in-out infinite', animationDelay: '0ms' }
            : undefined
        }
      />
      <rect
        x="6.7"
        y="3.5"
        width="2.4"
        height="13"
        rx="1.2"
        fill="currentColor"
        className="origin-center transition-transform duration-200 group-hover:scale-y-75"
        style={
          active
            ? { animation: 'waveform-bar 0.7s ease-in-out infinite', animationDelay: '120ms' }
            : undefined
        }
      />
      <rect
        x="10.9"
        y="5.5"
        width="2.4"
        height="9"
        rx="1.2"
        fill="currentColor"
        className="origin-center transition-transform duration-200 group-hover:scale-y-125"
        style={
          active
            ? { animation: 'waveform-bar 0.8s ease-in-out infinite', animationDelay: '220ms' }
            : undefined
        }
      />
      <rect
        x="15.1"
        y="8"
        width="2.4"
        height="4"
        rx="1.2"
        fill="currentColor"
        className="origin-center transition-transform duration-200 group-hover:scale-y-150"
        style={
          active
            ? { animation: 'waveform-bar 1s ease-in-out infinite', animationDelay: '80ms' }
            : undefined
        }
      />
    </svg>
  );
}

export function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  onLaunchVoice,
  tutoringStyle,
  onChangeTutoringStyle,
  isStreaming = false,
  voiceActive = false,
  placeholder = 'Ask anything, or tap the waveform to speak…',
  className,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const hasText = value.trim().length > 0;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(180, el.scrollHeight)}px`;
  }, [value]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        textareaRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (hasText && !isStreaming) {
        onSend();
      }
    }
  };

  return (
    <div className={cn('w-full', className)}>
      <div className="rounded-2xl border border-stone-border bg-stone px-3.5 pb-2.5 pt-2.5 shadow-[0_8px_30px_rgba(0,0,0,0.35)] transition-colors focus-within:border-champagne/55">
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            tutoringStyle === 'socratic'
              ? 'Ask a question — I’ll guide you with hints & questions…'
              : placeholder
          }
          aria-label="Message input"
          className="max-h-[180px] min-h-[30px] w-full resize-none bg-transparent py-1 text-[14.5px] leading-relaxed text-alabaster placeholder:text-sand/70 focus:outline-none"
        />

        {/* Bottom action row: Direct/Socratic pill left, Send + Waveform right */}
        <div className="mt-1.5 flex items-center justify-between gap-2">
          {/* Subtle Direct vs Socratic pill toggle */}
          <div
            role="radiogroup"
            aria-label="Tutoring style"
            className="inline-flex items-center rounded-full border border-stone-border bg-espresso p-0.5"
          >
            <button
              type="button"
              role="radio"
              aria-checked={tutoringStyle === 'direct'}
              onClick={() => onChangeTutoringStyle('direct')}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                tutoringStyle === 'direct'
                  ? 'bg-user-bubble text-alabaster'
                  : 'text-sand hover:text-alabaster'
              )}
              title="Direct, clear explanations"
            >
              <Zap className="h-3 w-3" aria-hidden="true" />
              Direct
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={tutoringStyle === 'socratic'}
              onClick={() => onChangeTutoringStyle('socratic')}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                tutoringStyle === 'socratic'
                  ? 'bg-champagne/18 text-champagne'
                  : 'text-sand hover:text-alabaster'
              )}
              title="Guide Me mode — hints and questions instead of full answers"
            >
              <Compass className="h-3 w-3" aria-hidden="true" />
              Socratic
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop response"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-border bg-user-bubble text-alabaster transition-colors hover:bg-[#3a352f] cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!hasText}
                aria-label="Send message"
                className={cn(
                  'inline-flex h-9 w-9 items-center justify-center rounded-xl transition-[opacity,transform,background-color,color] duration-150',
                  hasText
                    ? 'bg-champagne text-obsidian hover:bg-champagne-hover active:scale-95 cursor-pointer'
                    : 'bg-user-bubble text-sand/40 cursor-not-allowed opacity-65'
                )}
              >
                <ArrowUp className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
              </button>
            )}

            {/* Gemini Live–style 4-bar vertical waveform voice trigger */}
            <button
              type="button"
              onClick={onLaunchVoice}
              aria-label={voiceActive ? 'Return to Live Voice Mode' : 'Launch Live Voice Mode'}
              title="Live Voice Mode"
              className={cn(
                'group inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-[background-color,border-color,transform] duration-150 cursor-pointer active:scale-95',
                voiceActive
                  ? 'border-champagne bg-champagne text-obsidian'
                  : 'border-stone-border bg-espresso hover:border-champagne/60 hover:bg-user-bubble'
              )}
            >
              <WaveformVoiceIcon active={voiceActive} />
            </button>
          </div>
        </div>
      </div>

      <p className="mt-2 text-center text-[11px] text-sand/60">
        Enter to send · Shift + Enter for new line ·{' '}
        {tutoringStyle === 'socratic' ? 'Socratic hints enabled' : 'Tap waveform for Live Voice'}
      </p>
    </div>
  );
}
