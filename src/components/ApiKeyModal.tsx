'use client';

import { useState, useEffect } from 'react';
import { KeyRound, X, Eye, EyeOff, Trash2 } from 'lucide-react';

interface ApiKeyModalProps {
  isOpen: boolean;
  currentApiKey: string;
  currentTavilyApiKey: string;
  onClose: () => void;
  onSave: (apiKey: string) => void;
  onSaveTavilyKey: (apiKey: string) => void;
}

export function ApiKeyModal({
  isOpen,
  currentApiKey,
  currentTavilyApiKey,
  onClose,
  onSave,
  onSaveTavilyKey,
}: ApiKeyModalProps) {
  const [draft, setDraft] = useState(currentApiKey);
  const [tavilyDraft, setTavilyDraft] = useState(currentTavilyApiKey);
  const [showKey, setShowKey] = useState(false);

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
      aria-labelledby="api-key-modal-title"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-blue-400" />
            <h2
              id="api-key-modal-title"
              className="text-base font-semibold text-zinc-100"
            >
              API Keys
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
            Provide your own Google Gemini API key. It is stored
            locally in your browser&apos;s <code className="text-zinc-300">localStorage</code>{' '}
            and sent via request headers. Leave empty to use the server&apos;s{' '}
            <code className="text-zinc-300">.env.local</code> key. The Tavily
            search key is also stored locally or can be set as{' '}
            <code className="text-zinc-300">TAVILY_API_KEY</code> on the server.
          </p>

          <div>
            <label
              htmlFor="gemini-api-key-input"
              className="block text-xs font-medium text-zinc-300 mb-2"
            >
              API Key
            </label>
            <div className="relative flex items-center">
              <input
                id="gemini-api-key-input"
                type={showKey ? 'text' : 'password'}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="AIza..."
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 pl-3.5 pr-10 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="absolute right-2.5 rounded-md p-1 text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                title={showKey ? 'Hide API key' : 'Show API key'}
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="tavily-api-key-input"
              className="block text-xs font-medium text-zinc-300 mb-2"
            >
              Tavily Search API Key
            </label>
            <input
              id="tavily-api-key-input"
              type="password"
              value={tavilyDraft}
              onChange={(e) => setTavilyDraft(e.target.value)}
              placeholder="tvly-..."
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3.5 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <p className="mt-2 text-xs text-zinc-400">
              Required to enable Web Search (get a free key at{' '}
              <a
                href="https://tavily.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-400 underline underline-offset-2 hover:text-blue-300"
              >
                tavily.com
              </a>
              ).
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2.5 border-t border-zinc-800 bg-zinc-950/50 px-5 py-3.5">
          <div>
            {currentApiKey && (
              <button
                type="button"
                onClick={() => {
                  onSave('');
                  onClose();
                }}
                className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Key
              </button>
            )}
          </div>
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
                onSave(draft.trim());
                onSaveTavilyKey(tavilyDraft.trim());
                onClose();
              }}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 transition-colors cursor-pointer"
            >
              Save Keys
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
