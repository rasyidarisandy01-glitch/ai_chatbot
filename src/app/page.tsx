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
import { SettingsModal } from '@/components/SettingsModal';
import { MemoryModal } from '@/components/MemoryModal';
import { VoiceCallModal } from '@/components/VoiceCallModal';
import { ChatMessage } from '@/components/ChatMessage';
import { ChatInput } from '@/components/ChatInput';
import { CanvasPanel, type CanvasArtifact } from '@/components/CanvasPanel';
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
import { parseGroundingResponse } from '@/lib/groundingSources';
import { parseActionChoices } from '@/lib/actionChoices';
import { routeQueryToModel } from '@/lib/modelRouter';
import {
  clearSemanticCache,
  findSemanticCacheMatch,
  getSemanticCacheCount,
  saveSemanticCacheResponse,
} from '@/lib/semanticCache';
import {
  readBooleanPreference,
  writeBooleanPreference,
} from '@/lib/storage';
import {
  normalizeWebSearchResults,
  toGroundingSources,
} from '@/lib/webSearch';
import {
  fetchOllamaModelsClient,
  getOllamaNetworkErrorMessage,
  streamOllamaChatClient,
  summarizeOllamaClient,
} from '@/lib/ollama';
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
  WebSearchResult,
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
  reasoningEnabled = false,
  webSearchEnabled = false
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
    webSearchEnabled,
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
const DEFAULT_WEB_SEARCH_STORAGE_KEY = 'nyx_default_web_search';
const TAVILY_API_KEY_STORAGE_KEY = 'nyx_tavily_api_key';
const SMART_ROUTING_STORAGE_KEY = 'nyx_smart_model_routing';
const SEMANTIC_CACHE_ENABLED_STORAGE_KEY = 'nyx_semantic_cache_enabled';

type StoredChatSession = ChatSession & { systemInstruction?: string };

