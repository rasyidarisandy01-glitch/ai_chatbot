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
} from 'lucide-react';
import {
  ACCEPTED_FILE_EXTENSIONS,
  MAX_ATTACHMENTS,
  formatFileSize,
} from '@/lib/attachments';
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

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value, textareaRef]);

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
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
      <div className="mx-auto max-w-3xl">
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
              onChange={(e) => onChange(e.target.value)}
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
