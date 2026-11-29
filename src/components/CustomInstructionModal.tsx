'use client';

import { useState, useEffect } from 'react';
import { X, Sparkles, Lock, Unlock } from 'lucide-react';
import { SYSTEM_INSTRUCTION_PRESETS } from '@/lib/constants';

interface CustomInstructionModalProps {
  isOpen: boolean;
  currentInstruction: string;
  locked: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (instruction: string) => boolean;
  onSaveAsDefault: (instruction: string) => void;
  onToggleLock: (locked: boolean) => void;
}

export function CustomInstructionModal({
  isOpen,
  currentInstruction,
  locked,
  error,
  onClose,
  onSave,
  onSaveAsDefault,
  onToggleLock,
}: CustomInstructionModalProps) {
  const [draft, setDraft] = useState(currentInstruction);

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-instruction-title"
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-blue-400" />
            <h2
              id="custom-instruction-title"
              className="text-base font-semibold text-zinc-100"
            >
              Custom Instruction
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleLock(!locked)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
              aria-label={locked ? 'Unlock custom instruction' : 'Lock custom instruction'}
              aria-pressed={locked}
              title={locked ? 'Unlock to edit' : 'Lock against changes'}
            >
              {locked ? (
                <Unlock className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              {locked ? 'Unlock' : 'Lock'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-zinc-400">
            Define your preferred assistant style or behavior for this
            conversation.
          </p>

          <div className="inline-flex rounded-full border border-blue-500/25 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-300">
            Editing settings for current conversation only
          </div>

          <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 px-3 py-2 text-xs text-blue-300">
            Nyx Core Rules are permanently active in the background and cannot
            be changed by this instruction.
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </p>
          )}

          <div>
            <span className="block text-xs font-medium text-zinc-300 mb-2">
              Quick Presets
            </span>
            <div className="flex flex-wrap gap-2">
              {SYSTEM_INSTRUCTION_PRESETS.map((preset) => {
                const isActive = draft.trim() === preset.instruction.trim();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraft(preset.instruction)}
                    disabled={locked}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                      isActive
                        ? 'border-blue-500/60 bg-blue-500/15 text-blue-300'
                        : 'border-zinc-700/80 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="custom-instruction-textarea"
              className="block text-xs font-medium text-zinc-300 mb-2"
            >
              Custom Instruction
            </label>
            <textarea
              id="custom-instruction-textarea"
              rows={5}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={locked}
              placeholder="e.g., You are a concise TypeScript expert..."
              className="w-full resize-y rounded-xl border border-zinc-700/80 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-zinc-800 bg-zinc-950/50 px-5 py-3.5">
        <button
          type="button"
          onClick={() => onSaveAsDefault(draft)}
          className="rounded-xl border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
        >
          Save as Default for New Chats
        </button>
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (onSave(draft)) onClose();
            }}
            disabled={locked}
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save Custom Instruction
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}
