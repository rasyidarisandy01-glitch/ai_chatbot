'use client';

import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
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
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { formatFileSize } from '@/lib/attachments';
import type { ChatMessage as ChatMessageType } from '@/types/chat';

interface ChatMessageProps {
  message: ChatMessageType;
  isStreaming?: boolean;
}

function CodeBlock({
  language,
  value,
}: {
  language: string;
  value: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts
    }
  }

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/90 px-3.5 py-1.5 text-xs text-zinc-400">
        <span className="font-mono lowercase">{language || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition-colors cursor-pointer"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <SyntaxHighlighter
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
      </SyntaxHighlighter>
    </div>
  );
}

export function ChatMessage({ message, isStreaming = false }: ChatMessageProps) {
  const isUser = message.role === 'user';

  if (isUser) {
    const attachments = message.attachments ?? [];
    return (
      <div className="flex justify-end px-4 py-2">
        <div className="flex max-w-[85%] sm:max-w-[75%] items-start gap-3">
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

            {message.text && (
              <div className="rounded-2xl rounded-tr-sm bg-zinc-800/95 px-4 py-3 text-sm leading-relaxed text-zinc-100 shadow-xs whitespace-pre-wrap break-words">
                {message.text}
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
      <div className="flex max-w-full sm:max-w-[88%] items-start gap-3 min-w-0 flex-1">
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
          {message.text ? (
            <div className="markdown-body space-y-3 break-words">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code({ className, children, ...props }) {
                    const match = /language-(\w+)/.exec(className || '');
                    const rawCode = String(children).replace(/\n$/, '');
                    const isBlock = Boolean(match) || rawCode.includes('\n');

                    if (isBlock) {
                      return (
                        <CodeBlock
                          language={match?.[1] || 'text'}
                          value={rawCode}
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
                }}
              >
                {message.text}
              </ReactMarkdown>
            </div>
          ) : isStreaming ? (
            <div className="flex items-center gap-1.5 py-2">
              <span className="h-2 w-2 rounded-full bg-blue-400 animate-bounce [animation-delay:-0.3s]" />
              <span className="h-2 w-2 rounded-full bg-blue-400 animate-bounce [animation-delay:-0.15s]" />
              <span className="h-2 w-2 rounded-full bg-blue-400 animate-bounce" />
            </div>
          ) : null}

          {isStreaming && message.text && (
            <span className="inline-block ml-1 h-4 w-1.5 align-middle bg-blue-400 animate-pulse rounded-xs" />
          )}
        </div>
      </div>
    </div>
  );
}
