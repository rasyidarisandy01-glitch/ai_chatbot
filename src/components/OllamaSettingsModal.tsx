'use client';

import { useState, useEffect } from 'react';
import { Server, X, RotateCcw } from 'lucide-react';
import { DEFAULT_OLLAMA_URL } from '@/lib/constants';
import {
  fetchOllamaModelsClient,
  getOllamaNetworkErrorMessage,
} from '@/lib/ollama';

const CORS_SNIPPETS = [
  {
    label: 'Linux (systemd)',
    command: 'sudo systemctl edit ollama.service',
    detail: 'Add Environment="OLLAMA_ORIGINS=*" under [Service], then restart Ollama.',
  },
  {
    label: 'Linux (manual)',
    command: 'OLLAMA_ORIGINS="*" ollama serve',
    detail: 'Use this instead when starting Ollama directly in a terminal.',
  },
  {
    label: 'macOS',
    command: 'launchctl setenv OLLAMA_ORIGINS "*"',
    detail: 'Set this before restarting the Ollama app.',
  },
  {
    label: 'Windows (PowerShell)',
    command: '$env:OLLAMA_ORIGINS="*"; ollama serve',
    detail: 'For the desktop app, set OLLAMA_ORIGINS in your user environment and restart Ollama.',
  },
];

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
  const [isTesting, setIsTesting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<{
    message: string;
    isError: boolean;
  } | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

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

  async function testConnection() {
    setIsTesting(true);
    setConnectionStatus(null);
    try {
      const models = await fetchOllamaModelsClient(draft);
      setConnectionStatus({
        message: `Connected — ${models.length} ${models.length === 1 ? 'model' : 'models'} available.`,
        isError: false,
      });
    } catch (error) {
      setConnectionStatus({
        message:
          getOllamaNetworkErrorMessage(error) ??
          (error instanceof Error ? error.message : 'Unable to connect to Ollama.'),
        isError: true,
      });
    } finally {
      setIsTesting(false);
    }
  }

  async function copySnippet(label: string, command: string) {
    try {
      await navigator.clipboard.writeText(command);
      setCopiedSnippet(label);
      window.setTimeout(() => setCopiedSnippet(null), 1800);
    } catch {
      setConnectionStatus({
        message: 'Clipboard access is unavailable. Select and copy the command manually.',
        isError: true,
      });
    }
  }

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
              onChange={(e) => {
                setDraft(e.target.value);
                setConnectionStatus(null);
              }}
              placeholder={DEFAULT_OLLAMA_URL}
              spellCheck={false}
              className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3.5 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <button
            type="button"
            onClick={() => void testConnection()}
            disabled={isTesting}
            className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:cursor-wait disabled:opacity-60 transition-colors cursor-pointer"
          >
            {isTesting ? 'Testing connection…' : 'Test Connection'}
          </button>

          {connectionStatus && (
            <p
              role={connectionStatus.isError ? 'alert' : 'status'}
              className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
                connectionStatus.isError
                  ? 'bg-rose-500/10 text-rose-300'
                  : 'bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {connectionStatus.message}
            </p>
          )}

          <details className="group rounded-xl border border-zinc-700/80 bg-zinc-950/60">
            <summary className="cursor-pointer list-none px-3.5 py-3 text-xs font-semibold text-zinc-200">
              CORS Setup Guide (Required for Web / Vercel)
            </summary>
            <div className="space-y-3 border-t border-zinc-800 px-3.5 py-3">
              <p className="text-xs leading-relaxed text-zinc-400">
                Browsers restrict a hosted HTTPS page from calling your local
                Ollama server unless Ollama allows the page&apos;s origin. Set{' '}
                <code className="text-zinc-200">OLLAMA_ORIGINS=&quot;*&quot;</code>{' '}
                locally, then restart Ollama. Allowing all origins broadens
                which websites can send browser requests to this local server;
                only enable it when you understand that tradeoff.
              </p>
              {CORS_SNIPPETS.map(({ label, command, detail }) => (
                <div key={label} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-zinc-300">
                      {label}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copySnippet(label, command)}
                      className="rounded-md px-2 py-1 text-[10px] text-emerald-300 hover:bg-zinc-800"
                    >
                      {copiedSnippet === label ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <code className="block overflow-x-auto rounded-lg bg-black/40 px-2.5 py-2 text-[11px] text-zinc-200">
                    {command}
                  </code>
                  <p className="text-[10px] leading-relaxed text-zinc-500">
                    {detail}
                  </p>
                </div>
              ))}
              <p className="text-[11px] leading-relaxed text-amber-300/90">
                Brave Shields or Safari privacy settings may also block
                localhost requests from HTTPS pages.
              </p>
            </div>
          </details>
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