export default function HomePage() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  const [apiKey, setApiKey] = useState('');
  const [tavilyApiKey, setTavilyApiKey] = useState('');
  const [serverTavilyConfigured, setServerTavilyConfigured] = useState(false);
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
  const [defaultWebSearchEnabled, setDefaultWebSearchEnabled] = useState(false);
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
  const [isSearchingWeb, setIsSearchingWeb] = useState(false);
  const [semanticCacheEnabled, setSemanticCacheEnabled] = useState(true);
  const [semanticCacheCount, setSemanticCacheCount] = useState(0);
  const [smartRoutingEnabled, setSmartRoutingEnabled] = useState(true);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [canvasArtifact, setCanvasArtifact] = useState<CanvasArtifact | null>(null);
  const [compactingSessionId, setCompactingSessionId] = useState<string | null>(
    null
  );
  const [summaryExpanded, setSummaryExpanded] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fetchRequestIdRef = useRef(0);
  const sendMessageRef = useRef<((prompt: string) => Promise<void>) | null>(
    null
  );
  const memoriesRef = useRef<MemoryItem[]>([]);
  const memoryEnabledRef = useRef(true);
  const memoryToastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const configurationToastTimeoutRef = useRef<
    ReturnType<typeof setTimeout> | null
  >(null);
  const compactingSessionIdsRef = useRef(new Set<string>());
  const compactionFailedAtRef = useRef(new Map<string, number>());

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

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/search', { method: 'GET', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return;
        const status = (await response.json()) as {
          tavilyConfigured?: unknown;
        };
        if (!cancelled) {
          setServerTavilyConfigured(status.tavilyConfigured === true);
        }
      })
      .catch(() => {
        // The key saved in localStorage still determines client-side status.
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

  const showConfigurationToast = useCallback((message: string) => {
    if (configurationToastTimeoutRef.current) {
      clearTimeout(configurationToastTimeoutRef.current);
    }
    setConfigurationToast(message);
    configurationToastTimeoutRef.current = setTimeout(() => {
      setConfigurationToast(null);
      configurationToastTimeoutRef.current = null;
    }, 3000);
  }, []);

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
        let fetchedModels: ModelOption[];
        if (targetProvider === 'ollama') {
          fetchedModels = await fetchOllamaModelsClient(ollamaBaseUrl);
        } else {
          const headers: HeadersInit = {};
          if (geminiKey.trim()) {
            headers['x-gemini-api-key'] = geminiKey.trim();
          }
          const response = await fetch('/api/models', { headers });
          const data = (await response.json()) as
            | ModelOption[]
            | { error?: string };
          if (!response.ok) {
            const errMsg =
              !Array.isArray(data) && data?.error
                ? data.error
                : `Failed to load models (status ${response.status}).`;
            throw new Error(errMsg);
          }
          fetchedModels = Array.isArray(data) ? data : [];
        }

        if (requestId !== fetchRequestIdRef.current) return;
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
      } catch (error) {
        if (requestId !== fetchRequestIdRef.current) return;
        setModels([]);
        setModelsError(
          targetProvider === 'ollama'
            ? getOllamaNetworkErrorMessage(error) ??
                (error instanceof Error
                  ? error.message
                  : 'Unable to load models from Ollama.')
            : error instanceof Error
              ? error.message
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
      setSemanticCacheEnabled(
        readBooleanPreference(SEMANTIC_CACHE_ENABLED_STORAGE_KEY, true)
      );
      setSmartRoutingEnabled(
        readBooleanPreference(SMART_ROUTING_STORAGE_KEY, true)
      );
      setSemanticCacheCount(getSemanticCacheCount());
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
      let defaultWebSearch = false;
      try {
        const savedDefault = localStorage.getItem(
          DEFAULT_WEB_SEARCH_STORAGE_KEY
        );
        if (savedDefault === null) {
          localStorage.setItem(DEFAULT_WEB_SEARCH_STORAGE_KEY, 'false');
        } else {
          defaultWebSearch = savedDefault === 'true';
        }
        setDefaultWebSearchEnabled(defaultWebSearch);
      } catch {
        setDefaultWebSearchEnabled(false);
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
        setTavilyApiKey(
          localStorage.getItem(TAVILY_API_KEY_STORAGE_KEY)?.trim() ?? ''
        );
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
                  webSearchEnabled:
                    typeof s.webSearchEnabled === 'boolean'
                      ? s.webSearchEnabled
                      : defaultWebSearch,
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
        defaultReasoning,
        defaultWebSearch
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
  const activeProvider: ProviderMode = activeSession?.provider ?? 'gemini';
  const tavilyConfigured =
    Boolean(tavilyApiKey.trim()) || serverTavilyConfigured;
  const fallbackModel = pickDefaultModel(models, activeProvider);
  const effectiveModel =
    activeSession?.model && models.some((m) => m.id === activeSession.model)
      ? activeSession.model
      : fallbackModel;

  const compactSession = useCallback(
    async (sessionId: string, force = false) => {
      const session = sessions.find((item) => item.id === sessionId);
      if (!session || compactingSessionIdsRef.current.has(sessionId)) return;
      const summarizedCount = Math.min(
        session.messages.length,
        Math.max(0, session.summarizedCount ?? 0)
      );
      const unsummarized = session.messages.length - summarizedCount;
      const unsummarizedMessages = session.messages.slice(summarizedCount);
      const estimatedCharacters = unsummarizedMessages.reduce(
        (total, message) =>
          total +
          message.text.length +
          (message.attachments ?? []).reduce(
            (attachmentTotal, attachment) =>
              attachmentTotal + (attachment.textContent?.length ?? 0),
            0
          ),
        0
      );
      if (!force && unsummarized <= 12 && estimatedCharacters <= 16000) return;

      const targetEnd = Math.max(summarizedCount, session.messages.length - 6);
      if (targetEnd <= summarizedCount) return;
      if (
        !force &&
        compactionFailedAtRef.current.get(sessionId) === session.messages.length
      ) {
        return;
      }

      const newlyAgedMessages = session.messages
        .slice(summarizedCount, targetEnd)
        .map((message) => ({
          role: message.role,
          text: message.text,
          ...(message.attachments?.length
            ? {
                attachments: message.attachments.map((attachment) => ({
                  name: attachment.name,
                  mimeType: attachment.mimeType,
                  kind: attachment.kind,
                  ...(attachment.textContent
                    ? { textContent: attachment.textContent }
                    : {}),
                })),
              }
            : {}),
        }));
      compactingSessionIdsRef.current.add(sessionId);
      setCompactingSessionId(sessionId);

      try {
        const model = session.model || pickDefaultModel(models, session.provider);
        let summary: string | undefined;
        if (session.provider === 'ollama') {
          summary = await summarizeOllamaClient(ollamaUrl, {
            previousSummary: session.contextSummary,
            messages: newlyAgedMessages,
            model,
          });
        } else {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
          };
          if (apiKey.trim()) headers['x-gemini-api-key'] = apiKey.trim();
          const response = await fetch('/api/summarize', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              previousSummary: session.contextSummary,
              messages: newlyAgedMessages,
              provider: 'cloud',
              model,
            }),
          });
          const result = (await response.json()) as {
            summary?: string;
            error?: string;
          };
          if (!response.ok) {
            throw new Error(result.error || 'Conversation summarization failed.');
          }
          summary = result.summary;
        }
        if (!summary?.trim()) {
          throw new Error('Conversation summarization returned an empty summary.');
        }
        setSessions((previous) =>
          previous.map((item) =>
            item.id === sessionId &&
            (item.summarizedCount ?? 0) === summarizedCount &&
            item.contextSummary === session.contextSummary
              ? {
                  ...item,
                  contextSummary: summary.trim(),
                  summarizedCount: targetEnd,
                  updatedAt: Date.now(),
                }
              : item
          )
        );
        compactionFailedAtRef.current.delete(sessionId);
      } catch (error) {
        compactionFailedAtRef.current.set(sessionId, session.messages.length);
        if (force) {
          showConfigurationToast(
            error instanceof Error
              ? error.message
              : 'Unable to compact this conversation right now.'
          );
        }
      } finally {
        compactingSessionIdsRef.current.delete(sessionId);
        setCompactingSessionId((current) =>
          current === sessionId ? null : current
        );
      }
    },
    [sessions, apiKey, ollamaUrl, models, showConfigurationToast]
  );

  useEffect(() => {
    if (isStreaming) return;
    for (const session of sessions) {
      const count = Math.min(
        session.messages.length,
        Math.max(0, session.summarizedCount ?? 0)
      );
      const unsummarized = session.messages.slice(count);
      const characters = unsummarized.reduce(
        (total, message) =>
          total +
          message.text.length +
          (message.attachments ?? []).reduce(
            (attachmentTotal, attachment) =>
              attachmentTotal + (attachment.textContent?.length ?? 0),
            0
          ),
        0
      );
      if (unsummarized.length <= 12 && characters <= 16000) continue;
      const timer = window.setTimeout(
        () => void compactSession(session.id),
        0
      );
      return () => window.clearTimeout(timer);
    }
  }, [sessions, isStreaming, compactSession]);

  const lastUserMessage = activeSession?.messages
    .filter((m) => m.role === 'user')
    .at(-1)?.text;
  const lastActiveMessage = activeSession?.messages.at(-1);
  const latestAssistantMessageId =
    lastActiveMessage?.role === 'model' ? lastActiveMessage.id : undefined;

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

  function handleSaveTavilyApiKey(nextKey: string) {
    const trimmedKey = nextKey.trim();
    setTavilyApiKey(trimmedKey);
    try {
      if (trimmedKey) {
        localStorage.setItem(TAVILY_API_KEY_STORAGE_KEY, trimmedKey);
      } else {
        localStorage.removeItem(TAVILY_API_KEY_STORAGE_KEY);
      }
    } catch {
      showConfigurationToast(
        'Unable to save the Tavily key in this browser. You can configure it in .env.local instead.'
      );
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
      defaultReasoningEnabled,
      defaultWebSearchEnabled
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
    defaultWebSearchEnabled,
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
          defaultReasoningEnabled,
          defaultWebSearchEnabled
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
    setSmartRoutingEnabled(false);
    if (!writeBooleanPreference(SMART_ROUTING_STORAGE_KEY, false)) {
      showConfigurationToast(
        'Unable to save the model pin; Smart Model Routing may re-enable after reload.'
      );
    }
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id ? { ...s, model, updatedAt: Date.now() } : s
      )
    );
  }

  function handleToggleSmartRouting(enabled: boolean) {
    setSmartRoutingEnabled(enabled);
    if (!writeBooleanPreference(SMART_ROUTING_STORAGE_KEY, enabled)) {
      showConfigurationToast('Unable to save Smart Model Routing preference.');
    }
  }

  function handleToggleSemanticCache(enabled: boolean) {
    setSemanticCacheEnabled(enabled);
    if (!writeBooleanPreference(SEMANTIC_CACHE_ENABLED_STORAGE_KEY, enabled)) {
      showConfigurationToast('Unable to save Semantic Cache preference.');
    }
  }

  function handleClearSemanticCache() {
    clearSemanticCache();
    setSemanticCacheCount(getSemanticCacheCount());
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

  const handleToggleWebSearch = useCallback(() => {
    if (!activeSession || isStreaming) return;
    const webSearchEnabled = !activeSession.webSearchEnabled;
    setSessions((prev) =>
      prev.map((session) =>
        session.id === activeSession.id
          ? { ...session, webSearchEnabled, updatedAt: Date.now() }
          : session
      )
    );
    try {
      localStorage.setItem(
        DEFAULT_WEB_SEARCH_STORAGE_KEY,
        String(webSearchEnabled)
      );
      setDefaultWebSearchEnabled(webSearchEnabled);
    } catch {
      showConfigurationToast(
        'Web Search changed for this conversation, but its default could not be saved.'
      );
    }
  }, [activeSession, isStreaming, showConfigurationToast]);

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

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  });

  // Global keyboard shortcuts
  useEffect(() => {
    function handleGlobalKeyDown(e: globalThis.KeyboardEvent) {
      const anyModalOpen =
        customInstructionModalOpen ||
        parametersModalOpen ||
        settingsModalOpen ||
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

      if (target?.dataset.messageEdit === 'true') return;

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
          setSettingsModalOpen(false);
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
          !settingsModalOpen &&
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
          !settingsModalOpen &&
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

      // Alt+W -> Toggle Web Search for the active conversation
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'w') {
        if (activeProvider === 'gemini' && !anyModalOpen && !isStreaming) {
          e.preventDefault();
          handleToggleWebSearch();
        }
        return;
      }

      // Alt+I -> Toggle Custom Instruction modal
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'i') {
        if (
          !parametersModalOpen &&
          !settingsModalOpen &&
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
          !settingsModalOpen &&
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

      // Alt+1..3 -> Trigger a suggested action from the latest assistant reply
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        /^[1-3]$/.test(e.key)
      ) {
        const latestMessage = activeSession?.messages.at(-1);
        const latestAssistant =
          latestMessage?.role === 'model' ? latestMessage : undefined;
        const action = latestAssistant?.actions?.[Number(e.key) - 1];
        if (!isStreaming && action) {
          e.preventDefault();
          void sendMessageRef.current?.(action);
        }
        return;
      }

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
    settingsModalOpen,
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
    handleToggleWebSearch,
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
      updateCache?: boolean;
      onController?: (controller: AbortController) => void;
      onText?: (delta: string) => void;
      rerunFrom?: {
        messagesBefore: ChatMessageType[];
        userMessage: ChatMessageType;
      };
    } = {}
  ) {
    const promptText = (overrideText ?? input).trim();
    const attachmentsToSend = options.rerunFrom
      ? options.rerunFrom.userMessage.attachments ?? []
      : overrideText
        ? []
        : pendingAttachments;
    if (
      (!promptText && attachmentsToSend.length === 0) ||
      isStreaming ||
      !activeSession
    ) {
      return;
    }

    const targetSessionId = activeSession.id;
    const targetProvider = activeProvider;
    const modelRoute = routeQueryToModel(
      promptText,
      attachmentsToSend.length > 0,
      activeSession.reasoningEnabled,
      models,
      activeProvider
    );
    const targetModel =
      smartRoutingEnabled && modelRoute.model
        ? modelRoute.model
        : effectiveModel;
    const targetMemoryEnabled = memoryEnabledRef.current;
    const targetMemories = targetMemoryEnabled ? memoriesRef.current : [];
    const targetParams = normalizeModelParameters(
      activeSession.modelParameters
    );

    const userMsg =
      options.rerunFrom?.userMessage ??
      createMessage('user', promptText, attachmentsToSend);
    const assistantMsg: ChatMessageType = {
      ...createMessage('model', ''),
      modelId: targetModel,
      modelComplexity: modelRoute.complexity,
    };
    const assistantMsgId = assistantMsg.id;
    const semanticContext = {
      provider: targetProvider,
      customInstructions: activeSession.customInstruction,
      hasAttachments:
        attachmentsToSend.length > 0 ||
        activeSession.messages.some(
          (message) => (message.attachments?.length ?? 0) > 0
        ),
      webSearch: activeSession.webSearchEnabled,
      isRerun: Boolean(options.rerunFrom),
      reasoningEnabled: activeSession.reasoningEnabled,
    };

    const messagesBefore =
      options.rerunFrom?.messagesBefore ?? activeSession.messages;
    const conversationForApi = [...messagesBefore, userMsg];
    const contextSummary = options.rerunFrom
      ? undefined
      : activeSession.contextSummary;
    const summarizedCount = options.rerunFrom
      ? 0
      : Math.min(
          conversationForApi.length,
          Math.max(0, activeSession.summarizedCount ?? 0)
        );
    let unsummarizedMessages = conversationForApi
      .slice(summarizedCount)
      .filter((message) => !message.isError);
    const failedAtLength = compactionFailedAtRef.current.get(activeSession.id);
    if (
      compactingSessionIdsRef.current.has(activeSession.id) ||
      (failedAtLength !== undefined &&
        conversationForApi.length <= failedAtLength + 1)
    ) {
      unsummarizedMessages = sliceMessagesForContext(
        unsummarizedMessages,
        10
      );
    }
    const historyForApi = sliceMessagesForContext(
      unsummarizedMessages.map((m) => ({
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

    const isFirstUserMessage = !messagesBefore.some(
      (message) => message.role === 'user' && !message.isError
    );
    const titleSeed =
      promptText || attachmentsToSend[0]?.name || 'New Chat';
    const nextTitle = isFirstUserMessage
      ? generateTitleFromMessage(titleSeed)
      : activeSession.title;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    options.onController?.(controller);
    if (options.rerunFrom) {
      compactionFailedAtRef.current.delete(targetSessionId);
    }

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
              ...(options.rerunFrom
                ? { contextSummary: undefined, summarizedCount: 0 }
                : {}),
              messages: [...messagesBefore, userMsg, assistantMsg],
              updatedAt: Date.now(),
            }
          : s
      )
    );

    let accumulated = '';
    let reportedVoiceText = '';
    let webSearchResults: WebSearchResult[] = [];
    let webSearchDate: string | undefined;

    try {
      if (semanticCacheEnabled && !options.voiceCall) {
        const cacheMatch = findSemanticCacheMatch(promptText, semanticContext);
        if (cacheMatch) {
          setSemanticCacheCount(getSemanticCacheCount());
          await new Promise((resolve) => window.setTimeout(resolve, 50));
          setSessions((previous) =>
            previous.map((session) =>
              session.id === targetSessionId
                ? {
                    ...session,
                    updatedAt: Date.now(),
                    messages: session.messages.map((message) =>
                      message.id === assistantMsgId
                        ? {
                            ...message,
                            text: cacheMatch.entry.response,
                            isCached: true,
                            similarityScore: cacheMatch.similarityScore,
                            modelId: cacheMatch.entry.modelId,
                            modelComplexity:
                              cacheMatch.entry.modelComplexity,
                            ...(cacheMatch.entry.actions
                              ? { actions: cacheMatch.entry.actions }
                              : {}),
                          }
                        : message
                    ),
                  }
                : session
            )
          );
          return;
        }
      }

      if (activeSession.webSearchEnabled && promptText) {
        setIsSearchingWeb(true);
        try {
          const searchHeaders: Record<string, string> = {
            'Content-Type': 'application/json',
          };
          if (tavilyApiKey.trim()) {
            searchHeaders['x-tavily-api-key'] = tavilyApiKey.trim();
          }
          const searchResponse = await fetch('/api/search', {
            method: 'POST',
            headers: searchHeaders,
            signal: controller.signal,
            body: JSON.stringify({ query: promptText }),
          });
          if (!searchResponse.ok) {
            throw new Error(`Web search returned status ${searchResponse.status}.`);
          }
          const searchData = (await searchResponse.json()) as {
            results?: unknown;
            date?: string;
            warning?: string;
          };
          webSearchResults = normalizeWebSearchResults(searchData.results);
          webSearchDate = searchData.date;
          if (webSearchResults.length > 0) {
            const sources = toGroundingSources(webSearchResults);
            setSessions((prev) =>
              prev.map((session) =>
                session.id === targetSessionId
                  ? {
                      ...session,
                      messages: session.messages.map((message) =>
                        message.id === assistantMsgId
                          ? { ...message, sources }
                          : message
                      ),
                    }
                  : session
              )
            );
            if (searchData.warning) {
              showConfigurationToast(
                'Some search providers were unavailable; using the results we found.'
              );
            }
          } else {
            showConfigurationToast(
              searchData.warning
                ? 'Web Search is unavailable; continuing without search results.'
                : 'No web results found; continuing without search results.'
            );
          }
        } catch (searchError) {
          if (controller.signal.aborted) throw searchError;
          webSearchResults = [];
          showConfigurationToast(
            'Web Search is unavailable; continuing without search results.'
          );
        } finally {
          setIsSearchingWeb(false);
        }
      }

      let responseBody: ReadableStream<Uint8Array> | null;
      if (targetProvider === 'ollama') {
        responseBody = await streamOllamaChatClient(
          ollamaUrl,
          {
            messages: historyForApi,
            ...(contextSummary?.trim() ? { contextSummary } : {}),
            model: targetModel,
            customInstruction: activeSession.customInstruction,
            reasoningEnabled: activeSession.reasoningEnabled,
            memories: targetMemories,
            memoryEnabled: targetMemoryEnabled,
            voiceCall: options.voiceCall === true,
            parameters: targetParams,
            ...(webSearchResults.length > 0
              ? {
                  searchResults: webSearchResults,
                  searchDate: webSearchDate,
                }
              : {}),
          },
          controller.signal
        );
      } else {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (apiKey.trim()) headers['x-gemini-api-key'] = apiKey.trim();
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyForApi,
            ...(contextSummary?.trim() ? { contextSummary } : {}),
            model: targetModel,
            customInstruction: activeSession.customInstruction,
            reasoningEnabled: activeSession.reasoningEnabled,
            memories: targetMemories,
            memoryEnabled: targetMemoryEnabled,
            voiceCall: options.voiceCall === true,
            parameters: targetParams,
            ...(webSearchResults.length > 0
              ? {
                  searchResults: webSearchResults,
                  searchDate: webSearchDate,
                }
              : {}),
          }),
        });

        if (!response.ok) {
          let errorMessage = `Request failed with status ${response.status}.`;
          try {
            const data = (await response.json()) as { error?: string };
            if (data?.error) errorMessage = data.error;
          } catch {
            // Fallback to generic status message.
          }
          throw new Error(errorMessage);
        }
        responseBody = response.body;
      }

      if (!responseBody) {
        throw new Error('Response stream was empty.');
      }

      const reader = responseBody.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });

        const memorySnapshot = parseMemoryResponse(accumulated, true);
        const groundingSnapshot = parseGroundingResponse(
          memorySnapshot.text,
          true
        );
        const actionSnapshot = parseActionChoices(groundingSnapshot.text);
        const snapshot = actionSnapshot.text;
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
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          text: snapshot,
                          ...(groundingSnapshot.sources.length > 0
                            ? { sources: groundingSnapshot.sources }
                            : {}),
                        }
                      : m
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
      const parsedGrounding = parseGroundingResponse(parsedResponse.text);
      const finalActionChoices = parseActionChoices(parsedGrounding.text);
      const finalResponse = finalActionChoices.text;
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
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        text: finalResponse,
                        ...(finalActionChoices.actions.length > 0
                          ? { actions: finalActionChoices.actions }
                          : {}),
                        ...(parsedGrounding.sources.length > 0
                          ? { sources: parsedGrounding.sources }
                          : {}),
                      }
                    : m
                ),
              }
            : s
        )
      );

      if (
        semanticCacheEnabled &&
        !options.voiceCall &&
        (!options.rerunFrom || options.updateCache)
      ) {
        saveSemanticCacheResponse(
          promptText,
          finalResponse,
          { ...semanticContext, isRerun: false },
          targetModel,
          modelRoute.complexity,
          Date.now(),
          finalActionChoices.actions
        );
        setSemanticCacheCount(getSemanticCacheCount());
      }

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
        getOllamaNetworkErrorMessage(error) ??
        (error instanceof Error
          ? error.message
          : 'Failed to generate a response. Please try again.');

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
      setIsSearchingWeb(false);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsStreaming(false);
      setStreamingMessageId(null);
    }
  }

  function handleEditAndRerun(index: number, text: string) {
    if (!activeSession || isStreaming) return;
    const originalMessage = activeSession.messages[index];
    if (!originalMessage || originalMessage.role !== 'user') return;

    const userMessage: ChatMessageType = {
      ...originalMessage,
      text,
      isError: false,
    };
    void sendMessage(text, {
      rerunFrom: {
        messagesBefore: activeSession.messages.slice(0, index),
        userMessage,
      },
    });
  }

  function handleRegenerate(index: number) {
    if (!activeSession || isStreaming) return;
    const messages = activeSession.messages;
    if (messages[index]?.role !== 'model') return;

    let userIndex = index - 1;
    while (userIndex >= 0 && messages[userIndex].role !== 'user') {
      userIndex -= 1;
    }
    if (userIndex < 0) return;

    const userMessage = messages[userIndex];
    void sendMessage(userMessage.text, {
      rerunFrom: {
        messagesBefore: messages.slice(0, userIndex),
        userMessage,
      },
      updateCache: Boolean(messages[index]?.isCached),
    });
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
          autoRoutingEnabled={smartRoutingEnabled}
          onToggleAutoRouting={() =>
            handleToggleSmartRouting(!smartRoutingEnabled)
          }
          temperature={activeModelParameters.temperature}
          customInstruction={activeSession?.customInstruction ?? ''}
          customInstructionLocked={
            activeSession?.isCustomInstructionLocked ?? false
          }
          reasoningEnabled={
            activeSession?.reasoningEnabled ?? defaultReasoningEnabled
          }
          onToggleReasoning={handleToggleReasoning}
          webSearchEnabled={activeSession?.webSearchEnabled ?? defaultWebSearchEnabled}
          tavilyConfigured={tavilyConfigured}
          onToggleWebSearch={handleToggleWebSearch}
          onOpenCustomInstruction={() =>
            setCustomInstructionModalOpen(true)
          }
          onOpenModelParameters={() => setParametersModalOpen(true)}
          hasCustomApiKey={Boolean(apiKey.trim())}
          onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
          onOpenOllamaSettings={() => setOllamaModalOpen(true)}
          onOpenShortcutsModal={() => setShortcutsModalOpen(true)}
          onOpenSettings={() => {
            setSemanticCacheCount(getSemanticCacheCount());
            setSettingsModalOpen(true);
          }}
          memoryCount={memories.length}
          onOpenMemoryModal={() => setMemoryModalOpen(true)}
          onToggleTheme={handleToggleTheme}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          disabled={isStreaming}
        />

        {(activeSession?.webSearchEnabled ?? defaultWebSearchEnabled) &&
          !tavilyConfigured && (
            <div className="border-b border-amber-500/20 bg-amber-950/25 px-4 py-2.5">
              <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
                <span>
                  Web Search requires a Tavily API Key to fetch live internet results.
                </span>
                <button
                  type="button"
                  onClick={() => setApiKeyModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Add Tavily Key
                </button>
              </div>
            </div>
          )}

        {isSearchingWeb && (
          <div
            role="status"
            aria-live="polite"
            className="border-b border-blue-500/10 bg-blue-500/[0.03] px-4 py-2"
          >
            <div className="mx-auto flex max-w-3xl items-center gap-2 text-xs text-zinc-400">
              <span className="h-3 w-3 animate-spin rounded-full border border-zinc-600 border-t-blue-400" />
              Searching the web...
            </div>
          </div>
        )}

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
              {(activeSession.contextSummary ||
                compactingSessionId === activeSession.id ||
                activeSession.messages.length > 6) && (
                <section className="mx-4 mb-4 rounded-xl border border-zinc-200 bg-zinc-50/80 px-3 py-2.5 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 sm:mx-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Brain className="h-4 w-4 text-blue-500" />
                    {activeSession.contextSummary ? (
                      <button
                        type="button"
                        onClick={() => setSummaryExpanded((expanded) => !expanded)}
                        className="text-xs font-medium hover:text-blue-600 dark:hover:text-blue-300"
                      >
                        Context Compacted
                        <span className="ml-1.5 font-normal text-zinc-500 dark:text-zinc-400">
                          {activeSession.summarizedCount ?? 0} messages summarized
                        </span>
                      </button>
                    ) : (
                      <span className="text-xs font-medium">
                        {compactingSessionId === activeSession.id
                          ? 'Compacting conversation context…'
                          : 'Conversation context'}
                      </span>
                    )}
                    <div className="ml-auto flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={
                          compactingSessionId === activeSession.id ||
                          activeSession.messages.length <=
                            (activeSession.summarizedCount ?? 0) + 6
                        }
                        onClick={() => void compactSession(activeSession.id, true)}
                        className="rounded-md px-2 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-500/15"
                      >
                        {activeSession.contextSummary ? 'Compact now' : 'Compact'}
                      </button>
                      {activeSession.contextSummary && (
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() => {
                            compactionFailedAtRef.current.delete(activeSession.id);
                            setSessions((previous) =>
                              previous.map((session) =>
                                session.id === activeSession.id
                                  ? {
                                      ...session,
                                      contextSummary: undefined,
                                      summarizedCount: 0,
                                      updatedAt: Date.now(),
                                    }
                                  : session
                              )
                            );
                            setSummaryExpanded(false);
                          }}
                          className="rounded-md px-2 py-1 text-[11px] font-medium text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  {summaryExpanded && activeSession.contextSummary && (
                    <pre className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap border-t border-zinc-200 pt-2 text-xs leading-relaxed text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
                      {activeSession.contextSummary}
                    </pre>
                  )}
                </section>
              )}
              {activeSession.messages.map((msg, index) => (
                <ChatMessage
                  key={msg.id}
                  message={msg}
                  index={index}
                  userPrompt={
                    activeSession.messages
                      .slice(0, index)
                      .reverse()
                      .find((previous) => previous.role === 'user')?.text ?? ''
                  }
                  isStreaming={isStreaming && msg.id === streamingMessageId}
                  reasoningEnabled={activeSession.reasoningEnabled}
                  isLatestAssistant={msg.id === latestAssistantMessageId}
                  onEditRerun={handleEditAndRerun}
                  onRegenerate={handleRegenerate}
                  onActionSelect={(action) => void sendMessage(action)}
                  onStyleModifier={(prompt) => void sendMessage(prompt)}
                  onOpenCanvas={setCanvasArtifact}
                />
              ))}
              <div ref={messagesEndRef} className="h-4" />
            </div>
          ) : (
            <div className="flex min-h-full flex-col items-center justify-center px-4 py-10 sm:py-12">
              <BrandLogo
                size="lg"
                provider={activeProvider}
                className="mb-5"
              />
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-100 text-center">
                Chat with Nyx
              </h1>
              <p className="mt-2 max-w-md text-center text-sm text-zinc-400">
                {activeProvider === 'ollama'
                  ? 'Running locally via Ollama. Your prompts and responses stay on your machine.'
                  : 'Ask a question, paste code to review, or configure a Custom Instruction in the header.'}
              </p>

              <div className="mt-8 flex w-full max-w-3xl flex-wrap justify-center gap-2.5">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      title={item.prompt}
                      aria-label={`${item.title}: ${item.prompt}`}
                      className="inline-flex max-w-full items-center gap-2 rounded-full border border-zinc-800/80 bg-zinc-900/35 px-4 py-2.5 text-left text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-zinc-900/80 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          activeProvider === 'ollama'
                            ? 'text-emerald-400'
                            : 'text-blue-400'
                        }`}
                      />
                      <span className="truncate">
                        {item.title}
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

      {canvasArtifact && (
        <CanvasPanel
          artifact={canvasArtifact}
          onClose={() => setCanvasArtifact(null)}
          onChangeContent={(content) =>
            setCanvasArtifact((prev) => (prev ? { ...prev, content } : null))
          }
        />
      )}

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
          currentTavilyApiKey={tavilyApiKey}
          onClose={() => setApiKeyModalOpen(false)}
          onSave={handleSaveApiKey}
          onSaveTavilyKey={handleSaveTavilyApiKey}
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

      {settingsModalOpen && (
        <SettingsModal
          isOpen={settingsModalOpen}
          semanticCacheEnabled={semanticCacheEnabled}
          cacheCount={semanticCacheCount}
          smartRoutingEnabled={smartRoutingEnabled}
          onClose={() => setSettingsModalOpen(false)}
          onToggleSemanticCache={handleToggleSemanticCache}
          onClearCache={handleClearSemanticCache}
          onToggleSmartRouting={handleToggleSmartRouting}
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
