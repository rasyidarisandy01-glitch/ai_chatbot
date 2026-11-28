'use client';

import { useState, useEffect } from 'react';
import { X, Sparkles } from 'lucide-react';
import { SYSTEM_INSTRUCTION_PRESETS } from '@/lib/constants';

interface SystemInstructionModalProps {
  isOpen: boolean;
  currentInstruction: string;
  onClose: () => void;
  onSave: (instruction: string) => void;
}

export function SystemInstructionModal({
  isOpen,
  currentInstruction,
  onClose,
  onSave,
}: SystemInstructionModalProps) {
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
      aria-labelledby="system-instruction-title"
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-blue-400" />
            <h2
              id="system-instruction-title"
              className="text-base font-semibold text-zinc-100"
            >
              System Instruction
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-zinc-400">
            Define the assistant&apos;s persona, tone, or rules. This instruction is
            sent with every message in the active chat.
          </p>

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
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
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
              htmlFor="system-instruction-textarea"
              className="block text-xs font-medium text-zinc-300 mb-2"
            >
              Custom Instruction
            </label>
            <textarea
              id="system-instruction-textarea"
              rows={5}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g., You are a concise TypeScript expert..."
              className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-y"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-zinc-800 bg-zinc-950/50 px-5 py-3.5">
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
              onSave(draft);
              onClose();
            }}
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 transition-colors cursor-pointer"
          >
            Save Instruction
          </button>
        </div>
      </div>
    </div>
  );
}
