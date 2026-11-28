'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Code2,
  BookOpen,
  Lightbulb,
  KeyRound,
  RefreshCw,
  Server,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { Sidebar } from '@/components/Sidebar';
import { Header } from '@/components/Header';
import { SystemInstructionModal } from '@/components/SystemInstructionModal';
import { ApiKeyModal } from '@/components/ApiKeyModal';
import { OllamaSettingsModal } from '@/components/OllamaSettingsModal';
import { ShortcutsModal } from '@/components/ShortcutsModal';
import { ChatMessage } from '@/components/ChatMessage';
import { ChatInput } from '@/components/ChatInput';
import {
  processFilesToAttachments,
  sanitizeSessionsForStorage,
} from '@/lib/attachments';
import {
  API_KEY_STORAGE_KEY,
  DEFAULT_OLLAMA_URL,
  DEFAULT_SYSTEM_INSTRUCTION,
  OLLAMA_URL_STORAGE_KEY,
  STORAGE_KEY,
  pickDefaultModel,
} from '@/lib/constants';
import type {
  ChatAttachment,
  ChatMessage as ChatMessageType,
  ChatSession,
  ModelId,
  ModelOption,
  ProviderMode,
} from '@/types/chat';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createEmptySession(
  provider: ProviderMode = 'gemini',
  model: ModelId = '',
  systemInstruction: string = DEFAULT_SYSTEM_INSTRUCTION
): ChatSession {
  return {
    id: createId(),
    title: 'New Chat',
    messages: [],
    provider,
    model,
    systemInstruction,
    updatedAt: Date.now(),
  };
}

function createMessage(
  role: 'user' | 'model',
  text: string,
  attachments?: ChatAttachment[]
): ChatMessageType {
  return {
    id: createId(),
    role,
    text,
    ...(attachments && attachments.length > 0 ? { attachments } : {}),
    createdAt: Date.now(),
  };
}

function generateTitleFromMessage(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 42) return cleaned;
  return `${cleaned.slice(0, 42).trimEnd()}...`;
}

const STARTER_PROMPTS = [
  {
    icon: Code2,
    title: 'Refactor TypeScript',
    prompt:
      'Show me how to write a type-safe retry utility with exponential backoff in TypeScript.',
  },
  {
    icon: Lightbulb,
    title: 'System Design',
    prompt:
      'Explain the trade-offs between Server-Sent Events, WebSockets, and ReadableStream in Next.js.',
  },
  {
    icon: BookOpen,
    title: 'Learn Quickly',
    prompt:
      'Summarize how React Server Components work with a concise example and comparison table.',
  },
];

