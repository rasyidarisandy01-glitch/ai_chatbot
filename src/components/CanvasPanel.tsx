'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Play,
  Square,
  X,
} from 'lucide-react';
import {
  isRunnableLanguage,
  runCodeInWorker,
  type CodeOutputLine,
  type CodeRunHandle,
} from '@/lib/codeRunner';
import { CodeRunnerOutput } from '@/components/CodeRunnerOutput';

export interface CanvasArtifact {
  id: string;
  title: string;
  language: string;
  filename?: string;
  content: string;
  initialTab?: 'code' | 'preview';
}

interface CanvasPanelProps {
  artifact: CanvasArtifact | null;
  onClose: () => void;
  onChangeContent: (content: string) => void;
}

const CANVAS_REMARK_PLUGINS = [remarkGfm];

function getArtifactKind(artifact: CanvasArtifact): 'html' | 'svg' | 'markdown' | 'json' | 'text' {
  const lowerName = (artifact.filename ?? '').toLowerCase();
  const lowerLang = artifact.language.toLowerCase();
  if (lowerName.endsWith('.html') || lowerName.endsWith('.htm') || lowerLang === 'html') {
    return 'html';
  }
  if (
    lowerName.endsWith('.svg') ||
    lowerLang === 'svg' ||
    /^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(artifact.content)
  ) {
    return 'svg';
  }
  if (lowerName.endsWith('.md') || lowerLang === 'md' || lowerLang === 'markdown') {
    return 'markdown';
  }
  if (lowerName.endsWith('.json') || lowerLang === 'json') {
    return 'json';
  }
  return 'text';
}

