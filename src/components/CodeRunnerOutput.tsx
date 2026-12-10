'use client';

import { Loader2, Terminal, Trash2 } from 'lucide-react';
import type { CodeOutputLine } from '@/lib/codeRunner';

interface CodeRunnerOutputProps {
  lines: CodeOutputLine[];
  status: string | null;
  isRunning: boolean;
  onClear: () => void;
}

export function CodeRunnerOutput({
  lines,
  status,
  isRunning,
  onClear,
}: CodeRunnerOutputProps) {
  if (!isRunning && !status && lines.length === 0) return null;

  return (
    <div className="border-t border-zinc-800 bg-zinc-950 text-zinc-100">
      <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/70 px-3.5 py-1.5 text-[11px] text-zinc-400">
        <div className="flex items-center gap-2">
          <Terminal className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-medium text-zinc-300">Console Output</span>
          {status && (
            <span className="inline-flex items-center gap-1.5 text-blue-400">
              <Loader2 className="h-3 w-3 animate-spin" />
              {status}
            </span>
          )}
        </div>
        {!isRunning && lines.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>
      <div className="max-h-56 overflow-y-auto px-3.5 py-2.5 font-mono text-xs leading-relaxed">
        {lines.length === 0 && isRunning ? (
          <div className="text-zinc-500 italic">Waiting for output...</div>
        ) : (
          lines.map((line) => (
            <pre
              key={line.id}
              className={`whitespace-pre-wrap break-words ${
                line.kind === 'error' || line.kind === 'stderr'
                  ? 'text-rose-400'
                  : line.kind === 'result'
                    ? 'text-emerald-300'
                    : line.kind === 'info'
                      ? 'text-amber-300 italic'
                      : 'text-zinc-200'
              }`}
            >
              {line.kind === 'result' ? `=> ${line.text}` : line.text}
            </pre>
          ))
        )}
      </div>
    </div>
  );
}
