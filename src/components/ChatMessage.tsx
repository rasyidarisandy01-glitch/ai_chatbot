'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import {
  Check,
  Copy,
  User,
  AlertCircle,
  FileText,
  FileCode,
  Image as ImageIcon,
  ChevronDown,
  Sparkles,
  Pencil,
  RotateCcw,
  ExternalLink,
  Download,
  Archive,
  Eye,
  EyeOff,
  Files,
  Zap,
  Play,
  Square,
  PanelRightOpen,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { formatFileSize } from '@/lib/attachments';
import {
  inferGeneratedDocumentFilenames,
  tryParseGeneratedJson,
} from '@/lib/generatedFiles';
import {
  isStudyDeckTag,
  looksLikeStudyDeckRaw,
  parseStudyDeck,
} from '@/lib/studyDeck';
import { StudyDeck, StudyDeckLoadingCard } from '@/components/StudyDeck';
import {
  isRunnableLanguage,
  runCodeInWorker,
  type CodeOutputLine,
  type CodeRunHandle,
} from '@/lib/codeRunner';
import { CodeRunnerOutput } from '@/components/CodeRunnerOutput';
import type { CanvasArtifact } from '@/components/CanvasPanel';
import type { ChatMessage as ChatMessageType } from '@/types/chat';

const REMARK_PLUGINS = [remarkGfm];

interface ChatMessageProps {
  message: ChatMessageType;
  index: number;
  userPrompt?: string;
  isStreaming?: boolean;
  reasoningEnabled?: boolean;
  isLatestAssistant?: boolean;
  onEditRerun: (index: number, text: string) => void;
  onRegenerate: (index: number) => void;
  onActionSelect: (action: string) => void;
  onStyleModifier: (prompt: string) => void;
  onOpenCanvas?: (artifact: CanvasArtifact) => void;
}

function isIndonesianResponse(text: string): boolean {
  return /\b(anda|adalah|agar|atau|bisa|dalam|dari|dengan|ini|itu|karena|ke|kita|langkah|membuat|menjadi|untuk|yang)\b/i.test(
    text
  );
}

function getStyleModifiers(text: string) {
  if (isIndonesianResponse(text)) {
    return [
      {
        label: 'TL;DR (Persingkat)',
        prompt: 'Ringkas jawaban terakhir menjadi poin-poin inti yang singkat dan padat.',
      },
      {
        label: 'Deeper (Perdalam)',
        prompt: 'Jelaskan lebih mendalam dan teknis dari jawaban terakhir beserta contoh konkretnya.',
      },
      {
        label: 'Table / Bullets (Format Tabel)',
        prompt: 'Ubah informasi pada jawaban terakhir menjadi tabel perbandingan atau daftar terstruktur yang rapi.',
      },
    ];
  }
  return [
    {
      label: 'TL;DR',
      prompt: 'Summarize your last answer into concise, focused key points.',
    },
    {
      label: 'Deeper',
      prompt: 'Explain the last answer in greater technical depth with concrete examples.',
    },
    {
      label: 'Table / Bullets',
      prompt: 'Turn the information in your last answer into a clear comparison table or structured list.',
    },
  ];
}

function splitThinkingContent(text: string, isStreaming: boolean) {
  const answer: string[] = [];
  const thinking: string[] = [];
  const openingTag = /<think>/gi;
  const closingTag = /<\/think>/gi;
  let cursor = 0;
  let hasUnclosedThinking = false;
  let openingMatch: RegExpExecArray | null;

  while ((openingMatch = openingTag.exec(text)) !== null) {
    answer.push(text.slice(cursor, openingMatch.index));
    closingTag.lastIndex = openingTag.lastIndex;
    const closingMatch = closingTag.exec(text);
    if (!closingMatch) {
      let openThinking = text.slice(openingTag.lastIndex);
      if (isStreaming) {
        const partialClose = openThinking.toLowerCase().lastIndexOf('</');
        if (
          partialClose >= 0 &&
          '</think>'.startsWith(openThinking.slice(partialClose).toLowerCase())
        ) {
          openThinking = openThinking.slice(0, partialClose);
        }
      }
      thinking.push(openThinking);
      hasUnclosedThinking = true;
      cursor = text.length;
      break;
    }

    thinking.push(text.slice(openingTag.lastIndex, closingMatch.index));
    cursor = closingTag.lastIndex;
    openingTag.lastIndex = cursor;
  }

  answer.push(text.slice(cursor));
  let answerText = answer.join('');
  if (isStreaming && !hasUnclosedThinking) {
    const lowerText = answerText.toLowerCase();
    const partialStart = lowerText.lastIndexOf('<');
    if (partialStart >= 0) {
      const partialTag = lowerText.slice(partialStart);
      if ('<think>'.startsWith(partialTag) && partialTag.length < 7) {
        answerText = answerText.slice(0, partialStart);
      }
    }
  }

  return {
    answer: answerText,
    thinking: thinking.join(''),
    hasUnclosedThinking,
  };
}