export function CanvasPanel({
  artifact,
  onClose,
  onChangeContent,
}: CanvasPanelProps) {
  const [activeTab, setActiveTab] = useState<'code' | 'preview'>('preview');
  const [widthPercent, setWidthPercent] = useState(45);
  const [copied, setCopied] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [outputLines, setOutputLines] = useState<CodeOutputLine[]>([]);
  const runHandleRef = useRef<CodeRunHandle | null>(null);
  const draggingRef = useRef(false);

  const runnableLang = artifact ? isRunnableLanguage(artifact.language) : null;
  const artifactKind = artifact ? getArtifactKind(artifact) : 'text';

  // Reset tab & output when switching to a different artifact
  useEffect(() => {
    if (!artifact) return;
    runHandleRef.current?.stop();
    runHandleRef.current = null;
    setIsRunning(false);
    setRunStatus(null);
    setOutputLines([]);
    if (artifact.initialTab) {
      setActiveTab(artifact.initialTab);
    } else if (
      artifactKind === 'html' ||
      artifactKind === 'svg' ||
      artifactKind === 'markdown'
    ) {
      setActiveTab('preview');
    } else {
      setActiveTab('code');
    }
  }, [artifact?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup active worker on unmount
  useEffect(() => {
    return () => {
      runHandleRef.current?.stop();
    };
  }, []);

  // Desktop resize drag handlers
  useEffect(() => {
    function handleMouseMove(e: MouseEvent) {
      if (!draggingRef.current) return;
      const vw = window.innerWidth;
      if (vw <= 0) return;
      const nextPercent = ((vw - e.clientX) / vw) * 100;
      setWidthPercent(Math.min(65, Math.max(30, nextPercent)));
    }
    function handleMouseUp() {
      if (draggingRef.current) {
        draggingRef.current = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    }
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const svgSrcDoc = useMemo(() => {
    if (!artifact || artifactKind !== 'svg') return '';
    return `<!doctype html><html><head><style>html,body{margin:0;padding:16px;display:flex;align-items:center;justify-content:center;min-height:100vh;box-sizing:border-box;background:transparent;}svg{max-width:100%;max-height:90vh;height:auto;}</style></head><body>${artifact.content}</body></html>`;
  }, [artifact, artifactKind]);

  const jsonPreview = useMemo(() => {
    if (!artifact || artifactKind !== 'json') return { formatted: '', error: null as string | null };
    try {
      const parsed = JSON.parse(artifact.content);
      return { formatted: JSON.stringify(parsed, null, 2), error: null };
    } catch (err) {
      return {
        formatted: artifact.content,
        error: err instanceof Error ? err.message : 'Invalid JSON',
      };
    }
  }, [artifact, artifactKind]);

  if (!artifact) return null;

  async function handleCopy() {
    if (!artifact) return;
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  }

  function handleDownload() {
    if (!artifact) return;
    const filename =
      artifact.filename ||
      `canvas.${artifact.language === 'javascript' ? 'js' : artifact.language || 'txt'}`;
    const blob = new Blob([artifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleRun() {
    if (!artifact || !runnableLang) return;
    runHandleRef.current?.stop();
    setOutputLines([]);
    setIsRunning(true);
    setActiveTab('preview');
    runHandleRef.current = runCodeInWorker(runnableLang, artifact.content, {
      onLine: (line) => setOutputLines((prev) => [...prev, line]),
      onStatus: (status) => setRunStatus(status),
      onFinish: () => {
        setIsRunning(false);
        runHandleRef.current = null;
      },
    });
  }

  function handleStop() {
    runHandleRef.current?.stop();
    runHandleRef.current = null;
    setIsRunning(false);
    setRunStatus(null);
  }

  return (
    <aside
      aria-label="Canvas Artifact Panel"
      style={{ ['--canvas-width' as string]: `${widthPercent}%` }}
      className="fixed inset-0 z-50 flex flex-col border-l border-zinc-200 bg-white text-zinc-900 shadow-2xl md:static md:z-auto md:h-full md:w-[var(--canvas-width)] md:shrink-0 md:shadow-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
    >
      {/* Desktop Left Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize Canvas panel"
        onMouseDown={() => {
          draggingRef.current = true;
          document.body.style.cursor = 'col-resize';
          document.body.style.userSelect = 'none';
        }}
        className="hidden md:block absolute left-0 top-0 bottom-0 w-1.5 -translate-x-1/2 cursor-col-resize hover:bg-blue-500/40 active:bg-blue-500/60 transition-colors z-10"
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/90">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold">
            {artifact.filename || artifact.title}
          </span>
          <span className="shrink-0 rounded-full border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            {artifact.language || 'text'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {runnableLang && (
            isRunning ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-500/25 dark:text-rose-300 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRun}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300 cursor-pointer"
              >
                <Play className="h-3 w-3 fill-current" />
                Run
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
            title="Copy content"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
            title="Download file"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
            aria-label="Close Canvas"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-zinc-200 bg-zinc-50/60 px-4 py-1.5 dark:border-zinc-800 dark:bg-zinc-900/50">
        <button
          type="button"
          onClick={() => setActiveTab('code')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            activeTab === 'code'
              ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
              : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          Code
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('preview')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            activeTab === 'preview'
              ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
              : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          Preview / Output
        </button>
      </div>

      {/* Content */}
      <div className="relative flex-1 overflow-hidden">
        {activeTab === 'code' ? (
          <textarea
            value={artifact.content}
            onChange={(e) => onChangeContent(e.target.value)}
            spellCheck={false}
            aria-label="Canvas code editor"
            className="h-full w-full resize-none bg-zinc-50 p-4 font-mono text-xs sm:text-[13px] leading-relaxed text-zinc-900 focus:outline-none dark:bg-[#09090b] dark:text-zinc-100"
          />
        ) : (
          <div className="h-full w-full overflow-auto">
            {runnableLang ? (
              <div className="flex h-full flex-col bg-zinc-950 text-zinc-100">
                {outputLines.length === 0 && !isRunning ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-xs text-zinc-400">
                    <p>
                      Klik <strong className="text-emerald-400">▶ Run</strong> di atas untuk menjalankan kode{' '}
                      <span className="font-mono">{artifact.language}</span> di Web Worker yang aman.
                    </p>
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto">
                    <CodeRunnerOutput
                      lines={outputLines}
                      status={runStatus}
                      isRunning={isRunning}
                      onClear={() => setOutputLines([])}
                    />
                  </div>
                )}
              </div>
            ) : artifactKind === 'html' ? (
              <iframe
                title={`Preview ${artifact.title}`}
                sandbox="allow-scripts"
                srcDoc={artifact.content}
                className="h-full w-full border-0 bg-white"
              />
            ) : artifactKind === 'svg' ? (
              <iframe
                title={`SVG Preview ${artifact.title}`}
                sandbox="allow-scripts"
                srcDoc={svgSrcDoc}
                className="h-full w-full border-0 bg-white dark:bg-zinc-900"
              />
            ) : artifactKind === 'markdown' ? (
              <div className="prose prose-sm max-w-none p-5 text-zinc-800 dark:prose-invert dark:text-zinc-200">
                <ReactMarkdown remarkPlugins={CANVAS_REMARK_PLUGINS}>
                  {artifact.content}
                </ReactMarkdown>
              </div>
            ) : artifactKind === 'json' ? (
              <div className="p-4 space-y-2">
                {jsonPreview.error && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    JSON Parse Error: {jsonPreview.error}
                  </div>
                )}
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                  {jsonPreview.formatted}
                </pre>
              </div>
            ) : (
              <pre className="whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                {artifact.content}
              </pre>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
