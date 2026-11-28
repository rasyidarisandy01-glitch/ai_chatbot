'use client';

import { useState, useRef, useEffect } from 'react';
import { MessageSquare, Plus, Trash2, Pencil, X } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import type { ChatSession } from '@/types/chat';

interface SidebarProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  isOpen: boolean;
  onCloseMobile: () => void;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string) => void;
  renamingSessionId: string | null;
  onStartRename: (id: string) => void;
  onCancelRename: () => void;
  onRenameSession: (id: string, newTitle: string) => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function Sidebar({
  sessions,
  activeSessionId,
  isOpen,
  onCloseMobile,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  renamingSessionId,
  onStartRename,
  onCancelRename,
  onRenameSession,
}: SidebarProps) {
  const [draftTitle, setDraftTitle] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const cancelledRef = useRef(false);

  const renamingSession = sessions.find((s) => s.id === renamingSessionId);

  useEffect(() => {
    if (!renamingSessionId || !renamingSession) return;
    cancelledRef.current = false;
    queueMicrotask(() => {
      setDraftTitle(renamingSession.title);
      requestAnimationFrame(() => {
        const input = renameInputRef.current;
        if (input) {
          input.focus();
          input.select();
        }
      });
    });
  }, [renamingSessionId, renamingSession]);

  function commitRename(sessionId: string) {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    const trimmed = draftTitle.trim();
    if (trimmed.length > 0) {
      onRenameSession(sessionId, trimmed);
    }
    onCancelRename();
  }

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col bg-zinc-950 border-r border-zinc-800/80 transition-all duration-200 ease-in-out md:relative ${
          isOpen
            ? 'w-72 translate-x-0'
            : 'w-72 -translate-x-full md:w-0 md:translate-x-0 md:overflow-hidden md:border-r-0'
        }`}
        aria-label="Chat history"
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-zinc-800/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" />
            <span className="font-semibold text-sm tracking-tight text-zinc-100">
              Nyx
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100 md:hidden transition-colors"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 border border-zinc-700/70 px-3.5 py-2.5 text-sm font-medium text-zinc-100 hover:bg-zinc-800 hover:border-zinc-600 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4 text-blue-400" />
            New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-1">
          {sessions.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-zinc-500">
              No conversations yet. Start a new chat!
            </div>
          ) : (
            sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              const isEditing = session.id === renamingSessionId;

              return (
                <div
                  key={session.id}
                  role="button"
                  tabIndex={isEditing ? -1 : 0}
                  onClick={() => {
                    if (isEditing) return;
                    onSelectSession(session.id);
                    onCloseMobile();
                  }}
                  onKeyDown={(e) => {
                    if (isEditing) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectSession(session.id);
                      onCloseMobile();
                    }
                  }}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors ${
                    isEditing ? 'cursor-default' : 'cursor-pointer'
                  } ${
                    isActive
                      ? 'bg-zinc-800/90 text-zinc-100'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <MessageSquare
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-blue-400' : 'text-zinc-500'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <input
                          ref={renameInputRef}
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitRename(session.id);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              cancelledRef.current = true;
                              onCancelRename();
                            }
                          }}
                          onBlur={() => commitRename(session.id)}
                          aria-label="Rename chat title"
                          className="w-full rounded-md border border-blue-500/70 bg-zinc-950 px-1.5 py-0.5 text-sm font-medium text-zinc-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                      ) : (
                        <p
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onStartRename(session.id);
                          }}
                          title="Double-click to rename"
                          className="truncate text-sm font-medium leading-tight"
                        >
                          {session.title}
                        </p>
                      )}
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        {session.provider === 'ollama' ? 'Local' : 'Cloud'} ·{' '}
                        {formatRelativeTime(session.updatedAt)}
                      </p>
                    </div>
                  </div>

                  {!isEditing && (
                    <div
                      className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                        isActive
                          ? 'opacity-70 group-hover:opacity-100 focus-within:opacity-100'
                          : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartRename(session.id);
                        }}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-700/70 hover:text-zinc-100 transition-colors cursor-pointer"
                        aria-label={`Rename ${session.title}`}
                        title="Rename chat"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(session.id);
                        }}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-700/70 hover:text-red-400 transition-colors cursor-pointer"
                        aria-label={`Delete ${session.title}`}
                        title="Delete chat"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </>
  );
}