interface GeneratedFile {
  language: string;
  filename: string;
  content: string;
  named?: boolean;
}

function safeGeneratedFilename(filename: string): string | null {
  const normalized = filename.trim().replace(/\\/g, '/');
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return null;
  }
  const segments = normalized.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    return null;
  }
  return segments
    .map((segment) => segment.replace(/[<>:"|?*\u0000-\u001f]/g, '_'))
    .join('/');
}

function fallbackFilename(language: string): string {
  const languageName = language.toLowerCase();
  const filenames: Record<string, string> = {
    html: 'index.html',
    css: 'styles.css',
    javascript: 'script.js',
    js: 'script.js',
    typescript: 'script.ts',
    ts: 'script.ts',
    python: 'main.py',
    py: 'main.py',
    json: 'data.json',
    csv: 'data.csv',
    markdown: 'document.md',
    md: 'document.md',
    text: 'snippet.txt',
    txt: 'snippet.txt',
  };
  return filenames[languageName] ?? 'snippet.txt';
}

function extractGeneratedFiles(text: string, userPrompt: string): GeneratedFile[] {
  const candidates: GeneratedFile[] = [];
  const blocks = /```([^\s`]+)?[^\n]*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = blocks.exec(text)) !== null) {
    const [language = '', ...filenameParts] = (match[1] ?? '').split(':');
    const normalizedLanguage = language.toLowerCase();
    const specifiedFilename =
      filenameParts.join(':') || findPrecedingFilename(text, match.index);
    const content = match[2].replace(/\n$/, '');
    if (
      normalizedLanguage === 'json' &&
      (isStudyDeckTag(filenameParts.join(':')) || Boolean(parseStudyDeck(content)))
    ) {
      continue;
    }
    const safeFilename = specifiedFilename
      ? safeGeneratedFilename(specifiedFilename)
      : null;
    const isSvg = /^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(content);
    const svgRequested = /\bsvg\b/i.test(userPrompt);
    const pngRequested = /\bpng\b/i.test(userPrompt);
    const inferredFilenames =
      normalizedLanguage === 'json'
        ? inferGeneratedDocumentFilenames(
            safeFilename,
            content,
            userPrompt
          )
        : isSvg
          ? (() => {
              const base = safeFilename ?? 'image.svg';
              const isPng = base.toLowerCase().endsWith('.png');
              const svgName = isPng ? `${base.slice(0, -4)}.svg` : base.toLowerCase().endsWith('.svg') ? base : `${base}.svg`;
              const pngName = `${svgName.slice(0, -4)}.png`;
              if (svgRequested && pngRequested) return [svgName, pngName];
              if (isPng && !svgRequested) return [base];
              if (pngRequested && !svgRequested) return [pngName];
              return [svgName];
            })()
          : safeFilename
            ? [safeFilename]
            : [];
    const filenames =
      inferredFilenames.length > 0
        ? inferredFilenames
        : isSvg
          ? ['image.svg']
          : normalizedLanguage === 'html'
          ? [fallbackFilename(normalizedLanguage)]
          : [];
    for (const filename of filenames) {
      const safeFilename = safeGeneratedFilename(filename);
      if (!safeFilename) continue;
      candidates.push({
        language: normalizedLanguage,
        filename: safeFilename,
        content,
        named: Boolean(specifiedFilename || normalizedLanguage === 'json' || isSvg),
      });
    }
  }
  const hasHtml = candidates.some(
    (file) =>
      file.language === 'html' ||
      file.filename.toLowerCase().endsWith('.html')
  );
  const files = new Map<string, GeneratedFile>();
  for (const file of candidates) {
    const isHtml =
      file.language === 'html' || file.filename.toLowerCase().endsWith('.html');
    const isPreviewAsset = /^(?:css|js|javascript)$/.test(file.language);
    if (file.named || isHtml || (hasHtml && isPreviewAsset)) {
      files.set(file.filename, file);
    }
  }
  return [...files.values()];
}

function findPrecedingFilename(text: string, blockIndex: number): string | null {
  const precedingLines = text
    .slice(0, blockIndex)
    .split('\n')
    .slice(-2)
    .join('\n');
  const matches = [
    ...precedingLines.matchAll(
      /[A-Za-z0-9_./-]+\.(?:pptx|xlsx|pdf|docx|json)\b/gi
    ),
  ];
  return matches.at(-1)?.[0] ?? null;
}

