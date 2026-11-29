'use client';

import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from 'react';
import {
  Code2,
  BookOpen,
  Lightbulb,
  KeyRound,
  RefreshCw,
  Server,
  Brain,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { Sidebar } from '@/components/Sidebar';
import { Header } from '@/components/Header';
import { CustomInstructionModal } from '@/components/CustomInstructionModal';
import { ApiKeyModal } from '@/components/ApiKeyModal';
import { OllamaSettingsModal } from '@/components/OllamaSettingsModal';
import { ShortcutsModal } from '@/components/ShortcutsModal';
import { ModelParametersModal } from '@/components/ModelParametersModal';
import { MemoryModal } from '@/components/MemoryModal';
import { VoiceCallModal } from '@/components/VoiceCallModal';
import { ChatMessage } from '@/components/ChatMessage';
import { ChatInput } from '@/components/ChatInput';
import { useVoiceCall } from '@/hooks/useVoiceCall';
import {
  processFilesToAttachments,
  sanitizeSessionsForStorage,
} from '@/lib/attachments';
import {
  API_KEY_STORAGE_KEY,
  DEFAULT_OLLAMA_URL,
  OLLAMA_URL_STORAGE_KEY,
  STORAGE_KEY,
  pickDefaultModel,
} from '@/lib/constants';
import {
  DEFAULT_MODEL_PARAMETERS,
  modelParametersEqual,
  normalizeModelParameters,
  readStoredModelParameters,
  sliceMessagesForContext,
  writeStoredModelParameters,
} from '@/lib/modelParameters';
import {
  MEMORY_ENABLED_STORAGE_KEY,
  MEMORY_STORAGE_KEY,
  createMemoryItem,
  mergeMemories,
  parseMemoryResponse,
  readMemoryEnabled,
  readStoredMemories,
  type MemoryItem,
} from '@/lib/memory';
import {
  CUSTOM_INSTRUCTION_DEFAULT_STORAGE_KEY,
  LEGACY_CUSTOM_INSTRUCTION_STORAGE_KEY,
} from '@/lib/corePrompt';
import type {
  ChatAttachment,
  ChatMessage as ChatMessageType,
  ChatSession,
  ModelId,
  ModelOption,
  ModelParameters,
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
  customInstruction = '',
  modelParameters: ModelParameters = DEFAULT_MODEL_PARAMETERS,
  reasoningEnabled = false
): ChatSession {
  return {
    id: createId(),
    title: 'New Chat',
    messages: [],
    provider,
    model,
    customInstruction,
    isCustomInstructionLocked: false,
    modelParameters: normalizeModelParameters(modelParameters),
    reasoningEnabled,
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

const DEFAULT_REASONING_STORAGE_KEY = 'nyx_default_reasoning';

type StoredChatSession = ChatSession & { systemInstruction?: string };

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
  const [customInstructionModalOpen, setCustomInstructionModalOpen] =
    useState(false);
  const [defaultCustomInstruction, setDefaultCustomInstruction] = useState('');
  const [customInstructionError, setCustomInstructionError] = useState<
    string | null
  >(null);
  const [parametersModalOpen, setParametersModalOpen] = useState(false);
  const [globalModelParams, setGlobalModelParams] = useState<ModelParameters>(
    DEFAULT_MODEL_PARAMETERS
  );
  const [defaultReasoningEnabled, setDefaultReasoningEnabled] = useState(false);
  const [modelParametersError, setModelParametersError] = useState<
    string | null
  >(null);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [ollamaModalOpen, setOllamaModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [memoryToast, setMemoryToast] = useState<string | null>(null);
  const [configurationToast, setConfigurationToast] = useState<string | null>(
    null
  );

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fetchRequestIdRef = useRef(0);
  const memoriesRef = useRef<MemoryItem[]>([]);
  const memoryEnabledRef = useRef(true);
  const memoryToastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const configurationToastTimeoutRef = useRef<
    ReturnType<typeof setTimeout> | null
  >(null);

  const voiceCall = useVoiceCall({
    onSubmit: (text, callbacks) =>
      sendMessage(text, {
        voiceCall: true,
        onController: callbacks.onController,
        onText: callbacks.onText,
      }),
    onInterrupt: () => abortControllerRef.current?.abort(),
  });
  const {
    isOpen: isVoiceCallOpen,
    interrupt: interruptVoiceCall,
    endCall: endVoiceCall,
    startCall: startVoiceCall,
  } = voiceCall;

  useLayoutEffect(() => {
    let theme: 'dark' | 'light' = 'dark';
    try {
      if (localStorage.getItem('nyx_theme') === 'light') {
        theme = 'light';
      }
    } catch {
      // The class-based default remains dark when storage is unavailable.
    }
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        if (localStorage.getItem(MEMORY_STORAGE_KEY) === null) {
          localStorage.setItem(MEMORY_STORAGE_KEY, '[]');
        }
        const storedMemories = readStoredMemories();
        memoriesRef.current = storedMemories;
        setMemories(storedMemories);
      } catch {
        setMemoryError('Unable to read saved memories from this browser.');
      }

      try {
        const hasStoredSetting =
          localStorage.getItem(MEMORY_ENABLED_STORAGE_KEY) !== null;
        const enabled = readMemoryEnabled();
        if (!hasStoredSetting) {
          localStorage.setItem(MEMORY_ENABLED_STORAGE_KEY, 'true');
        }
        memoryEnabledRef.current = enabled;
        setMemoryEnabled(enabled);
      } catch {
        setMemoryError('Unable to read the memory setting from this browser.');
      }

    });
  }, []);

  useEffect(
    () => () => {
      if (memoryToastTimeoutRef.current) {
        clearTimeout(memoryToastTimeoutRef.current);
      }
      if (configurationToastTimeoutRef.current) {
        clearTimeout(configurationToastTimeoutRef.current);
      }
    },
    []
  );

  const handleToggleTheme = useCallback(() => {
    const root = document.documentElement;
    const nextTheme = root.classList.contains('dark') ? 'light' : 'dark';
    root.classList.toggle('dark', nextTheme === 'dark');
    try {
      localStorage.setItem('nyx_theme', nextTheme);
    } catch {
      // Keep the in-memory theme toggle usable when storage is unavailable.
    }
  }, []);

  const showMemoryToast = useCallback((message: string) => {
    if (memoryToastTimeoutRef.current) {
      clearTimeout(memoryToastTimeoutRef.current);
    }
    setMemoryToast(message);
    memoryToastTimeoutRef.current = setTimeout(() => {
      setMemoryToast(null);
      memoryToastTimeoutRef.current = null;
    }, 4500);
  }, []);

  function showConfigurationToast(message: string) {
    if (configurationToastTimeoutRef.current) {
      clearTimeout(configurationToastTimeoutRef.current);
    }
    setConfigurationToast(message);
    configurationToastTimeoutRef.current = setTimeout(() => {
      setConfigurationToast(null);
      configurationToastTimeoutRef.current = null;
    }, 3000);
  }

  function persistMemories(next: MemoryItem[]): boolean {
    try {
      localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(next));
      memoriesRef.current = next;
      setMemories(next);
      setMemoryError(null);
      return true;
    } catch {
      setMemoryError('Unable to save memories in this browser.');
      return false;
    }
  }

  function handleAddMemory(content: string): boolean {
    const trimmed = content.trim();
    if (!trimmed) return false;
    if (
      memoriesRef.current.some((memory) => memory.content === trimmed)
    ) {
      setMemoryError('That memory is already saved.');
      return false;
    }
    return persistMemories([
      ...memoriesRef.current,
      createMemoryItem(trimmed),
    ]);
  }

  function handleUpdateMemory(id: string, content: string): boolean {
    const trimmed = content.trim();
    if (!trimmed) return false;
    if (
      memoriesRef.current.some(
        (memory) => memory.id !== id && memory.content === trimmed
      )
    ) {
      setMemoryError('That memory is already saved.');
      return false;
    }
    return persistMemories(
      memoriesRef.current.map((memory) =>
        memory.id === id ? { ...memory, content: trimmed } : memory
      )
    );
  }

  function handleDeleteMemory(id: string) {
    persistMemories(memoriesRef.current.filter((memory) => memory.id !== id));
  }

  function handleClearMemories() {
    persistMemories([]);
  }

  function handleToggleMemoryEnabled(enabled: boolean) {
    try {
      localStorage.setItem(MEMORY_ENABLED_STORAGE_KEY, String(enabled));
      memoryEnabledRef.current = enabled;
      setMemoryEnabled(enabled);
      setMemoryError(null);
    } catch {
      setMemoryError('Unable to save the memory setting in this browser.');
    }
  }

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
      const storedParams = readStoredModelParameters();
      setGlobalModelParams(storedParams);
      let defaultReasoning = false;
      try {
        const savedDefault = localStorage.getItem(
          DEFAULT_REASONING_STORAGE_KEY
        );
        if (savedDefault === null) {
          localStorage.setItem(DEFAULT_REASONING_STORAGE_KEY, 'false');
        } else {
          defaultReasoning = savedDefault === 'true';
        }
        setDefaultReasoningEnabled(defaultReasoning);
      } catch {
        setDefaultReasoningEnabled(false);
      }
      let defaultInstruction = '';
      let hasStoredInstructionDefault = false;
      try {
        const savedDefault = localStorage.getItem(
          CUSTOM_INSTRUCTION_DEFAULT_STORAGE_KEY
        );
        const legacyDefault = localStorage.getItem(
          LEGACY_CUSTOM_INSTRUCTION_STORAGE_KEY
        );
        hasStoredInstructionDefault =
          savedDefault !== null || legacyDefault !== null;
        defaultInstruction = savedDefault ?? legacyDefault ?? '';
        if (savedDefault === null && legacyDefault !== null) {
          localStorage.setItem(
            CUSTOM_INSTRUCTION_DEFAULT_STORAGE_KEY,
            legacyDefault
          );
          localStorage.removeItem(LEGACY_CUSTOM_INSTRUCTION_STORAGE_KEY);
        }
        setDefaultCustomInstruction(defaultInstruction);
      } catch {
        setCustomInstructionError(
          'Unable to read or migrate the default custom instruction.'
        );
      }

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
          const parsed = JSON.parse(raw) as StoredChatSession[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            const legacySessionInstruction = parsed.find(
              (session) =>
                typeof session?.systemInstruction === 'string' &&
                session.systemInstruction.trim().length > 0
            )?.systemInstruction;
            if (!hasStoredInstructionDefault && legacySessionInstruction) {
              defaultInstruction = legacySessionInstruction;
              hasStoredInstructionDefault = true;
              try {
                localStorage.setItem(
                  CUSTOM_INSTRUCTION_DEFAULT_STORAGE_KEY,
                  defaultInstruction
                );
              } catch {
                setCustomInstructionError(
                  'Unable to migrate the default custom instruction.'
                );
              }
            }
            setDefaultCustomInstruction(defaultInstruction);
            const normalized: ChatSession[] = parsed
              .filter(
                (session): session is StoredChatSession =>
                  Boolean(session) &&
                  typeof session.id === 'string' &&
                  Array.isArray(session.messages)
              )
              .map((s) => {
                const sessionData = { ...s };
                delete sessionData.systemInstruction;
                return {
                  ...sessionData,
                  provider: s.provider === 'ollama' ? 'ollama' : 'gemini',
                  customInstruction:
                    typeof s.customInstruction === 'string'
                      ? s.customInstruction
                      : typeof s.systemInstruction === 'string'
                        ? s.systemInstruction
                        : defaultInstruction,
                  isCustomInstructionLocked:
                    typeof s.isCustomInstructionLocked === 'boolean'
                      ? s.isCustomInstructionLocked
                      : false,
                  modelParameters: normalizeModelParameters(
                    s.modelParameters ?? storedParams
                  ),
                  reasoningEnabled:
                    typeof s.reasoningEnabled === 'boolean'
                      ? s.reasoningEnabled
                      : defaultReasoning,
                };
              });
            if (normalized.length === 0) {
              throw new Error('No valid saved chat sessions were found.');
            }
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

      const initial = createEmptySession(
        'gemini',
        '',
        defaultInstruction,
        storedParams,
        defaultReasoning
      );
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
  const activeModelParameters = normalizeModelParameters(
    activeSession?.modelParameters ?? DEFAULT_MODEL_PARAMETERS
  );
  const hasCustomParameters = !modelParametersEqual(
    activeModelParameters,
    DEFAULT_MODEL_PARAMETERS
  );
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
    const newSession = createEmptySession(
      activeProvider,
      effectiveModel,
      defaultCustomInstruction,
      globalModelParams,
      defaultReasoningEnabled
    );
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newSession.id);
    setInput('');
    requestAnimationFrame(() => {
      chatInputRef.current?.focus();
    });
  }, [
    isStreaming,
    activeProvider,
    effectiveModel,
    defaultCustomInstruction,
    globalModelParams,
    defaultReasoningEnabled,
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
        const fresh = createEmptySession(
          activeProvider,
          fallbackModel,
          defaultCustomInstruction,
          globalModelParams,
          defaultReasoningEnabled
        );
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

  function handleChangeModelParameters(next: ModelParameters) {
    const normalized = normalizeModelParameters(next);
    if (!activeSession) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, modelParameters: normalized, updatedAt: Date.now() }
          : s
      )
    );
  }

  const handleToggleReasoning = useCallback(() => {
    if (!activeSession || isStreaming) return;
    const reasoningEnabled = !activeSession.reasoningEnabled;
    setSessions((prev) =>
      prev.map((session) =>
        session.id === activeSession.id
          ? { ...session, reasoningEnabled, updatedAt: Date.now() }
          : session
      )
    );
  }, [activeSession, isStreaming]);

  function handleSaveDefaultModelParameters(next: ModelParameters) {
    const normalized = normalizeModelParameters(next);
    if (!writeStoredModelParameters(normalized)) {
      setModelParametersError(
        'Unable to save the default model parameters in this browser.'
      );
      return;
    }
    setGlobalModelParams(normalized);
    setModelParametersError(null);
    showConfigurationToast('Saved as default for future chats');
  }

  function handleResetModelParameters() {
    handleChangeModelParameters(DEFAULT_MODEL_PARAMETERS);
  }

  function handleSaveCustomInstruction(instruction: string): boolean {
    if (!activeSession || activeSession.isCustomInstructionLocked) return false;
    setSessions((prev) =>
      prev.map((session) =>
        session.id === activeSession.id
          ? { ...session, customInstruction: instruction, updatedAt: Date.now() }
          : session
      )
    );
    setCustomInstructionError(null);
    return true;
  }

  function handleSaveDefaultCustomInstruction(instruction: string) {
    try {
      localStorage.setItem(CUSTOM_INSTRUCTION_DEFAULT_STORAGE_KEY, instruction);
      setDefaultCustomInstruction(instruction);
      setCustomInstructionError(null);
      showConfigurationToast('Saved as default for future chats');
    } catch {
      setCustomInstructionError(
        'Unable to save the default custom instruction in this browser.'
      );
    }
  }

  function handleToggleCustomInstructionLock(locked: boolean) {
    if (!activeSession) return;
    setSessions((prev) =>
      prev.map((session) =>
        session.id === activeSession.id
          ? {
              ...session,
              isCustomInstructionLocked: locked,
              updatedAt: Date.now(),
            }
          : session
      )
    );
    setCustomInstructionError(null);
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
        customInstructionModalOpen ||
        parametersModalOpen ||
        apiKeyModalOpen ||
        ollamaModalOpen ||
        memoryModalOpen ||
        shortcutsModalOpen ||
        isVoiceCallOpen;

      const target = e.target as HTMLElement | null;
      const isEditing = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      if (isVoiceCallOpen && e.code === 'Space' && !isEditing && !e.repeat) {
        e.preventDefault();
        interruptVoiceCall();
        return;
      }

      // Escape: close modals -> abort active stream -> blur focused element
      if (e.key === 'Escape') {
        if (isVoiceCallOpen) {
          e.preventDefault();
          endVoiceCall();
          return;
        }
        if (anyModalOpen) {
          e.preventDefault();
          setCustomInstructionModalOpen(false);
          setParametersModalOpen(false);
          setApiKeyModalOpen(false);
          setOllamaModalOpen(false);
          setMemoryModalOpen(false);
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
          !customInstructionModalOpen &&
          !parametersModalOpen &&
          !apiKeyModalOpen &&
          !ollamaModalOpen &&
          !memoryModalOpen &&
          !isVoiceCallOpen
        ) {
          e.preventDefault();
          setShortcutsModalOpen((prev) => !prev);
        }
        return;
      }

      // Alt+T -> Toggle Dark / Light theme
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleToggleTheme();
        return;
      }

      // Alt+Y -> Toggle Persistent Memory manager
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'y') {
        if (
          !customInstructionModalOpen &&
          !parametersModalOpen &&
          !apiKeyModalOpen &&
          !ollamaModalOpen &&
          !shortcutsModalOpen &&
          !isVoiceCallOpen
        ) {
          e.preventDefault();
          setMemoryModalOpen((prev) => !prev);
        }
        return;
      }

      // Alt+V -> Toggle Voice Call Mode
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'v') {
        if (isVoiceCallOpen) {
          e.preventDefault();
          endVoiceCall();
        } else if (!anyModalOpen && !isStreaming) {
          e.preventDefault();
          void startVoiceCall();
        }
        return;
      }

      // Alt+G -> Toggle session reasoning mode
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'g') {
        if (!anyModalOpen && !isStreaming) {
          e.preventDefault();
          handleToggleReasoning();
        }
        return;
      }

      // Alt+I -> Toggle Custom Instruction modal
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'i') {
        if (
          !parametersModalOpen &&
          !apiKeyModalOpen &&
          !ollamaModalOpen &&
          !memoryModalOpen &&
          !shortcutsModalOpen &&
          !isVoiceCallOpen
        ) {
          e.preventDefault();
          setCustomInstructionModalOpen((prev) => !prev);
        }
        return;
      }

      // Alt+P -> Toggle Model Parameters panel
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'p') {
        if (
          !customInstructionModalOpen &&
          !apiKeyModalOpen &&
          !ollamaModalOpen &&
          !memoryModalOpen &&
          !shortcutsModalOpen &&
          !isVoiceCallOpen
        ) {
          e.preventDefault();
          setParametersModalOpen((prev) => !prev);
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
    customInstructionModalOpen,
    parametersModalOpen,
    apiKeyModalOpen,
    ollamaModalOpen,
    memoryModalOpen,
    shortcutsModalOpen,
    isVoiceCallOpen,
    interruptVoiceCall,
    endVoiceCall,
    startVoiceCall,
    handleToggleTheme,
    isStreaming,
    handleToggleReasoning,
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

  async function sendMessage(
    overrideText?: string,
    options: {
      voiceCall?: boolean;
      onController?: (controller: AbortController) => void;
      onText?: (delta: string) => void;
    } = {}
  ) {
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
    const targetMemoryEnabled = memoryEnabledRef.current;
    const targetMemories = targetMemoryEnabled ? memoriesRef.current : [];
    const targetParams = normalizeModelParameters(
      activeSession.modelParameters
    );

    const userMsg = createMessage('user', promptText, attachmentsToSend);
    const assistantMsg = createMessage('model', '');
    const assistantMsgId = assistantMsg.id;

    const historyForApi = sliceMessagesForContext(
      [...activeSession.messages, userMsg]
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
        })),
      targetParams.contextWindow
    );

    const isFirstUserMessage = activeSession.messages.length === 0;
    const titleSeed =
      promptText || attachmentsToSend[0]?.name || 'New Chat';
    const nextTitle = isFirstUserMessage
      ? generateTitleFromMessage(titleSeed)
      : activeSession.title;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    options.onController?.(controller);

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
    let reportedVoiceText = '';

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
          customInstruction: activeSession.customInstruction,
          reasoningEnabled: activeSession.reasoningEnabled,
          memories: targetMemories,
          memoryEnabled: targetMemoryEnabled,
          voiceCall: options.voiceCall === true,
          parameters: targetParams,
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

        const snapshot = parseMemoryResponse(accumulated, true).text;
        if (options.voiceCall && options.onText) {
          const delta = snapshot.slice(reportedVoiceText.length);
          if (delta) options.onText(delta);
          reportedVoiceText = snapshot;
        }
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
      }

      const parsedResponse = parseMemoryResponse(accumulated);
      const finalResponse = parsedResponse.text;
      if (options.voiceCall && options.onText) {
        const delta = finalResponse.slice(reportedVoiceText.length);
        if (delta) options.onText(delta);
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                updatedAt: Date.now(),
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, text: finalResponse } : m
                ),
              }
            : s
        )
      );

      if (memoryEnabledRef.current && parsedResponse.memories.length > 0) {
        const currentMemories = memoriesRef.current;
        const nextMemories = mergeMemories(
          currentMemories,
          parsedResponse.memories
        );
        const addedMemories = nextMemories.slice(currentMemories.length);
        if (addedMemories.length > 0) {
          if (persistMemories(nextMemories)) {
            for (const memory of addedMemories) {
              showMemoryToast(`Memory updated: ${memory.content}`);
            }
          } else {
            showMemoryToast('Memory could not be saved to browser storage.');
          }
        }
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
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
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
          customInstruction={activeSession?.customInstruction ?? ''}
          reasoningEnabled={
            activeSession?.reasoningEnabled ?? defaultReasoningEnabled
          }
          onToggleReasoning={handleToggleReasoning}
          onOpenCustomInstruction={() =>
            setCustomInstructionModalOpen(true)
          }
          hasCustomParameters={hasCustomParameters}
          onOpenModelParameters={() => setParametersModalOpen(true)}
          hasCustomApiKey={Boolean(apiKey.trim())}
          onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
          onOpenOllamaSettings={() => setOllamaModalOpen(true)}
          onOpenShortcutsModal={() => setShortcutsModalOpen(true)}
          memoryCount={memories.length}
          onOpenMemoryModal={() => setMemoryModalOpen(true)}
          onToggleTheme={handleToggleTheme}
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
                  reasoningEnabled={activeSession.reasoningEnabled}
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
                  : 'Ask a question, paste code to review, or configure a Custom Instruction in the header.'}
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
          onStartVoiceCall={() => void voiceCall.startCall()}
        />
      </div>

      {parametersModalOpen && (
        <ModelParametersModal
          isOpen={parametersModalOpen}
          parameters={activeModelParameters}
          error={modelParametersError}
          onClose={() => setParametersModalOpen(false)}
          onChange={handleChangeModelParameters}
          onSaveAsDefault={handleSaveDefaultModelParameters}
          onResetToDefaults={handleResetModelParameters}
        />
      )}

      {customInstructionModalOpen && (
        <CustomInstructionModal
          isOpen={customInstructionModalOpen}
          currentInstruction={activeSession?.customInstruction ?? ''}
          locked={activeSession?.isCustomInstructionLocked ?? false}
          error={customInstructionError}
          onClose={() => setCustomInstructionModalOpen(false)}
          onSave={handleSaveCustomInstruction}
          onSaveAsDefault={handleSaveDefaultCustomInstruction}
          onToggleLock={handleToggleCustomInstructionLock}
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

      {memoryModalOpen && (
        <MemoryModal
          memories={memories}
          enabled={memoryEnabled}
          error={memoryError}
          onClose={() => setMemoryModalOpen(false)}
          onToggleEnabled={handleToggleMemoryEnabled}
          onAddMemory={handleAddMemory}
          onUpdateMemory={handleUpdateMemory}
          onDeleteMemory={handleDeleteMemory}
          onClearMemories={handleClearMemories}
        />
      )}

      {voiceCall.isOpen && <VoiceCallModal call={voiceCall} />}

      {memoryToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 right-4 z-[60] flex max-w-sm items-start gap-2.5 rounded-xl border border-blue-500/30 bg-zinc-900/95 px-3.5 py-3 text-sm text-zinc-200 shadow-xl shadow-black/20"
        >
          <Brain className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
          <span className="break-words">{memoryToast}</span>
        </div>
      )}
      {configurationToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-xl border border-emerald-500/30 bg-zinc-900/95 px-4 py-2.5 text-sm text-zinc-100 shadow-xl shadow-black/20"
        >
          {configurationToast}
        </div>
      )}
    </div>
  );
}
