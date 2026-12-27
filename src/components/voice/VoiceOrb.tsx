'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import type { LiveOrbState } from '@/lib/voice/live-speech';

interface VoiceOrbProps {
  state: LiveOrbState;
  audioLevel?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'pip';
  className?: string;
}

function usePrefersReducedMotion(): boolean {
  const [prefersReduced, setPrefersReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPrefersReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return prefersReduced;
}

const ORB_PALETTE: Record<
  LiveOrbState,
  { core: string; glow: string; ring: string; label: string }
> = {
  idle: {
    core: 'radial-gradient(circle at 35% 32%, #e8caa6 0%, #c89b6e 48%, #7a5a3a 100%)',
    glow: 'rgba(200, 155, 110, 0.34)',
    ring: 'rgba(200, 155, 110, 0.32)',
    label: 'Ready',
  },
  listening: {
    core: 'radial-gradient(circle at 35% 32%, #9dc2b6 0%, #5e8b7e 50%, #34544b 100%)',
    glow: 'rgba(94, 139, 126, 0.38)',
    ring: 'rgba(94, 139, 126, 0.4)',
    label: 'Listening',
  },
  thinking: {
    core: 'radial-gradient(circle at 35% 32%, #f0cfa7 0%, #d4a373 50%, #865f3c 100%)',
    glow: 'rgba(212, 163, 115, 0.38)',
    ring: 'rgba(212, 163, 115, 0.38)',
    label: 'Thinking',
  },
  speaking: {
    core: 'radial-gradient(circle at 35% 32%, #e7a991 0%, #c97a5c 52%, #7d432f 100%)',
    glow: 'rgba(201, 122, 92, 0.42)',
    ring: 'rgba(201, 122, 92, 0.42)',
    label: 'Speaking',
  },
  interrupted: {
    core: 'radial-gradient(circle at 35% 32%, #e5c6a3 0%, #c89b6e 50%, #7d432f 100%)',
    glow: 'rgba(200, 155, 110, 0.32)',
    ring: 'rgba(200, 155, 110, 0.35)',
    label: 'Listening…',
  },
};

const SIZE_MAP = {
  xs: { container: 'h-6 w-6', orb: 'h-5 w-5', bars: false },
  sm: { container: 'h-12 w-12', orb: 'h-9 w-9', bars: false },
  pip: { container: 'h-24 w-24', orb: 'h-20 w-20', bars: true },
  md: { container: 'h-32 w-32', orb: 'h-24 w-24', bars: true },
  lg: { container: 'h-48 w-48', orb: 'h-36 w-36', bars: true },
};

const WAVE_HEIGHTS = [0.45, 0.85, 1, 0.65, 0.88];

export function VoiceOrb({
  state,
  audioLevel = 0,
  size = 'lg',
  className,
}: VoiceOrbProps) {
  const reducedMotion = usePrefersReducedMotion();
  const palette = ORB_PALETTE[state] ?? ORB_PALETTE.idle;
  const dims = SIZE_MAP[size];
  const levelScale = reducedMotion ? 1 : 1 + Math.min(0.18, audioLevel * 0.22);

  const animationStyle = reducedMotion
    ? 'none'
    : state === 'listening'
      ? 'orb-breathe-listen 2.2s ease-in-out infinite'
      : state === 'thinking'
        ? 'orb-morph-think 5.5s linear infinite'
        : state === 'speaking'
          ? 'orb-pulse-speak 0.95s ease-in-out infinite'
          : 'orb-breathe-idle 3.6s ease-in-out infinite';

  return (
    <div
      className={cn('relative flex items-center justify-center', dims.container, className)}
      role="status"
      aria-label={`Voice tutor ${palette.label.toLowerCase()}`}
    >
      {/* Subtle organic outer ripple */}
      {!reducedMotion && (state === 'listening' || state === 'speaking') && (
        <span
          aria-hidden="true"
          className="voice-orb-layer pointer-events-none absolute inset-0 rounded-full border"
          style={{
            borderColor: palette.ring,
            animation: `orb-ripple ${state === 'speaking' ? '1.6s' : '2.4s'} ease-out infinite`,
          }}
        />
      )}

      {/* Soft ambient radial warmth (no neon) */}
      <span
        aria-hidden="true"
        className="voice-orb-layer pointer-events-none absolute inset-1 rounded-full blur-xl transition-opacity duration-300"
        style={{
          background: palette.glow,
          transform: `scale(${levelScale})`,
          opacity: size === 'xs' ? 0.45 : 0.72,
        }}
      />

      {/* Main sculptural orb */}
      <div
        className={cn(
          'voice-orb-layer relative flex items-center justify-center rounded-full shadow-inner transition-transform duration-200',
          dims.orb
        )}
        style={{
          background: palette.core,
          boxShadow: `inset 0 2px 12px rgba(244, 241, 234, 0.28), 0 12px 34px ${palette.glow}`,
          animation: animationStyle,
          transform: `scale(${levelScale})`,
        }}
      >
        {/* Subtle inner specular highlight */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-[18%] top-[14%] h-[28%] w-[42%] rounded-full bg-alabaster/20 blur-[4px]"
        />

        {dims.bars && (state === 'listening' || state === 'speaking') && (
          <div className="relative z-10 flex items-center gap-1" aria-hidden="true">
            {WAVE_HEIGHTS.map((h, i) => (
              <span
                key={i}
                className="w-1 rounded-full bg-alabaster/90"
                style={{
                  height: `${Math.round(h * (size === 'pip' ? 18 : 26) * (0.75 + Math.min(0.6, audioLevel)))}px`,
                  animation: reducedMotion
                    ? 'none'
                    : `waveform-bar ${state === 'speaking' ? '0.6s' : '1.15s'} ease-in-out infinite`,
                  animationDelay: `${i * 110}ms`,
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function getOrbStateLabel(state: LiveOrbState): string {
  return ORB_PALETTE[state]?.label ?? 'Ready';
}
