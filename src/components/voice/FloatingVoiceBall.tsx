'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Mic, MicOff, Square, X } from 'lucide-react';
import { VoiceOrb, getOrbStateLabel } from './VoiceOrb';
import type {
  DocumentPictureInPictureWindow,
  LiveOrbState,
} from '@/lib/voice/live-speech';

interface FloatingContentProps {
  state: LiveOrbState;
  audioLevel: number;
  isMuted: boolean;
  onToggleMute: () => void;
  onInterrupt: () => void;
  onPopBackIn: () => void;
  onEnd: () => void;
}

function FloatingBallInner({
  state,
  audioLevel,
  isMuted,
  onToggleMute,
  onInterrupt,
  onPopBackIn,
  onEnd,
}: FloatingContentProps) {
  const canInterrupt = state === 'speaking' || state === 'thinking';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        padding: '14px 12px',
        backgroundColor: '#111110',
        color: '#f4f1ea',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        boxSizing: 'border-box',
      }}
    >
      <div
        onClick={canInterrupt ? onInterrupt : undefined}
        title={canInterrupt ? 'Tap to interrupt' : getOrbStateLabel(state)}
        style={{
          cursor: canInterrupt ? 'pointer' : 'default',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <VoiceOrb state={state} audioLevel={audioLevel} size="pip" />
        <span
          style={{
            fontSize: '11px',
            letterSpacing: '0.04em',
            color: '#a39e93',
            fontWeight: 500,
          }}
        >
          {isMuted && state === 'listening' ? 'Muted' : getOrbStateLabel(state)}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
        }}
      >
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          title={isMuted ? 'Unmute' : 'Mute'}
          style={{
            width: '34px',
            height: '34px',
            borderRadius: '9999px',
            border: `1px solid ${isMuted ? 'rgba(201,122,92,0.5)' : '#2e2b27'}`,
            backgroundColor: isMuted ? 'rgba(201,122,92,0.18)' : '#22201d',
            color: isMuted ? '#e69a7f' : '#f4f1ea',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          {isMuted ? <MicOff size={15} /> : <Mic size={15} />}
        </button>

        {canInterrupt && (
          <button
            type="button"
            onClick={onInterrupt}
            aria-label="Interrupt tutor"
            title="Interrupt"
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '9999px',
              border: '1px solid rgba(201,122,92,0.5)',
              backgroundColor: 'rgba(201,122,92,0.2)',
              color: '#f0b49e',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Square size={12} fill="currentColor" />
          </button>
        )}

        <button
          type="button"
          onClick={onPopBackIn}
          aria-label="Pop back into main app"
          title="Pop back in"
          style={{
            width: '34px',
            height: '34px',
            borderRadius: '9999px',
            border: '1px solid #2e2b27',
            backgroundColor: '#22201d',
            color: '#f4f1ea',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <Maximize2 size={14} />
        </button>

        <button
          type="button"
          onClick={onEnd}
          aria-label="End voice session"
          title="End voice"
          style={{
            width: '34px',
            height: '34px',
            borderRadius: '9999px',
            border: 'none',
            backgroundColor: '#c89b6e',
            color: '#111110',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

interface FloatingVoiceBallProps extends FloatingContentProps {
  pipWindow: DocumentPictureInPictureWindow | null;
  fallbackFloating: boolean;
}

/**
 * Renders the floating always-on-top voice ball either inside a
 * Document Picture-in-Picture window (portal) OR as a draggable in-app
 * floating widget when Document PiP is unavailable.
 */
export function FloatingVoiceBall({
  pipWindow,
  fallbackFloating,
  ...controls
}: FloatingVoiceBallProps) {
  const [position, setPosition] = useState({ x: 24, y: 24 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  useEffect(() => {
    const handleMove = (event: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = event.clientX - dragRef.current.startX;
      const dy = event.clientY - dragRef.current.startY;
      setPosition({
        x: Math.max(12, Math.min(window.innerWidth - 224, dragRef.current.origX + dx)),
        y: Math.max(12, Math.min(window.innerHeight - 224, dragRef.current.origY + dy)),
      });
    };
    const handleUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, []);

  // Portal into Document Picture-in-Picture window when active
  if (pipWindow && !pipWindow.closed) {
    return createPortal(<FloatingBallInner {...controls} />, pipWindow.document.body);
  }

  // Fallback: draggable in-app floating voice ball
  if (!fallbackFloating) return null;

  return (
    <div
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest('button')) return;
        dragRef.current = {
          startX: event.clientX,
          startY: event.clientY,
          origX: position.x,
          origY: position.y,
        };
      }}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
      className="fixed z-50 h-[212px] w-[212px] cursor-grab overflow-hidden rounded-3xl border border-stone-border bg-obsidian shadow-[0_18px_50px_rgba(0,0,0,0.65)] active:cursor-grabbing"
      aria-label="Draggable floating voice ball"
    >
      <FloatingBallInner {...controls} />
    </div>
  );
}
