'use client';

import { useState, useEffect } from 'react';
import { Server, X, RotateCcw } from 'lucide-react';
import { DEFAULT_OLLAMA_URL } from '@/lib/constants';

interface OllamaSettingsModalProps {
  isOpen: boolean;
  currentUrl: string;
  onClose: () => void;
  onSave: (url: string) => void;
}

export function OllamaSettingsModal({
  isOpen,
  currentUrl,
  onClose,
  onSave,
}: OllamaSettingsModalProps) {
  const [draft, setDraft] = useState(currentUrl || DEFAULT_OLLAMA_URL);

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
      aria-labelledby="ollama-settings-title"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Server className="h-5 w-5 text-emerald-400" />
            <h2
              id="ollama-settings-title"
              className="text-base font-semibold text-zinc-100"
            >
              Ollama Server Settings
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
          <p className="text-xs leading-relaxed text-zinc-400">
            Configure the base URL for your local or remote Ollama instance.
            Saved locally in your browser&apos;s{' '}
            <code className="text-zinc-300">localStorage</code>.
          </p>

          <div>
            <label
              htmlFor="ollama-url-input"
              className="block text-xs font-medium text-zinc-300 mb-2"
            >
              Ollama Base URL
            </label>
            <input
              id="ollama-url-input"
              type="url"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={DEFAULT_OLLAMA_URL}
              spellCheck={false}
              className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3.5 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2.5 border-t border-zinc-800 bg-zinc-950/50 px-5 py-3.5">
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_OLLAMA_URL)}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Default
          </button>

          <div className="flex items-center gap-2">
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
                const trimmed = draft.trim().replace(/\/+$/, '');
                onSave(trimmed || DEFAULT_OLLAMA_URL);
                onClose();
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 transition-colors cursor-pointer"
            >
              Save &amp; Connect
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
