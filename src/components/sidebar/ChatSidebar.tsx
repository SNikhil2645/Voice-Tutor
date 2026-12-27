'use client';

import { useMemo } from 'react';
import { PanelLeftClose, Plus, Trash2 } from 'lucide-react';
import { useTutor } from '@/context/TutorContext';
import { cn } from '@/lib/utils';
import type { StoredConversation } from '@/types/storage';

interface ChatSidebarProps {
  open: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
}

function groupByDate(conversations: StoredConversation[]) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  const groups: Array<{ label: string; items: StoredConversation[] }> = [
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Earlier', items: [] },
  ];

  for (const conv of conversations) {
    if (conv.updatedAt >= startOfToday) {
      groups[0].items.push(conv);
    } else if (conv.updatedAt >= startOfYesterday) {
      groups[1].items.push(conv);
    } else {
      groups[2].items.push(conv);
    }
  }

  return groups.filter((group) => group.items.length > 0);
}

export function ChatSidebar({
  open,
  onClose,
  onNewChat,
  onSelectChat,
}: ChatSidebarProps) {
  const { history, conversationId, deleteConversation } = useTutor();

  const grouped = useMemo(() => groupByDate(history), [history]);

  return (
    <>
      {open && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-obsidian/70 backdrop-blur-[2px] md:hidden"
        />
      )}

      <aside
        aria-label="Chat history sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex h-full flex-col border-r border-stone-border bg-espresso transition-[transform,width,opacity] duration-200 md:static md:z-auto',
          open
            ? 'w-72 translate-x-0 opacity-100 md:w-64'
            : 'w-72 -translate-x-full opacity-0 pointer-events-none md:w-0 md:overflow-hidden md:border-r-0'
        )}
      >
        <div className="flex h-full w-72 flex-col md:w-64">
          {/* Brand + collapse */}
          <div className="flex items-center justify-between px-3.5 pb-2 pt-3.5">
            <span className="font-serif text-lg tracking-tight text-alabaster">
              Atelier<span className="text-champagne">.</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Collapse sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sand transition-colors hover:bg-stone hover:text-alabaster cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* New Chat button */}
          <div className="px-3 py-2">
            <button
              type="button"
              onClick={onNewChat}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl border border-stone-border bg-stone px-3 py-2 text-sm font-medium text-alabaster transition-colors hover:border-champagne/50 hover:bg-[#2a2723] cursor-pointer"
            >
              <Plus className="h-4 w-4 text-champagne" aria-hidden="true" />
              New Chat
            </button>
          </div>

          {/* History list */}
          <div className="mt-1 flex-1 overflow-y-auto px-2.5 pb-4">
            {grouped.length === 0 ? (
              <p className="px-2 py-8 text-center text-xs leading-relaxed text-sand/75">
                Your conversations will appear here as you learn.
              </p>
            ) : (
              <nav aria-label="Past conversations" className="space-y-4">
                {grouped.map((group) => (
                  <div key={group.label}>
                    <p className="mb-1.5 px-2.5 text-[10px] font-medium uppercase tracking-widest text-sand/70">
                      {group.label}
                    </p>
                    <ul className="space-y-0.5">
                      {group.items.map((conv) => {
                        const isActive = conv.id === conversationId;
                        const score = conv.masteryScore;
                        return (
                          <li key={conv.id} className="group relative flex items-center">
                            <button
                              type="button"
                              onClick={() => onSelectChat(conv.id)}
                              className={cn(
                                'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 pr-9 text-left text-[13px] transition-colors cursor-pointer',
                                isActive
                                  ? 'bg-stone text-alabaster font-medium'
                                  : 'text-sand hover:bg-stone/60 hover:text-alabaster'
                              )}
                            >
                              <span
                                className={cn(
                                  'h-1.5 w-1.5 shrink-0 rounded-full transition-opacity',
                                  isActive
                                    ? 'bg-champagne opacity-100'
                                    : 'bg-sand/40 opacity-0 group-hover:opacity-60'
                                )}
                                aria-hidden="true"
                              />
                              <span className="flex-1 truncate">{conv.title}</span>
                              {score && (
                                <span
                                  className={cn(
                                    'shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[10px] leading-none group-hover:opacity-0 transition-opacity',
                                    score.score >= 4
                                      ? 'border-eucalyptus/45 bg-eucalyptus/12 text-[#9ec5b9]'
                                      : 'border-champagne/40 bg-champagne/12 text-champagne'
                                  )}
                                  title={`Mastery score: ${score.score}/${score.total}`}
                                >
                                  {score.score}/{score.total}
                                </span>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteConversation(conv.id);
                              }}
                              aria-label={`Delete ${conv.title}`}
                              className="absolute right-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-sand/70 opacity-0 transition-[opacity,color,background-color] hover:bg-obsidian/70 hover:text-[#e69a7f] focus-visible:opacity-100 group-hover:opacity-100 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </nav>
            )}
          </div>

          <div className="border-t border-stone-border/80 px-4 py-3 text-[11px] text-sand/70">
            Saved locally in your browser
          </div>
        </div>
      </aside>
    </>
  );
}
