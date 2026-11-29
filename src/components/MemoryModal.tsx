'use client';

import { useState, type FormEvent } from 'react';
import { Brain, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { MemoryItem } from '@/lib/memory';

interface MemoryModalProps {
  memories: MemoryItem[];
  enabled: boolean;
  error: string | null;
  onClose: () => void;
  onToggleEnabled: (enabled: boolean) => void;
  onAddMemory: (content: string) => boolean;
  onUpdateMemory: (id: string, content: string) => boolean;
  onDeleteMemory: (id: string) => void;
  onClearMemories: () => void;
}

export function MemoryModal({
  memories,
  enabled,
  error,
  onClose,
  onToggleEnabled,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onClearMemories,
}: MemoryModalProps) {
  const [newMemory, setNewMemory] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (onAddMemory(newMemory)) setNewMemory('');
  }

  function startEditing(memory: MemoryItem) {
    setEditingId(memory.id);
    setEditDraft(memory.content);
  }

  function saveEdit(id: string) {
    if (onUpdateMemory(id, editDraft)) setEditingId(null);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="memory-modal-title"
    >
      <div
        className="flex max-h-[min(90vh,720px)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl shadow-black/60"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Brain className="h-5 w-5 text-blue-400" />
            <div>
              <h2
                id="memory-modal-title"
                className="text-base font-semibold text-zinc-100"
              >
                Persistent Memory
              </h2>
              <p className="text-xs text-zinc-500">
                Shared across all chats and providers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close memory manager"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-950/50 p-3.5">
            <div>
              <p className="text-sm font-medium text-zinc-100">
                Use persistent memory
              </p>
              <p className="mt-0.5 text-xs text-zinc-500">
                Include saved facts in new requests and let Nyx save important
                details you share.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label="Enable persistent memory"
              onClick={() => onToggleEnabled(!enabled)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                enabled ? 'bg-blue-600' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </p>
          )}

          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              value={newMemory}
              onChange={(event) => setNewMemory(event.target.value)}
              placeholder="Add a preference, fact, or context..."
              aria-label="New memory"
              className="min-w-0 flex-1 rounded-xl border border-zinc-700/80 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={!newMemory.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </form>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                Saved memories ({memories.length})
              </h3>
              {memories.length > 0 && (
                <button
                  type="button"
                  onClick={onClearMemories}
                  className="rounded-md px-2 py-1 text-xs font-medium text-red-400 transition-colors hover:bg-red-500/10"
                >
                  Clear All Memories
                </button>
              )}
            </div>
            {memories.length === 0 ? (
              <p className="rounded-xl border border-dashed border-zinc-700/80 px-4 py-8 text-center text-sm text-zinc-500">
                No memories saved yet. Add one above or ask Nyx to remember
                something.
              </p>
            ) : (
              <ul className="space-y-2">
                {[...memories].reverse().map((memory) => (
                  <li
                    key={memory.id}
                    className="flex items-start gap-2 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3"
                  >
                    {editingId === memory.id ? (
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        <textarea
                          value={editDraft}
                          onChange={(event) => setEditDraft(event.target.value)}
                          aria-label="Edit memory"
                          rows={2}
                          className="min-w-0 flex-1 resize-y rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-2 text-sm text-zinc-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() => saveEdit(memory.id)}
                          disabled={!editDraft.trim()}
                          className="rounded-lg p-2 text-emerald-400 transition-colors hover:bg-emerald-500/10 disabled:opacity-40"
                          aria-label="Save memory"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
                          aria-label="Cancel editing"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <p className="whitespace-pre-wrap break-words text-sm text-zinc-200">
                            {memory.content}
                          </p>
                          <p className="mt-1 text-[10px] text-zinc-500">
                            Saved {new Date(memory.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => startEditing(memory)}
                          className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
                          aria-label="Edit memory"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMemory(memory.id)}
                          className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-red-500/10 hover:text-red-400"
                          aria-label="Delete memory"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-zinc-800 bg-zinc-950/50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
