'use client';

import {
  Eye,
  EyeOff,
  Mic,
  MicOff,
  PictureInPicture2,
  Square,
  X,
} from 'lucide-react';
import { VoiceOrb, getOrbStateLabel } from './VoiceOrb';
import { cn } from '@/lib/utils';
import type { LiveOrbState } from '@/lib/voice/live-speech';

interface LiveVoiceOverlayProps {
  visible: boolean;
  state: LiveOrbState;
  audioLevel: number;
  isMuted: boolean;
  dimmed: boolean;
  interimTranscript: string;
  interruptedNotice: boolean;
  pipSupported: boolean;
  errorMessage: string | null;
  onToggleDim: () => void;
  onToggleMute: () => void;
  onInterrupt: () => void;
  onFloatOut: () => void;
  onEnd: () => void;
}

export function LiveVoiceOverlay({
  visible,
  state,
  audioLevel,
  isMuted,
  dimmed,
  interimTranscript,
  interruptedNotice,
  pipSupported,
  errorMessage,
  onToggleDim,
  onToggleMute,
  onInterrupt,
  onFloatOut,
  onEnd,
}: LiveVoiceOverlayProps) {
  if (!visible) return null;

  const canInterrupt = state === 'speaking' || state === 'thinking';

  return (
    /* Outer backdrop stays pointer-events-none so the transcript behind remains freely scrollable */
    <div
      className={cn(
        'pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center transition-[background-color,backdrop-filter] duration-300',
        dimmed ? 'bg-obsidian/86 backdrop-blur-[6px]' : 'bg-obsidian/22 backdrop-blur-[1px]'
      )}
      aria-label="Live Voice Mode"
    >
      {/* Top floating utility bar (Dim toggle + Float/Pop-Out) */}
      <div className="pointer-events-auto absolute right-4 top-4 flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleDim}
          aria-pressed={!dimmed}
          title={dimmed ? 'Brighten background transcript' : 'Dim background transcript'}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-stone-border bg-espresso/90 px-3 py-1.5 text-xs text-sand backdrop-blur-md transition-colors hover:border-champagne/50 hover:text-alabaster cursor-pointer"
        >
          {dimmed ? (
            <>
              <Eye className="h-3.5 w-3.5 text-champagne" aria-hidden="true" />
              <span className="hidden sm:inline">Show Transcript</span>
            </>
          ) : (
            <>
              <EyeOff className="h-3.5 w-3.5 text-champagne" aria-hidden="true" />
              <span className="hidden sm:inline">Dim Background</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onFloatOut}
          title={
            pipSupported
              ? 'Pop out floating always-on-top voice ball'
              : 'Minimize to draggable floating voice ball'
          }
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-stone-border bg-espresso/90 px-3 py-1.5 text-xs text-sand backdrop-blur-md transition-colors hover:border-champagne/50 hover:text-alabaster cursor-pointer"
        >
          <PictureInPicture2 className="h-3.5 w-3.5 text-champagne" aria-hidden="true" />
          <span className="hidden sm:inline">Float / Pop Out</span>
        </button>
      </div>

      {/* Central sculptural Voice Orb card */}
      <div className="pointer-events-auto flex max-w-sm flex-col items-center px-6 text-center">
        <button
          type="button"
          onClick={canInterrupt ? onInterrupt : undefined}
          title={canInterrupt ? 'Tap orb to interrupt' : undefined}
          aria-label={canInterrupt ? 'Interrupt tutor speech' : `Voice orb: ${getOrbStateLabel(state)}`}
          className={cn(
            'rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne',
            canInterrupt ? 'cursor-pointer' : 'cursor-default'
          )}
        >
          <VoiceOrb state={state} audioLevel={audioLevel} size="lg" />
        </button>

        <p className="mt-5 font-serif text-xl tracking-tight text-alabaster">
          {isMuted && state === 'listening' ? 'Muted' : getOrbStateLabel(state)}
        </p>

        <div className="mt-2 min-h-[2.5rem] max-w-xs">
          {errorMessage ? (
            <p className="rounded-xl border border-terracotta/40 bg-terracotta/12 px-3 py-1.5 text-xs text-[#e69a7f]">
              {errorMessage}
            </p>
          ) : interruptedNotice ? (
            <p className="text-xs font-medium text-champagne">
              Interrupted — go ahead, I&apos;m listening.
            </p>
          ) : interimTranscript ? (
            <p className="line-clamp-2 text-sm italic text-alabaster/90">
              &ldquo;{interimTranscript}&rdquo;
            </p>
          ) : (
            <p className="text-xs text-sand">
              {canInterrupt
                ? 'Speak anytime or tap the orb to interrupt.'
                : isMuted
                  ? 'Tap unmute to continue speaking.'
                  : 'Speak naturally — transcript updates live behind.'}
            </p>
          )}
        </div>

        {/* Bottom minimalist controls */}
        <div className="mt-7 flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={isMuted}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={cn(
              'inline-flex h-12 w-12 items-center justify-center rounded-full border transition-colors cursor-pointer',
              isMuted
                ? 'border-terracotta/50 bg-terracotta/15 text-[#e69a7f]'
                : 'border-stone-border bg-espresso/95 text-alabaster hover:border-champagne/60'
            )}
          >
            {isMuted ? (
              <MicOff className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Mic className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          {canInterrupt && (
            <button
              type="button"
              onClick={onInterrupt}
              aria-label="Interrupt tutor"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-terracotta/45 bg-terracotta/18 px-5 text-xs font-medium text-[#f0b49e] transition-colors hover:bg-terracotta/28 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Interrupt
            </button>
          )}

          <button
            type="button"
            onClick={onEnd}
            aria-label="End live voice mode"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-stone-border bg-champagne text-obsidian transition-colors hover:bg-champagne-hover cursor-pointer"
          >
            <X className="h-5 w-5 stroke-[2.25]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