async function buildGeneratedBlob(file: GeneratedFile): Promise<Blob> {
  if (/\.(?:xlsx|pptx|pdf|docx|svg|png)$/i.test(file.filename)) {
    const { generateDocumentBlob } = await import('@/lib/documentGenerator');
    return generateDocumentBlob(file.filename, file.content);
  }
  return new Blob([file.content], { type: 'text/plain;charset=utf-8' });
}

function ImageFilePreview({ file }: { file: GeneratedFile }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    void buildGeneratedBlob(file).then((blob) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
    }).catch(() => setSrc(null));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);
  if (!src) return <div className="mt-3 rounded-lg border border-zinc-300 p-4 text-xs text-zinc-500 dark:border-zinc-700">Image preview unavailable.</div>;
  return <div className="mt-3 flex max-h-80 items-center justify-center overflow-auto rounded-lg border border-zinc-300 bg-[linear-gradient(45deg,#e4e4e7_25%,transparent_25%),linear-gradient(-45deg,#e4e4e7_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e4e4e7_75%),linear-gradient(-45deg,transparent_75%,#e4e4e7_75%)] bg-[size:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0] p-4 dark:border-zinc-700 dark:bg-zinc-800"><img src={src} alt={`Preview of ${file.filename}`} className="max-h-72 max-w-full object-contain" /></div>;
}

