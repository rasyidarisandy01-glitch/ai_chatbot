'use client';

import {
  useRef,
  useEffect,
  useState,
  type KeyboardEvent,
  type ClipboardEvent,
  type DragEvent,
  type RefObject,
} from 'react';
import {
  ArrowUp,
  Loader2,
  Paperclip,
  X,
  FileText,
  FileCode,
  AlertCircle,
  Phone,
  Sparkles,
} from 'lucide-react';
import {
  ACCEPTED_FILE_EXTENSIONS,
  MAX_ATTACHMENTS,
  formatFileSize,
} from '@/lib/attachments';
import {
  getAllPromptTemplates,
  PROMPTS_UPDATED_EVENT,
  type PromptTemplate,
} from '@/lib/promptLibrary';
import type { ChatAttachment } from '@/types/chat';

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isStreaming: boolean;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  lastUserMessage?: string;
  attachments: ChatAttachment[];
  onAddAttachments: (files: FileList | File[]) => void;
  onRemoveAttachment: (id: string) => void;
  attachmentError?: string | null;
  onClearAttachmentError?: () => void;
  onStartVoiceCall: () => void;
}

export function ChatInput({
  value,
  onChange,
  onSubmit,
  isStreaming,
  inputRef,
  lastUserMessage,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  attachmentError,
  onClearAttachmentError,
  onStartVoiceCall,
}: ChatInputProps) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = inputRef ?? internalRef;
  const [isDragging, setIsDragging] = useState(false);
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  const [cursorPos, setCursorPos] = useState(0);
  const [selectedPromptIndex, setSelectedPromptIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);

  useEffect(() => {
    setPromptTemplates(getAllPromptTemplates());
    function handlePromptsUpdated() {
      setPromptTemplates(getAllPromptTemplates());
    }
    window.addEventListener(PROMPTS_UPDATED_EVENT, handlePromptsUpdated);
    return () =>
      window.removeEventListener(PROMPTS_UPDATED_EVENT, handlePromptsUpdated);
  }, []);

  const beforeCursor = value.slice(0, cursorPos);
  const slashMatch = !isStreaming
    ? /(?:^|\s)(\/[a-z0-9/_-]*)$/i.exec(beforeCursor)
    : null;
  const slashQuery = slashMatch ? slashMatch[1].toLowerCase() : null;
  const slashStartIndex = slashMatch
    ? beforeCursor.length - slashMatch[1].length
    : -1;

  const filteredPrompts =
    slashQuery !== null && !slashDismissed
      ? promptTemplates.filter(
          (item) =>
            item.command.toLowerCase().includes(slashQuery) ||
            item.title.toLowerCase().includes(slashQuery.slice(1))
        )
      : [];
  const isSlashMenuOpen = slashQuery !== null && !slashDismissed && filteredPrompts.length > 0;

  useEffect(() => {
    setSelectedPromptIndex(0);
  }, [slashQuery]);

  function applyPromptTemplate(template: PromptTemplate) {
    if (slashStartIndex < 0) return;
    const before = value.slice(0, slashStartIndex);
    const after = value.slice(cursorPos);
    const nextValue = `${before}${template.prompt}${after}`;
    const nextCursor = before.length + template.prompt.length;
    onChange(nextValue);
    setSlashDismissed(true);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
      setCursorPos(nextCursor);
    });
  }

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value, textareaRef]);

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (isSlashMenuOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedPromptIndex((prev) => (prev + 1) % filteredPrompts.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedPromptIndex(
          (prev) => (prev - 1 + filteredPrompts.length) % filteredPrompts.length
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = filteredPrompts[selectedPromptIndex] ?? filteredPrompts[0];
        if (chosen) applyPromptTemplate(chosen);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (value.trim().length > 0 || attachments.length > 0)) {
        onSubmit();
      }
      return;
    }

    if (
      e.key === 'ArrowUp' &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      value === '' &&
      lastUserMessage
    ) {
      e.preventDefault();
      onChange(lastUserMessage);
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    if (isStreaming) return;
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      onAddAttachments(files);
    }
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!isStreaming) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (isStreaming) return;
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      onAddAttachments(files);
    }
  }

  const canSubmit =
    !isStreaming && (value.trim().length > 0 || attachments.length > 0);
  const atLimit = attachments.length >= MAX_ATTACHMENTS;

  return (
    <div className="border-t border-zinc-800/80 bg-zinc-950/90 px-3 sm:px-6 py-3.5 backdrop-blur-md">
      <div className="relative mx-auto max-w-3xl">
        {isSlashMenuOpen && (
          <div
            role="listbox"
            aria-label="Slash commands"
            className="absolute bottom-full left-0 right-0 z-30 mb-2 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700/90 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[11px] font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-blue-500" />
                Slash Commands & Prompt Library
              </span>
              <span className="hidden sm:inline">↑↓ pilih • Enter/Tab pakai</span>
            </div>
            <div className="max-h-56 overflow-y-auto p-1.5">
              {filteredPrompts.map((item, idx) => {
                const active = idx === selectedPromptIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyPromptTemplate(item);
                    }}
                    onMouseEnter={() => setSelectedPromptIndex(idx)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                      active
                        ? 'bg-blue-500/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-200'
                        : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800/70'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                          {item.command}
                        </span>
                        <span className="truncate text-xs font-medium">
                          {item.title}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {item.prompt.trim()}
                      </p>
                    </div>
                    {!item.isBuiltIn && (
                      <span className="shrink-0 rounded-full border border-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                        Custom
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {attachmentError && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="truncate">{attachmentError}</span>
            </div>
            {onClearAttachmentError && (
              <button
                type="button"
                onClick={onClearAttachmentError}
                className="rounded-md p-0.5 text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                aria-label="Dismiss attachment error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-2xl border bg-zinc-900/90 p-2 shadow-lg transition-colors ${
            isDragging
              ? 'border-blue-500 bg-blue-950/20 ring-1 ring-blue-500/50'
              : 'border-zinc-800 focus-within:border-zinc-700 focus-within:ring-1 focus-within:ring-zinc-700'
          }`}
        >
          {/* Attachment Preview Chips */}
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2 px-1 pt-1">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="group relative flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-950/90 pl-2 pr-7 py-1.5 text-xs text-zinc-200 max-w-[220px]"
                >
                  {att.kind === 'image' && (att.previewUrl || att.data) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={att.previewUrl || att.data}
                      alt={att.name}
                      className="h-8 w-8 rounded-lg object-cover shrink-0 border border-zinc-800"
                    />
                  ) : att.kind === 'pdf' ? (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-500/15 text-red-400">
                      <FileText className="h-4 w-4" />
                    </div>
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
                      <FileCode className="h-4 w-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-zinc-200 leading-tight">
                      {att.name}
                    </p>
                    <p className="text-[10px] text-zinc-500 mt-0.5">
                      {formatFileSize(att.size)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    className="absolute right-1.5 top-1.5 rounded-md p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition-colors cursor-pointer"
                    aria-label={`Remove ${att.name}`}
                    title="Remove attachment"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_FILE_EXTENSIONS}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddAttachments(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
              aria-hidden="true"
            />
            <button
              type="button"
              disabled={isStreaming || atLimit}
              onClick={() => fileInputRef.current?.click()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
              aria-label="Attach files"
              title={
                atLimit
                  ? `Maximum ${MAX_ATTACHMENTS} files attached`
                  : 'Attach images, PDFs, or code/text files (max 3, 5MB each)'
              }
            >
              <Paperclip className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onStartVoiceCall}
              disabled={isStreaming}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
              aria-label="Start voice call"
              title="Start voice call (Alt+V)"
            >
              <Phone className="h-4 w-4" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(e) => {
                setSlashDismissed(false);
                setCursorPos(e.target.selectionStart ?? e.target.value.length);
                onChange(e.target.value);
              }}
              onClick={(e) =>
                setCursorPos(e.currentTarget.selectionStart ?? value.length)
              }
              onKeyUp={(e) =>
                setCursorPos(e.currentTarget.selectionStart ?? value.length)
              }
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              disabled={isStreaming}
              placeholder={
                isDragging
                  ? 'Drop files here to attach...'
                  : isStreaming
                    ? 'Responding... (Press Esc to stop)'
                    : 'Message Nyx... (Shift + Enter for new line)'
              }
              className="max-h-[200px] min-h-[40px] w-full resize-none bg-transparent px-1.5 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none disabled:opacity-60"
            />

            <button
              type="button"
              onClick={onSubmit}
              disabled={!canSubmit}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-500 disabled:bg-zinc-800 disabled:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 transition-colors cursor-pointer disabled:cursor-not-allowed"
              aria-label="Send message"
              title="Send message (Enter)"
            >
              {isStreaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowUp className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
        <p className="mt-2 text-center text-[11px] text-zinc-500">
          Nyx can make mistakes. Verify important information.
        </p>
      </div>
    </div>
  );
}
