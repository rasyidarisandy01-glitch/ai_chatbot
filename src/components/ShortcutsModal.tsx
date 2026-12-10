'use client';

import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[];
  description: string;
}

const SHORTCUT_GROUPS: { title: string; items: ShortcutItem[] }[] = [
  {
    title: 'Navigation & Layout',
    items: [
      { keys: ['/', 'or', 'Ctrl', 'K'], description: 'Focus chat input' },
      { keys: ['Alt', 'B', 'or', 'Ctrl', 'B'], description: 'Toggle sidebar' },
      { keys: ['Alt', 'N', 'or', 'Ctrl', 'Shift', 'O'], description: 'New chat & focus input' },
      { keys: ['Alt', '↑ / ↓'], description: 'Previous / next chat session' },
      { keys: ['Alt', 'R', 'or', 'F2'], description: 'Rename active chat session' },
      { keys: ['Alt', 'M'], description: 'Switch Cloud (Gemini) / Local (Ollama)' },
      { keys: ['Alt', 'I'], description: 'Toggle Custom Instruction modal' },
      { keys: ['Alt', 'P'], description: 'Toggle Model Parameters panel' },
      { keys: ['Alt', 'G'], description: 'Toggle Reasoning mode for this conversation' },
      { keys: ['Alt', 'W'], description: 'Toggle Web Search for this conversation' },
      { keys: ['Alt', 'T'], description: 'Toggle Dark / Light theme' },
      { keys: ['Alt', 'Y'], description: 'Open Persistent Memory' },
      { keys: ['Alt', 'V'], description: 'Open / close Voice Call Mode' },
    ],
  },
  {
    title: 'Chat & Streaming',
    items: [
      { keys: ['Enter'], description: 'Send message' },
      { keys: ['Shift', 'Enter'], description: 'Insert new line' },
      { keys: ['↑'], description: 'Recall last sent message (when input is empty)' },
      { keys: ['Space'], description: 'Interrupt Nyx while in Voice Call Mode' },
      { keys: ['Alt+1', 'Alt+2', 'Alt+3'], description: 'Trigger AI Action Choice' },
      { keys: ['Esc'], description: 'Stop streaming, end voice call, close modal, or blur input' },
    ],
  },
  {
    title: 'Help',
    items: [
      { keys: ['Shift', '?', 'or', 'Ctrl', '/'], description: 'Toggle this shortcuts guide' },
    ],
  },
];

export function ShortcutsModal({ isOpen, onClose }: ShortcutsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-5 w-5 text-blue-400" />
            <h2
              id="shortcuts-modal-title"
              className="text-base font-semibold text-zinc-100"
            >
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5 space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {group.title}
              </h3>
              <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800/80 bg-zinc-950/60">
                {group.items.map((item) => (
                  <div
                    key={item.description}
                    className="flex items-center justify-between gap-4 px-3.5 py-2.5"
                  >
                    <span className="text-xs sm:text-sm text-zinc-300">
                      {item.description}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((key, idx) =>
                        key === 'or' ? (
                          <span
                            key={`${key}-${idx}`}
                            className="px-1 text-[11px] text-zinc-500"
                          >
                            or
                          </span>
                        ) : (
                          <kbd
                            key={`${key}-${idx}`}
                            className="rounded-md border border-zinc-700/80 bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] font-medium text-zinc-200 shadow-xs"
                          >
                            {key}
                          </kbd>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-950/50 px-5 py-3 text-xs text-zinc-500">
          <span>Use Cmd instead of Ctrl on macOS</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-zinc-800 px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