export default function HomePage() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  const [apiKey, setApiKey] = useState('');
  const [ollamaUrl, setOllamaUrl] = useState(DEFAULT_OLLAMA_URL);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(true);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<
    ChatAttachment[]
  >([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(
    null
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(
    null
  );
  const [instructionModalOpen, setInstructionModalOpen] = useState(false);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [ollamaModalOpen, setOllamaModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fetchRequestIdRef = useRef(0);

  const fetchAvailableModels = useCallback(
    async (
      targetProvider: ProviderMode,
      geminiKey: string,
      ollamaBaseUrl: string
    ) => {
      const requestId = ++fetchRequestIdRef.current;
      setIsLoadingModels(true);
      setModelsError(null);

      try {
        const endpoint =
          targetProvider === 'ollama' ? '/api/ollama/models' : '/api/models';
        const headers: HeadersInit = {};
        if (targetProvider === 'gemini' && geminiKey.trim()) {
          headers['x-gemini-api-key'] = geminiKey.trim();
        }
        if (targetProvider === 'ollama' && ollamaBaseUrl.trim()) {
          headers['x-ollama-url'] = ollamaBaseUrl.trim();
        }

        const response = await fetch(endpoint, { headers });
        const data = (await response.json()) as
          | ModelOption[]
          | { error?: string };

        if (requestId !== fetchRequestIdRef.current) return;

        if (!response.ok) {
          const errMsg =
            !Array.isArray(data) && data?.error
              ? data.error
              : `Failed to load models (status ${response.status}).`;
          setModels([]);
          setModelsError(errMsg);
          return;
        }

        const fetchedModels = Array.isArray(data) ? data : [];
        setModels(fetchedModels);

        if (targetProvider === 'ollama' && fetchedModels.length === 0) {
          setModelsError(
            'Ollama is running, but no models are installed. Run e.g. "ollama pull llama3.2" and retry.'
          );
          return;
        }

        const defaultModelId = pickDefaultModel(fetchedModels, targetProvider);
        if (defaultModelId) {
          const validIds = new Set(fetchedModels.map((m) => m.id));
          setSessions((prev) =>
            prev.map((session) => {
              const sessionProvider = session.provider ?? 'gemini';
              if (sessionProvider !== targetProvider) return session;
              return session.model && validIds.has(session.model)
                ? session
                : { ...session, model: defaultModelId };
            })
          );
        }
      } catch {
        if (requestId !== fetchRequestIdRef.current) return;
        setModels([]);
        setModelsError(
          targetProvider === 'ollama'
            ? 'Ollama not running. Start Ollama locally to load models.'
            : 'Unable to reach /api/models. Please check your connection.'
        );
      } finally {
        if (requestId === fetchRequestIdRef.current) {
          setIsLoadingModels(false);
        }
      }
    },
    []
  );

  // Safely load sessions, API key, and Ollama URL from localStorage after mount
  useEffect(() => {
    queueMicrotask(() => {
      let storedKey = '';
      let storedOllamaUrl = DEFAULT_OLLAMA_URL;

      try {
        storedKey = localStorage.getItem(API_KEY_STORAGE_KEY)?.trim() ?? '';
        setApiKey(storedKey);
      } catch {
        // Ignore storage read errors
      }

      try {
        const savedUrl = localStorage.getItem(OLLAMA_URL_STORAGE_KEY)?.trim();
        if (savedUrl) {
          storedOllamaUrl = savedUrl;
          setOllamaUrl(savedUrl);
        }
      } catch {
        // Ignore storage read errors
      }

      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as ChatSession[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            const normalized: ChatSession[] = parsed.map((s) => ({
              ...s,
              provider: s.provider === 'ollama' ? 'ollama' : 'gemini',
            }));
            setSessions(normalized);
            setActiveSessionId(normalized[0].id);
            setIsHydrated(true);
            void fetchAvailableModels(
              normalized[0].provider,
              storedKey,
              storedOllamaUrl
            );
            return;
          }
        }
      } catch {
        // Ignore malformed storage and initialize a fresh session
      }

      const initial = createEmptySession('gemini');
      setSessions([initial]);
      setActiveSessionId(initial.id);
      setIsHydrated(true);
      void fetchAvailableModels('gemini', storedKey, storedOllamaUrl);
    });
  }, [fetchAvailableModels]);

  // Collapse sidebar by default on small viewports
  useEffect(() => {
    if (window.innerWidth < 768) {
      queueMicrotask(() => setSidebarOpen(false));
    }
  }, []);

  // Persist sessions to localStorage whenever they change after hydration
  useEffect(() => {
    if (!isHydrated) return;
    try {
      const sanitized = sanitizeSessionsForStorage(sessions);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Gracefully ignore QuotaExceededError or storage errors
    }
  }, [sessions, isHydrated]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;
  const activeProvider: ProviderMode = activeSession?.provider ?? 'gemini';
  const fallbackModel = pickDefaultModel(models, activeProvider);
  const effectiveModel =
    activeSession?.model && models.some((m) => m.id === activeSession.model)
      ? activeSession.model
      : fallbackModel;

  const lastUserMessage = activeSession?.messages
    .filter((m) => m.role === 'user')
    .at(-1)?.text;

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [activeSession?.messages, scrollToBottom]);

  function handleSaveApiKey(nextKey: string) {
    setApiKey(nextKey);
    try {
      if (nextKey) {
        localStorage.setItem(API_KEY_STORAGE_KEY, nextKey);
      } else {
        localStorage.removeItem(API_KEY_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
    if (activeProvider === 'gemini') {
      void fetchAvailableModels('gemini', nextKey, ollamaUrl);
    }
  }

  function handleSaveOllamaUrl(nextUrl: string) {
    setOllamaUrl(nextUrl);
    try {
      localStorage.setItem(OLLAMA_URL_STORAGE_KEY, nextUrl);
    } catch {
      // Ignore storage quota errors
    }
    if (activeProvider === 'ollama') {
      void fetchAvailableModels('ollama', apiKey, nextUrl);
    }
  }

  const handleChangeProvider = useCallback(
    (nextProvider: ProviderMode) => {
      if (isStreaming || !activeSession || nextProvider === activeProvider)
        return;
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? { ...s, provider: nextProvider, updatedAt: Date.now() }
            : s
        )
      );
      void fetchAvailableModels(nextProvider, apiKey, ollamaUrl);
    },
    [
      isStreaming,
      activeSession,
      activeProvider,
      fetchAvailableModels,
      apiKey,
      ollamaUrl,
    ]
  );

  const handleNewChat = useCallback(() => {
    if (isStreaming) return;
    const baseInstruction =
      activeSession?.systemInstruction ?? DEFAULT_SYSTEM_INSTRUCTION;
    const newSession = createEmptySession(
      activeProvider,
      effectiveModel,
      baseInstruction
    );
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newSession.id);
    setInput('');
    requestAnimationFrame(() => {
      chatInputRef.current?.focus();
    });
  }, [
    isStreaming,
    activeSession?.systemInstruction,
    activeProvider,
    effectiveModel,
  ]);

  const handleSelectSession = useCallback(
    (id: string) => {
      if (isStreaming) return;
      const target = sessions.find((s) => s.id === id);
      setActiveSessionId(id);
      if (target && target.provider !== activeProvider) {
        void fetchAvailableModels(target.provider, apiKey, ollamaUrl);
      }
    },
    [isStreaming, sessions, activeProvider, fetchAvailableModels, apiKey, ollamaUrl]
  );

  function handleDeleteSession(id: string) {
    if (isStreaming && id === activeSessionId) return;
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptySession(activeProvider, fallbackModel);
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (id === activeSessionId) {
        const nextActive = remaining[0];
        setActiveSessionId(nextActive.id);
        if (nextActive.provider !== activeProvider) {
          void fetchAvailableModels(nextActive.provider, apiKey, ollamaUrl);
        }
      }
      return remaining;
    });
  }

  function handleSelectModel(model: ModelId) {
    if (!activeSession) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id ? { ...s, model, updatedAt: Date.now() } : s
      )
    );
  }

  function handleSaveSystemInstruction(instruction: string) {
    if (!activeSession) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, systemInstruction: instruction, updatedAt: Date.now() }
          : s
      )
    );
  }

  function handleRenameSession(id: string, newTitle: string) {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, title: newTitle, updatedAt: Date.now() } : s
      )
    );
  }

  // Global keyboard shortcuts
  useEffect(() => {
    function handleGlobalKeyDown(e: globalThis.KeyboardEvent) {
      const anyModalOpen =
        instructionModalOpen ||
        apiKeyModalOpen ||
        ollamaModalOpen ||
        shortcutsModalOpen;

      const target = e.target as HTMLElement | null;
      const isEditing = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
      );

      // Escape: close modals -> abort active stream -> blur focused element
      if (e.key === 'Escape') {
        if (anyModalOpen) {
          e.preventDefault();
          setInstructionModalOpen(false);
          setApiKeyModalOpen(false);
          setOllamaModalOpen(false);
          setShortcutsModalOpen(false);
          return;
        }
        if (isStreaming && abortControllerRef.current) {
          e.preventDefault();
          abortControllerRef.current.abort();
          return;
        }
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        return;
      }

      // Shift+? (when not typing) or Ctrl+/ (or Cmd+/) -> Toggle Shortcuts modal
      const isShiftQuestion =
        e.key === '?' && !isEditing && !e.ctrlKey && !e.metaKey && !e.altKey;
      const isCtrlSlash =
        (e.ctrlKey || e.metaKey) && !e.altKey && e.key === '/';
      if (isShiftQuestion || isCtrlSlash) {
        if (
          !instructionModalOpen &&
          !apiKeyModalOpen &&
          !ollamaModalOpen
        ) {
          e.preventDefault();
          setShortcutsModalOpen((prev) => !prev);
        }
        return;
      }

      // Alt+I -> Toggle System Instruction modal
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'i') {
        if (!apiKeyModalOpen && !ollamaModalOpen && !shortcutsModalOpen) {
          e.preventDefault();
          setInstructionModalOpen((prev) => !prev);
        }
        return;
      }

      if (anyModalOpen) return;

      // '/' or Ctrl+K / Cmd+K -> Focus main chat textarea
      const isSlashFocus =
        e.key === '/' && !isEditing && !e.ctrlKey && !e.metaKey && !e.altKey;
      const isCtrlK =
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === 'k' &&
        !isEditing;
      if (isSlashFocus || isCtrlK) {
        e.preventDefault();
        chatInputRef.current?.focus();
        return;
      }

      // Alt+N or Ctrl+Shift+O -> New Chat and focus input
      const isAltN =
        e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'n';
      const isCtrlShiftO =
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'o';
      if (isAltN || isCtrlShiftO) {
        e.preventDefault();
        handleNewChat();
        return;
      }

      // Alt+B or Ctrl+B / Cmd+B -> Toggle Sidebar
      const isAltB =
        e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'b';
      const isCtrlB =
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'b';
      if (isAltB || isCtrlB) {
        e.preventDefault();
        setSidebarOpen((prev) => !prev);
        return;
      }

      // Alt+M -> Toggle Cloud (Gemini) / Local (Ollama)
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleChangeProvider(
          activeProvider === 'gemini' ? 'ollama' : 'gemini'
        );
        return;
      }

      // Alt+R or F2 -> Rename active chat session
      const isAltR =
        e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'r';
      const isF2 = e.key === 'F2' && !e.ctrlKey && !e.metaKey && !e.altKey;
      if ((isAltR || isF2) && !isEditing && activeSession) {
        e.preventDefault();
        setSidebarOpen(true);
        setRenamingSessionId(activeSession.id);
        return;
      }

      // Alt+ArrowUp / Alt+ArrowDown -> Switch to previous/next session
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        if (isStreaming || sessions.length <= 1) return;
        e.preventDefault();
        const currentIndex = sessions.findIndex(
          (s) => s.id === activeSession?.id
        );
        const safeIndex = currentIndex >= 0 ? currentIndex : 0;
        const nextIndex =
          e.key === 'ArrowUp'
            ? Math.max(0, safeIndex - 1)
            : Math.min(sessions.length - 1, safeIndex + 1);
        if (nextIndex !== safeIndex) {
          handleSelectSession(sessions[nextIndex].id);
        }
      }
    }

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    instructionModalOpen,
    apiKeyModalOpen,
    ollamaModalOpen,
    shortcutsModalOpen,
    isStreaming,
    handleNewChat,
    handleChangeProvider,
    activeProvider,
    sessions,
    activeSession,
    handleSelectSession,
  ]);

  async function handleAddAttachments(files: FileList | File[]) {
    setAttachmentError(null);
    const { attachments, errors } = await processFilesToAttachments(
      files,
      pendingAttachments.length
    );
    if (attachments.length > 0) {
      setPendingAttachments((prev) => [...prev, ...attachments]);
    }
    if (errors.length > 0) {
      setAttachmentError(errors[0]);
    }
  }

  function handleRemoveAttachment(id: string) {
    setPendingAttachments((prev) => prev.filter((att) => att.id !== id));
    setAttachmentError(null);
  }

  async function sendMessage(overrideText?: string) {
    const promptText = (overrideText ?? input).trim();
    const attachmentsToSend = overrideText ? [] : pendingAttachments;
    if (
      (!promptText && attachmentsToSend.length === 0) ||
      isStreaming ||
      !activeSession
    ) {
      return;
    }

    const targetSessionId = activeSession.id;
    const targetProvider = activeProvider;
    const targetModel = effectiveModel;
    const targetInstruction = activeSession.systemInstruction;

    const userMsg = createMessage('user', promptText, attachmentsToSend);
    const assistantMsg = createMessage('model', '');
    const assistantMsgId = assistantMsg.id;

    const historyForApi = [...activeSession.messages, userMsg]
      .filter((m) => !m.isError)
      .map((m) => ({
        role: m.role,
        text: m.text,
        ...(m.attachments && m.attachments.length > 0
          ? {
              attachments: m.attachments.map((att) => ({
                name: att.name,
                mimeType: att.mimeType,
                kind: att.kind,
                ...(att.data ? { data: att.data } : {}),
                ...(att.textContent !== undefined
                  ? { textContent: att.textContent }
                  : {}),
              })),
            }
          : {}),
      }));

    const isFirstUserMessage = activeSession.messages.length === 0;
    const titleSeed =
      promptText || attachmentsToSend[0]?.name || 'New Chat';
    const nextTitle = isFirstUserMessage
      ? generateTitleFromMessage(titleSeed)
      : activeSession.title;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setInput('');
    setPendingAttachments([]);
    setAttachmentError(null);
    setIsStreaming(true);
    setStreamingMessageId(assistantMsgId);

    setSessions((prev) =>
      prev.map((s) =>
        s.id === targetSessionId
          ? {
              ...s,
              provider: targetProvider,
              model: targetModel,
              title: nextTitle,
              messages: [...s.messages, userMsg, assistantMsg],
              updatedAt: Date.now(),
            }
          : s
      )
    );

    let accumulated = '';

    try {
      const endpoint =
        targetProvider === 'ollama' ? '/api/ollama/chat' : '/api/chat';
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (targetProvider === 'gemini' && apiKey.trim()) {
        headers['x-gemini-api-key'] = apiKey.trim();
      }
      if (targetProvider === 'ollama' && ollamaUrl.trim()) {
        headers['x-ollama-url'] = ollamaUrl.trim();
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyForApi,
          model: targetModel,
          systemInstruction: targetInstruction,
        }),
      });

      if (!response.ok) {
        let errorMessage = `Request failed with status ${response.status}.`;
        try {
          const data = (await response.json()) as { error?: string };
          if (data?.error) {
            errorMessage = data.error;
          }
        } catch {
          // Fallback to generic status message
        }
        throw new Error(errorMessage);
      }

      if (!response.body) {
        throw new Error('Response stream was empty.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });

        const snapshot = accumulated;
        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  updatedAt: Date.now(),
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, text: snapshot } : m
                  ),
                }
              : s
          )
        );
      }

      // Flush remaining decoder buffer
      const tail = decoder.decode();
      if (tail) {
        accumulated += tail;
        const snapshot = accumulated;
        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  updatedAt: Date.now(),
                  messages: s.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, text: snapshot } : m
                  ),
                }
              : s
          )
        );
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        if (!accumulated) {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === targetSessionId
                ? {
                    ...s,
                    messages: s.messages.filter((m) => m.id !== assistantMsgId),
                  }
                : s
            )
          );
        }
        return;
      }

      const errorText =
        error instanceof Error
          ? error.message
          : 'Failed to generate a response. Please try again.';

      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                updatedAt: Date.now(),
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, text: errorText, isError: true }
                    : m
                ),
              }
            : s
        )
      );
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
      setStreamingMessageId(null);
    }
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-zinc-950 text-zinc-100">
      <Sidebar
        sessions={sessions}
        activeSessionId={activeSession?.id ?? null}
        isOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        onDeleteSession={handleDeleteSession}
        renamingSessionId={renamingSessionId}
        onStartRename={(id) => setRenamingSessionId(id)}
        onCancelRename={() => setRenamingSessionId(null)}
        onRenameSession={handleRenameSession}
      />

      <div className="flex flex-1 flex-col min-w-0">
        <Header
          provider={activeProvider}
          onChangeProvider={handleChangeProvider}
          models={models}
          isLoadingModels={isLoadingModels}
          modelsError={modelsError}
          selectedModel={effectiveModel}
          onSelectModel={handleSelectModel}
          systemInstruction={
            activeSession?.systemInstruction ?? DEFAULT_SYSTEM_INSTRUCTION
          }
          onOpenSystemInstruction={() => setInstructionModalOpen(true)}
          hasCustomApiKey={Boolean(apiKey.trim())}
          onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
          onOpenOllamaSettings={() => setOllamaModalOpen(true)}
          onOpenShortcutsModal={() => setShortcutsModalOpen(true)}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          disabled={isStreaming}
        />

        {modelsError && !isLoadingModels && (
          <div className="border-b border-amber-500/20 bg-amber-950/30 px-4 py-2.5">
            <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
              <span>{modelsError}</span>
              {activeProvider === 'gemini' ? (
                <button
                  type="button"
                  onClick={() => setApiKeyModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-medium text-amber-200 hover:bg-amber-500/25 transition-colors cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Set API Key
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOllamaModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-medium text-amber-200 hover:bg-amber-500/25 transition-colors cursor-pointer"
                  >
                    <Server className="h-3.5 w-3.5" />
                    Configure URL
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void fetchAvailableModels('ollama', apiKey, ollamaUrl)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-medium text-amber-200 hover:bg-amber-500/25 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto">
          {!isHydrated ? (
            <div className="flex h-full items-center justify-center">
              <div className="h-6 w-6 rounded-full border-2 border-zinc-700 border-t-blue-500 animate-spin" />
            </div>
          ) : activeSession && activeSession.messages.length > 0 ? (
            <div className="mx-auto max-w-3xl py-6 space-y-2">
              {activeSession.messages.map((msg) => (
                <ChatMessage
                  key={msg.id}
                  message={msg}
                  isStreaming={isStreaming && msg.id === streamingMessageId}
                />
              ))}
              <div ref={messagesEndRef} className="h-4" />
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-4 py-12">
              <BrandLogo
                size="lg"
                provider={activeProvider}
                className="mb-5"
              />
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-100 text-center">
                How can I help you today?
              </h1>
              <p className="mt-2 max-w-md text-center text-sm text-zinc-400">
                {activeProvider === 'ollama'
                  ? 'Running locally via Ollama. Your prompts and responses stay on your machine.'
                  : 'Ask a question, paste code to review, or configure a custom system instruction in the header.'}
              </p>

              <div className="mt-8 grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      className="flex flex-col items-start gap-2 rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-4 text-left hover:bg-zinc-900 hover:border-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-all cursor-pointer"
                    >
                      <Icon
                        className={`h-4 w-4 ${
                          activeProvider === 'ollama'
                            ? 'text-emerald-400'
                            : 'text-blue-400'
                        }`}
                      />
                      <span className="text-xs font-semibold text-zinc-200">
                        {item.title}
                      </span>
                      <span className="text-xs text-zinc-400 line-clamp-3 leading-relaxed">
                        {item.prompt}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </main>

        <ChatInput
          value={input}
          onChange={setInput}
          onSubmit={() => void sendMessage()}
          isStreaming={isStreaming}
          inputRef={chatInputRef}
          lastUserMessage={lastUserMessage}
          attachments={pendingAttachments}
          onAddAttachments={(files) => void handleAddAttachments(files)}
          onRemoveAttachment={handleRemoveAttachment}
          attachmentError={attachmentError}
          onClearAttachmentError={() => setAttachmentError(null)}
        />
      </div>

      {instructionModalOpen && (
        <SystemInstructionModal
          isOpen={instructionModalOpen}
          currentInstruction={
            activeSession?.systemInstruction ?? DEFAULT_SYSTEM_INSTRUCTION
          }
          onClose={() => setInstructionModalOpen(false)}
          onSave={handleSaveSystemInstruction}
        />
      )}

      {apiKeyModalOpen && (
        <ApiKeyModal
          isOpen={apiKeyModalOpen}
          currentApiKey={apiKey}
          onClose={() => setApiKeyModalOpen(false)}
          onSave={handleSaveApiKey}
        />
      )}

      {ollamaModalOpen && (
        <OllamaSettingsModal
          isOpen={ollamaModalOpen}
          currentUrl={ollamaUrl}
          onClose={() => setOllamaModalOpen(false)}
          onSave={handleSaveOllamaUrl}
        />
      )}

      {shortcutsModalOpen && (
        <ShortcutsModal
          isOpen={shortcutsModalOpen}
          onClose={() => setShortcutsModalOpen(false)}
        />
      )}
    </div>
  );
}