async function downloadGeneratedFile(file: GeneratedFile) {
  const blob = await buildGeneratedBlob(file);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.filename.split('/').pop() || 'snippet.txt';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildPreviewDocument(htmlFile: GeneratedFile, files: GeneratedFile[]) {
  let html = htmlFile.content;
  const styles = files
    .filter((file) => file.filename.toLowerCase().endsWith('.css'))
    .map(
      (file) =>
        `<style>\n${file.content.replace(/<\/style/gi, '<\\/style')}\n</style>`
    )
    .join('\n');
  const scripts = files
    .filter((file) => /\.(?:js|mjs|cjs)$/i.test(file.filename))
    .map(
      (file) =>
        `<script>\n${file.content.replace(/<\/script/gi, '<\\/script')}\n</script>`
    )
    .join('\n');

  if (styles) {
    html = html.replace(/<\/head\s*>/i, `${styles}\n</head>`);
    if (!/<\/head\s*>/i.test(html)) html = `${styles}\n${html}`;
  }
  if (scripts) {
    html = html.replace(/<\/body\s*>/i, `${scripts}\n</body>`);
    if (!/<\/body\s*>/i.test(html)) html = `${html}\n${scripts}`;
  }
  return html;
}

function CodeBlock({
  language,
  filename,
  value,
  compact = false,
  onOpenCanvas,
}: {
  language: string;
  filename?: string;
  value: string;
  compact?: boolean;
  onOpenCanvas?: (artifact: CanvasArtifact) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [sourceVisible, setSourceVisible] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [outputLines, setOutputLines] = useState<CodeOutputLine[]>([]);
  const runHandleRef = useRef<CodeRunHandle | null>(null);
  const runnableLang = isRunnableLanguage(language);

  useEffect(() => {
    return () => {
      runHandleRef.current?.stop();
    };
  }, []);

  function handleRun() {
    if (!runnableLang) return;
    runHandleRef.current?.stop();
    setOutputLines([]);
    setIsRunning(true);
    runHandleRef.current = runCodeInWorker(runnableLang, value, {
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

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts
    }
  }

  async function handleDownload() {
    setDownloadError(null);
    try {
      await downloadGeneratedFile({
        language,
        filename:
          safeGeneratedFilename(filename || '') || fallbackFilename(language),
        content: value,
      });
    } catch (error) {
      setDownloadError(
        error instanceof Error ? error.message : 'Could not generate this file.'
      );
    }
  }

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-zinc-800 bg-[#09090b]">
      <div className="flex min-h-10 items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#18181b] px-3.5 py-1.5 text-xs text-[#a1a1aa]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-mono lowercase" title={filename || language || 'text'}>
            {filename || language || 'text'}
          </span>
          {compact && (
            <span className="shrink-0 rounded-full border border-zinc-700 bg-zinc-800/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-zinc-400">
              {(filename?.split('.').pop() || language || 'file').toUpperCase()}
            </span>
          )}
        </div>
        <div className="ml-2 flex shrink-0 items-center gap-1">
          {runnableLang && !compact && (
            isRunning ? (
              <button
                type="button"
                onClick={handleStop}
                className="flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-1 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/25 cursor-pointer"
                aria-label="Stop execution"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRun}
                className="flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-1 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/25 cursor-pointer"
                aria-label={`Run ${language}`}
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Run</span>
              </button>
            )
          )}
          {onOpenCanvas && (
            <button
              type="button"
              onClick={() =>
                onOpenCanvas({
                  id: `code-${filename || language}-${value.length}`,
                  title: filename || language || 'Code',
                  language,
                  filename,
                  content: value,
                  initialTab:
                    filename && /\.(?:html|svg|md)$/i.test(filename)
                      ? 'preview'
                      : 'code',
                })
              }
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#d4d4d8] transition-colors hover:bg-[#27272a] hover:text-[#fafafa] cursor-pointer"
              title="Open in Canvas"
              aria-label="Open in Canvas"
            >
              <PanelRightOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Canvas</span>
            </button>
          )}
          {compact && (
            <button
              type="button"
              onClick={() => setSourceVisible((visible) => !visible)}
              aria-expanded={sourceVisible}
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#a1a1aa] transition-colors hover:bg-[#27272a] hover:text-[#fafafa] cursor-pointer"
            >
              {sourceVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>{sourceVisible ? 'Hide Source' : 'View Source'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDownload()}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#d4d4d8] transition-colors hover:bg-[#27272a] hover:text-[#fafafa] cursor-pointer"
            aria-label={`Download ${filename || fallbackFilename(language)}`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </button>
          {!compact && <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#d4d4d8] hover:bg-[#27272a] hover:text-[#fafafa] transition-colors cursor-pointer"
            aria-label="Copy code"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#34d399]" />
                <span className="text-[#34d399]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>}
        </div>
      </div>
      {downloadError && (
        <p
          role="alert"
          className="border-b border-red-500/20 bg-red-950/40 px-3.5 py-2 text-xs text-red-300"
        >
          Could not generate {filename || fallbackFilename(language)}: {downloadError}
        </p>
      )}
      {(!compact || sourceVisible) && <SyntaxHighlighter
        language={language || 'text'}
        style={oneDark}
        PreTag="div"
        customStyle={{
          margin: 0,
          padding: '0.875rem 1rem',
          background: 'transparent',
          fontSize: '0.84rem',
          lineHeight: '1.55',
        }}
        codeTagProps={{
          style: { fontFamily: 'var(--font-geist-mono), monospace' },
        }}
      >
        {value}
      </SyntaxHighlighter>}
      <CodeRunnerOutput
        lines={outputLines}
        status={runStatus}
        isRunning={isRunning}
        onClear={() => setOutputLines([])}
      />
    </div>
  );
}

export function ChatMessage({
  message,
  index,
  userPrompt = '',
  isStreaming = false,
  reasoningEnabled = false,
  isLatestAssistant = false,
  onEditRerun,
  onRegenerate,
  onActionSelect,
  onStyleModifier,
  onOpenCanvas,
}: ChatMessageProps) {
  const [thinkingExpandedOverride, setThinkingExpandedOverride] = useState<
    boolean | null
  >(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.text);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [modifierOpen, setModifierOpen] = useState(false);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);
  const isUser = message.role === 'user';
  const parsedContent = splitThinkingContent(message.text, isStreaming);
  const answerText = parsedContent.answer;
  const styleModifiers = getStyleModifiers(answerText);
  const generatedFiles =
    !isUser && !isStreaming
      ? extractGeneratedFiles(answerText, userPrompt)
      : [];
  const markdownContextRef = useRef({
    generatedFiles,
    userPrompt,
    messageId: message.id,
    isLatestAssistant,
    onActionSelect,
    onOpenCanvas,
    isStreaming,
  });
  markdownContextRef.current = {
    generatedFiles,
    userPrompt,
    messageId: message.id,
    isLatestAssistant,
    onActionSelect,
    onOpenCanvas,
    isStreaming,
  };

  const markdownComponents = useMemo<Components>(
    () => ({
      code({ className, children, ...props }) {
        const ctx = markdownContextRef.current;
        const match = /language-([^\s]+)/.exec(className || '');
        const [language = 'text', ...filenameParts] = (
          match?.[1] ?? ''
        ).split(':');
        const tagSuffix = filenameParts.join(':');
        const explicitFilename = safeGeneratedFilename(tagSuffix);
        const rawCode = String(children).replace(/\n$/, '');
        const isBlock = Boolean(match) || rawCode.includes('\n');
        const normalizedLang = language.toLowerCase();
        const isStudyDeckBlock =
          isBlock &&
          normalizedLang === 'json' &&
          (isStudyDeckTag(tagSuffix) ||
            (!tagSuffix && looksLikeStudyDeckRaw(rawCode)));

        if (isStudyDeckBlock) {
          const deckData = parseStudyDeck(rawCode, tagSuffix);
          if (deckData) {
            return (
              <StudyDeck
                key={`study-deck-${ctx.messageId}`}
                deckKey={ctx.messageId}
                data={deckData}
                isLatestAssistant={ctx.isLatestAssistant}
                onSendPrompt={ctx.onActionSelect}
              />
            );
          }
          if (ctx.isStreaming) {
            return <StudyDeckLoadingCard key="study-deck-loading" />;
          }
        }

        const inferredFile = ctx.generatedFiles.find(
          (file) => file.content === rawCode
        );
        const filename = explicitFilename ?? inferredFile?.filename;
        const parsedJson = tryParseGeneratedJson(rawCode);
        const schema = inferGeneratedDocumentFilenames(
          filename ?? null,
          rawCode,
          ctx.userPrompt
        );
        const inferredSchemaFilename =
          schema[0] ??
          inferGeneratedDocumentFilenames(null, rawCode, ctx.userPrompt)[0];
        const isOfficeSchema = Boolean(
          Array.isArray(parsedJson?.slides) ||
          Array.isArray(parsedJson?.sheets) ||
          Array.isArray(parsedJson?.sections)
        );
        const rawSvg = /^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(rawCode);
        const compactFilename = filename
          ?? inferredSchemaFilename
          ?? (rawSvg ? 'image.svg' : undefined);
        const compact = Boolean(
          compactFilename && /\.(?:svg|png|xlsx|pptx|pdf|docx)$/i.test(compactFilename)
        ) || rawSvg || isOfficeSchema;

        if (isBlock) {
          return (
            <CodeBlock
              language={language}
              filename={compactFilename ?? undefined}
              value={rawCode}
              compact={compact}
              onOpenCanvas={ctx.onOpenCanvas}
            />
          );
        }

        return (
          <code
            className="rounded-md bg-zinc-800/90 px-1.5 py-0.5 font-mono text-[0.85em] text-zinc-200"
            {...props}
          >
            {children}
          </code>
        );
      },
      pre({ children }) {
        return <>{children}</>;
      },
      p({ children }) {
        return <p className="leading-relaxed">{children}</p>;
      },
      ul({ children }) {
        return (
          <ul className="list-disc pl-6 space-y-1.5">{children}</ul>
        );
      },
      ol({ children }) {
        return (
          <ol className="list-decimal pl-6 space-y-1.5">
            {children}
          </ol>
        );
      },
      li({ children }) {
        return <li className="leading-relaxed">{children}</li>;
      },
      h1({ children }) {
        return (
          <h1 className="text-xl font-bold text-zinc-100 mt-4 mb-2">
            {children}
          </h1>
        );
      },
      h2({ children }) {
        return (
          <h2 className="text-lg font-semibold text-zinc-100 mt-3.5 mb-1.5">
            {children}
          </h2>
        );
      },
      h3({ children }) {
        return (
          <h3 className="text-base font-semibold text-zinc-100 mt-3 mb-1">
            {children}
          </h3>
        );
      },
      blockquote({ children }) {
        return (
          <blockquote className="border-l-2 border-blue-500/60 bg-zinc-900/60 pl-4 py-1.5 pr-3 italic text-zinc-300 rounded-r-lg">
            {children}
          </blockquote>
        );
      },
      table({ children }) {
        return (
          <div className="my-3 overflow-x-auto rounded-xl border border-zinc-800">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              {children}
            </table>
          </div>
        );
      },
      thead({ children }) {
        return (
          <thead className="bg-zinc-900 text-zinc-200 border-b border-zinc-800">
            {children}
          </thead>
        );
      },
      th({ children }) {
        return (
          <th className="px-3.5 py-2.5 font-semibold">{children}</th>
        );
      },
      td({ children }) {
        return (
          <td className="border-t border-zinc-800/70 px-3.5 py-2 text-zinc-300">
            {children}
          </td>
        );
      },
      a({ href, children }) {
        return (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-400 underline underline-offset-2 hover:text-blue-300"
          >
            {children}
          </a>
        );
      },
      hr() {
        return <hr className="border-zinc-800 my-4" />;
      },
    }),
    []
  );
  const htmlFile = generatedFiles.find(
    (file) =>
      file.language === 'html' ||
      file.filename.toLowerCase().endsWith('.html')
  );
  const imageFile = generatedFiles.find((file) => /\.(?:svg|png)$/i.test(file.filename));
  const thinkingText = parsedContent.thinking;
  const showThinkingPanel =
    Boolean(thinkingText.trim()) || (reasoningEnabled && isStreaming);
  const thinkingIsActive =
    isStreaming &&
    !answerText.trim() &&
    (reasoningEnabled || Boolean(thinkingText.trim()));
  const thinkingExpanded =
    thinkingExpandedOverride ??
    (isStreaming && !answerText.trim() && showThinkingPanel);

  useEffect(() => {
    if (!isEditing || !editTextareaRef.current) return;
    const textarea = editTextareaRef.current;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 400)}px`;
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }, [isEditing]);

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(isUser ? message.text : answerText);
      setCopied(true);
      setCopyError(false);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError(true);
      window.setTimeout(() => setCopyError(false), 2500);
    }
  }

  async function downloadZip() {
    setExportError(null);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (const file of generatedFiles) {
        zip.file(file.filename, await buildGeneratedBlob(file));
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'nyx-project.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error('Unable to create generated-files ZIP:', error);
      setExportError(
        error instanceof Error
          ? error.message
          : 'Could not create ZIP. Please try again.'
      );
    }
  }

  async function downloadFileFromCard(file: GeneratedFile) {
    setExportError(null);
    try {
      await downloadGeneratedFile(file);
    } catch (error) {
      setExportError(
        error instanceof Error
          ? `Could not generate ${file.filename}: ${error.message}`
          : `Could not generate ${file.filename}.`
      );
    }
  }

  if (isUser) {
    const attachments = message.attachments ?? [];
    return (
      <div className="flex justify-end px-4 py-2">
        <div className="group flex max-w-[92%] sm:max-w-[80%] items-start gap-3">
          <div className="flex flex-col items-end gap-2">
            {attachments.length > 0 && (
              <div className="flex flex-wrap justify-end gap-2">
                {attachments.map((att) =>
                  att.kind === 'image' && (att.previewUrl || att.data) ? (
                    <div
                      key={att.id}
                      className="overflow-hidden rounded-xl border border-zinc-700/80 bg-zinc-900 shadow-xs"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={att.previewUrl || att.data}
                        alt={att.name}
                        className="max-h-48 max-w-[240px] object-cover"
                      />
                    </div>
                  ) : (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-900/90 px-3 py-2 text-xs text-zinc-200"
                    >
                      {att.kind === 'image' ? (
                        <ImageIcon className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : att.kind === 'pdf' ? (
                        <FileText className="h-4 w-4 text-red-400 shrink-0" />
                      ) : (
                        <FileCode className="h-4 w-4 text-blue-400 shrink-0" />
                      )}
                      <span className="truncate max-w-[160px] font-medium">
                        {att.name}
                      </span>
                      <span className="text-[11px] text-zinc-500 shrink-0">
                        {formatFileSize(att.size)}
                      </span>
                    </div>
                  )
                )}
              </div>
            )}

            {isEditing ? (
              <div className="w-full min-w-[min(70vw,20rem)] max-w-2xl space-y-2">
                <textarea
                  ref={editTextareaRef}
                  rows={1}
                  value={editDraft}
                  onChange={(event) => {
                    setEditDraft(event.target.value);
                    const textarea = event.currentTarget;
                    textarea.style.height = 'auto';
                    textarea.style.height = `${Math.min(
                      textarea.scrollHeight,
                      400
                    )}px`;
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      if (editDraft.trim() || attachments.length > 0) {
                        setIsEditing(false);
                        onEditRerun(index, editDraft);
                      }
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      event.stopPropagation();
                      setEditDraft(message.text);
                      setIsEditing(false);
                    }
                  }}
                  data-message-edit="true"
                  aria-label="Edit your message"
                  className="max-h-[400px] min-h-24 w-full resize-none rounded-2xl border border-blue-500/50 bg-white px-4 py-3 text-sm leading-relaxed text-zinc-900 shadow-sm outline-none ring-1 ring-blue-500/20 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditDraft(message.text);
                      setIsEditing(false);
                    }}
                    className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!editDraft.trim() && attachments.length === 0}
                    onClick={() => {
                      setIsEditing(false);
                      onEditRerun(index, editDraft);
                    }}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Save &amp; Rerun
                  </button>
                </div>
              </div>
            ) : message.text ? (
              <div className="rounded-2xl rounded-tr-sm bg-zinc-800/95 px-4 py-3 text-sm leading-relaxed text-zinc-100 shadow-xs whitespace-pre-wrap break-words">
                {message.text}
              </div>
            ) : null}
            {!isEditing && (
              <div className="flex items-center gap-1 self-end opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                <button
                  type="button"
                  onClick={() => void copyMessage()}
                  disabled={isStreaming}
                  aria-label="Copy message"
                  title={copyError ? 'Clipboard unavailable' : copied ? 'Copied' : 'Copy message'}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copyError ? 'Unavailable' : copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditDraft(message.text);
                    setIsEditing(true);
                  }}
                  disabled={isStreaming}
                  aria-label="Edit message"
                  title="Edit and rerun"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
              </div>
            )}
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-700 text-zinc-200 mt-0.5">
            <User className="h-4 w-4" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start px-4 py-2">
      <div className="group flex max-w-full sm:max-w-[88%] items-start gap-3 min-w-0 flex-1">
        {message.isError ? (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full mt-0.5 bg-red-500/20 text-red-400 border border-red-500/30">
            <AlertCircle className="h-4 w-4" />
          </div>
        ) : (
          <BrandLogo size="sm" className="h-8 w-8 rounded-full mt-0.5 shrink-0" />
        )}

        <div
          className={`min-w-0 flex-1 text-sm leading-relaxed ${
            message.isError
              ? 'rounded-2xl border border-red-500/30 bg-red-950/30 px-4 py-3 text-red-200'
              : 'text-zinc-200 pt-1'
          }`}
        >
          {showThinkingPanel && (
            <section className="mb-3 overflow-hidden rounded-xl border border-amber-500/20 bg-amber-500/[0.04]">
              <button
                type="button"
                onClick={() =>
                  setThinkingExpandedOverride(!thinkingExpanded)
                }
                aria-expanded={thinkingExpanded}
                className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/[0.06]"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>Thinking Process</span>
                {thinkingIsActive && (
                  <span className="ml-auto flex items-center gap-1.5 text-[10px] font-normal text-amber-400/80">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                    Thinking...
                  </span>
                )}
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                    thinkingExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {thinkingExpanded && (
                <div className="max-h-72 overflow-y-auto border-t border-amber-500/15 px-3.5 py-3 text-xs leading-relaxed text-zinc-400">
                  {thinkingText.trim() ? (
                    <div className="whitespace-pre-wrap break-words leading-relaxed">
                      {thinkingText}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                      Waiting for the model to finish reasoning...
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {answerText.trim() ? (
            <div className="markdown-body space-y-3 break-words">
              <ReactMarkdown
                remarkPlugins={REMARK_PLUGINS}
                components={markdownComponents}
              >
                {answerText}
              </ReactMarkdown>
            </div>
          ) : isStreaming && !showThinkingPanel ? (
            <div className="flex items-center gap-1.5 py-2">
              <span className="h-2 w-2 rounded-full bg-blue-400 animate-bounce [animation-delay:-0.3s]" />
              <span className="h-2 w-2 rounded-full bg-blue-400 animate-bounce [animation-delay:-0.15s]" />
              <span className="h-2 w-2 rounded-full bg-blue-400 animate-bounce" />
            </div>
          ) : null}

          {isStreaming && answerText.trim() && (
            <span className="inline-block ml-1 h-4 w-1.5 align-middle bg-blue-400 animate-pulse rounded-xs" />
          )}
          {!isStreaming &&
            !message.isError &&
            isLatestAssistant &&
            message.actions &&
            message.actions.length > 0 && (
              <div
                aria-label="Suggested actions"
                className="mt-3 flex flex-wrap gap-2"
              >
                {message.actions.slice(0, 3).map((action, actionIndex) => (
                  <button
                    key={`${actionIndex}-${action}`}
                    type="button"
                    onClick={() => onActionSelect(action)}
                    className="inline-flex max-w-full items-center gap-2 rounded-full border border-blue-200 bg-white px-2.5 py-1.5 text-left text-xs font-medium text-zinc-700 shadow-xs transition-colors hover:border-blue-400 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-blue-500/25 dark:bg-zinc-900/80 dark:text-zinc-300 dark:hover:border-blue-400/60 dark:hover:bg-blue-500/10 dark:hover:text-blue-200"
                  >
                    <kbd className="flex h-4 min-w-4 items-center justify-center rounded border border-zinc-200 bg-zinc-100 px-1 font-mono text-[9px] text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                      {actionIndex + 1}
                    </kbd>
                    <span className="truncate">{action}</span>
                  </button>
                ))}
              </div>
            )}
          {!isStreaming && !message.isError && message.text && (
            <>
              {(message.modelId || message.isCached) && (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {message.modelId && (
                    <span
                      title={`Model used: ${message.modelId}`}
                      className="inline-flex max-w-[220px] items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2 py-1 text-[10px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400"
                    >
                      {message.modelComplexity === 'heavy' ? (
                        <Sparkles className="h-3 w-3 shrink-0 text-violet-500" />
                      ) : (
                        <Zap className="h-3 w-3 shrink-0 text-amber-500" />
                      )}
                      <span className="truncate font-mono">{message.modelId}</span>
                    </span>
                  )}
                  {message.isCached && (
                    <span
                      title={`Semantic cache hit (${Math.round((message.similarityScore ?? 0) * 100)}% similarity)`}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300/70 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-700 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300"
                    >
                      <Zap className="h-3 w-3" />
                      Cached
                    </span>
                  )}
                </div>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                {isLatestAssistant && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setModifierOpen((open) => !open)}
                      aria-expanded={modifierOpen}
                      aria-haspopup="menu"
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Refine</span>
                      <ChevronDown className="h-3 w-3" />
                    </button>
                    {modifierOpen && (
                      <div
                        role="menu"
                        aria-label="Refine response"
                        className="absolute bottom-full left-0 z-30 mb-1 w-56 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
                      >
                        {styleModifiers.map((modifier) => (
                          <button
                            key={modifier.label}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setModifierOpen(false);
                              onStyleModifier(modifier.prompt);
                            }}
                            className="w-full rounded-lg px-2.5 py-2 text-left text-xs text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            {modifier.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void copyMessage()}
                  aria-label="Copy response"
                  title={copyError ? 'Clipboard unavailable' : copied ? 'Copied' : 'Copy response'}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copyError ? 'Unavailable' : copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRegenerate(index)}
                  aria-label="Regenerate response"
                  title="Regenerate response"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{message.isCached ? 'Regenerate Fresh' : 'Regenerate'}</span>
                </button>
              </div>
            </>
          )}
          {message.sources && message.sources.length > 0 && (
            <section aria-label="Sources" className="mt-3 space-y-1.5">
              <h3 className="text-[11px] font-medium text-zinc-500">Sources</h3>
              <div className="flex flex-wrap gap-1.5">
                {message.sources.map((source) => (
                  <a
                    key={source.uri}
                    href={source.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={source.title}
                    aria-label={`Open source: ${source.title}`}
                    className="inline-flex max-w-[240px] items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] text-zinc-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-400 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/10 dark:hover:text-blue-300"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    <span className="truncate">{source.title}</span>
                  </a>
                ))}
              </div>
            </section>
          )}
          {generatedFiles.length > 0 && (
            <section
              aria-label="Generated files"
              className="mt-3 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <Files className="h-3.5 w-3.5 text-blue-500" />
                  Generated Files
                </div>
                <div className="flex items-center gap-1.5">
                  {generatedFiles.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => void downloadZip()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10 dark:hover:text-blue-300"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Download ZIP
                    </button>
                  )}
                  {(htmlFile || imageFile) && (
                    <button
                      type="button"
                      onClick={() => setPreviewOpen((open) => !open)}
                      aria-expanded={previewOpen}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10 dark:hover:text-blue-300"
                    >
                      {previewOpen ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                      {previewOpen ? 'Hide Preview' : 'Preview'}
                    </button>
                  )}
                  {onOpenCanvas &&
                    (() => {
                      const canvasAsset = generatedFiles.find((file) =>
                        /\.(?:html|svg|json|md|css|js|ts|py)$/i.test(file.filename)
                      );
                      if (!canvasAsset) return null;
                      return (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCanvas({
                              id: `asset-${message.id}-${canvasAsset.filename}`,
                              title: canvasAsset.filename,
                              language: canvasAsset.language,
                              filename: canvasAsset.filename,
                              content:
                                htmlFile && canvasAsset.filename === htmlFile.filename
                                  ? buildPreviewDocument(htmlFile, generatedFiles)
                                  : canvasAsset.content,
                              initialTab: /\.(?:html|svg|md)$/i.test(
                                canvasAsset.filename
                              )
                                ? 'preview'
                                : 'code',
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10 dark:hover:text-blue-300"
                        >
                          <PanelRightOpen className="h-3.5 w-3.5" />
                          Open in Canvas
                        </button>
                      );
                    })()}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {generatedFiles.map((file) => (
                  <button
                    key={file.filename}
                    type="button"
                    onClick={() => void downloadFileFromCard(file)}
                    title={`Download ${file.filename}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11px] text-zinc-600 transition-colors hover:border-blue-300 hover:text-blue-700 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-400 dark:hover:border-blue-500/50 dark:hover:text-blue-300"
                  >
                    <Download className="h-3 w-3 shrink-0" />
                    <span className="truncate">{file.filename}</span>
                  </button>
                ))}
              </div>
              {exportError && (
                <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
                  {exportError}
                </p>
              )}
              {previewOpen && htmlFile && (
                <iframe
                  title={`Preview of ${htmlFile.filename}`}
                  sandbox="allow-scripts"
                  srcDoc={buildPreviewDocument(htmlFile, generatedFiles)}
                  className="mt-3 h-80 w-full rounded-lg border border-zinc-300 bg-white dark:border-zinc-700"
                />
              )}
              {previewOpen && imageFile && <ImageFilePreview file={imageFile} />}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
