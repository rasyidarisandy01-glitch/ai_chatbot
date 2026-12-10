'use client';

import { useState, useRef, useEffect, type KeyboardEvent } from 'react';
import {
  PanelLeft,
  ChevronDown,
  Check,
  SlidersHorizontal,
  Sparkles,
  Cpu,
  KeyRound,
  Loader2,
  AlertCircle,
  Cloud,
  HardDrive,
  Settings2,
  Keyboard,
  Moon,
  Sun,
  Brain,
  Globe,
  Zap,
} from 'lucide-react';
import type { ModelId, ModelOption, ProviderMode } from '@/types/chat';

interface HeaderProps {
  provider: ProviderMode;
  onChangeProvider: (provider: ProviderMode) => void;
  models: ModelOption[];
  isLoadingModels: boolean;
  modelsError: string | null;
  selectedModel: ModelId;
  onSelectModel: (model: ModelId) => void;
  autoRoutingEnabled: boolean;
  onToggleAutoRouting: () => void;
  temperature: number;
  reasoningEnabled: boolean;
  onToggleReasoning: () => void;
  webSearchEnabled: boolean;
  tavilyConfigured: boolean;
  onToggleWebSearch: () => void;
  customInstruction: string;
  customInstructionLocked: boolean;
  onOpenCustomInstruction: () => void;
  onOpenModelParameters: () => void;
  hasCustomApiKey: boolean;
  onOpenApiKeyModal: () => void;
  onOpenOllamaSettings: () => void;
  onOpenShortcutsModal: () => void;
  onOpenSettings: () => void;
  memoryCount: number;
  onOpenMemoryModal: () => void;
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
  disabled?: boolean;
}

function formatModelSize(bytes?: number): string | null {
  if (typeof bytes !== 'number' || bytes <= 0) return null;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

export function Header({
  provider,
  onChangeProvider,
  models,
  isLoadingModels,
  modelsError,
  selectedModel,
  onSelectModel,
  autoRoutingEnabled,
  onToggleAutoRouting,
  temperature,
  reasoningEnabled,
  onToggleReasoning,
  webSearchEnabled,
  tavilyConfigured,
  onToggleWebSearch,
  customInstruction,
  customInstructionLocked,
  onOpenCustomInstruction,
  onOpenModelParameters,
  hasCustomApiKey,
  onOpenApiKeyModal,
  onOpenOllamaSettings,
  onOpenShortcutsModal,
  onOpenSettings,
  memoryCount,
  onOpenMemoryModal,
  onToggleTheme,
  onToggleSidebar,
  disabled = false,
}: HeaderProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const currentModel = models.find((m) => m.id === selectedModel) ?? models[0];
  const hasCustomInstruction = customInstruction.trim() !== '';
  const ollamaConnected =
    provider === 'ollama' &&
    !isLoadingModels &&
    !modelsError &&
    models.length > 0;
  const geminiReady =
    hasCustomApiKey || (!isLoadingModels && !modelsError && models.length > 0);
  const connectionNeedsAttention =
    provider === 'gemini' ? !geminiReady : !ollamaConnected;
  const controlsActive =
    hasCustomInstruction || memoryCount > 0 || connectionNeedsAttention;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
      if (
        controlsRef.current &&
        !controlsRef.current.contains(event.target as Node)
      ) {
        setControlsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!controlsOpen) return;
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setControlsOpen(false);
      }
    }
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [controlsOpen]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const el = optionRefs.current[highlightedIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [dropdownOpen, highlightedIndex]);

  function openDropdown() {
    const selectedIdx = models.findIndex(
      (m) => m.id === (currentModel?.id ?? selectedModel)
    );
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
    setDropdownOpen(true);
  }

  function handleDropdownKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!dropdownOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
        e.preventDefault();
        openDropdown();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setDropdownOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (models.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % models.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + models.length) % models.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = models[highlightedIndex];
      if (chosen) {
        onSelectModel(chosen.id);
      }
      setDropdownOpen(false);
      triggerRef.current?.focus();
    }
  }

  const buttonLabel = autoRoutingEnabled
    ? 'Auto-Route'
    : isLoadingModels
      ? 'Loading models...'
      : currentModel
        ? currentModel.displayName
        : modelsError
          ? provider === 'ollama'
            ? 'Ollama offline'
            : 'No models available'
          : 'Select model';

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950/85 px-2.5 sm:px-5 backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-1 sm:gap-2.5">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="shrink-0 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800/80 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:p-2"
          aria-label="Toggle sidebar"
          title="Toggle sidebar (Ctrl+B)"
        >
          <PanelLeft className="h-5 w-5" />
        </button>

        {/* Segmented Mode Toggle: Cloud (Gemini) | Local (Ollama) */}
        <div
          className="flex shrink-0 items-center rounded-xl border border-zinc-800 bg-zinc-900/90 p-0.5"
          role="group"
          aria-label="AI Provider Mode"
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeProvider('gemini')}
            className={`flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 sm:gap-1.5 sm:px-2.5 sm:text-xs ${
              provider === 'gemini'
                ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
            title="Cloud (Gemini) — Alt+M to switch"
          >
            <Cloud className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Cloud</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeProvider('ollama')}
            className={`flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50 sm:gap-1.5 sm:px-2.5 sm:text-xs ${
              provider === 'ollama'
                ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
            title="Local (Ollama) — Alt+M to switch"
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Local</span>
          </button>
        </div>

        {/* Dynamic Model Selector Dropdown */}
        <div
          className="relative w-auto min-w-0 max-w-[220px] sm:max-w-[260px]"
          ref={dropdownRef}
          onKeyDown={handleDropdownKeyDown}
        >
          <button
            ref={triggerRef}
            type="button"
            disabled={disabled}
            onClick={() => {
              if (dropdownOpen) {
                setDropdownOpen(false);
              } else {
                openDropdown();
              }
            }}
            className="flex w-full min-w-0 items-center justify-between gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 px-2 py-1.5 text-sm font-medium text-zinc-100 transition-colors hover:border-zinc-700 hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 sm:gap-2 sm:px-3"
            aria-haspopup="listbox"
            aria-expanded={dropdownOpen}
          >
            {isLoadingModels ? (
              <Loader2 className="h-4 w-4 text-blue-400 animate-spin shrink-0" />
            ) : modelsError && models.length === 0 ? (
              <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
            ) : (
              <Cpu
                className={`h-4 w-4 shrink-0 ${
                  provider === 'ollama' ? 'text-emerald-400' : 'text-blue-400'
                }`}
              />
            )}
            <span className="min-w-0 flex-1 truncate">
              {buttonLabel}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-zinc-400 shrink-0 transition-transform duration-150 ${
                dropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {dropdownOpen && (
            <div
              className="absolute left-0 mt-2 w-80 sm:w-96 max-w-[calc(100vw-2rem)] max-h-80 overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-1.5 shadow-2xl shadow-black/50"
            >
              {isLoadingModels ? (
                <div className="flex items-center gap-2.5 px-3 py-4 text-xs text-zinc-400">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
                  <span>
                    {provider === 'ollama'
                      ? 'Fetching local Ollama models...'
                      : 'Fetching available Gemini models...'}
                  </span>
                </div>
              ) : models.length === 0 ? (
                <div className="p-3 space-y-2.5">
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {modelsError ??
                      (provider === 'ollama'
                        ? 'No Ollama models installed. Pull a model (e.g., ollama pull llama3.2) and refresh.'
                        : 'No compatible text models found for this API key.')}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      if (provider === 'ollama') {
                        onOpenOllamaSettings();
                      } else {
                        onOpenApiKeyModal();
                      }
                    }}
                    className={`w-full rounded-xl border px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer ${
                      provider === 'ollama'
                        ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30'
                        : 'bg-blue-600/20 border-blue-500/40 text-blue-300 hover:bg-blue-600/30'
                    }`}
                  >
                    {provider === 'ollama'
                      ? 'Configure Ollama URL'
                      : 'Configure API Key'}
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoRoutingEnabled}
                    onClick={onToggleAutoRouting}
                    className="mb-1.5 flex w-full items-center gap-3 rounded-xl border border-blue-500/20 bg-blue-500/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <Zap className="h-4 w-4 shrink-0 text-amber-400" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-zinc-200">
                        Auto-Route
                      </span>
                      <span className="mt-0.5 block text-[11px] text-zinc-500">
                        {autoRoutingEnabled
                          ? 'Choose a model based on prompt complexity'
                          : 'Off — selected model is pinned'}
                      </span>
                    </span>
                    <span
                      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                        autoRoutingEnabled ? 'bg-blue-600' : 'bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                          autoRoutingEnabled ? 'translate-x-4' : ''
                        }`}
                      />
                    </span>
                  </button>
                  <div
                    role="listbox"
                    aria-label="Available models"
                    className="space-y-0.5"
                  >
                {models.map((option, idx) => {
                  const isSelected =
                    !autoRoutingEnabled &&
                    option.id === (currentModel?.id ?? selectedModel);
                  const isHighlighted = idx === highlightedIndex;
                  const sizeLabel = formatModelSize(option.size);
                  return (
                    <button
                      key={option.id}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => {
                        onSelectModel(option.id);
                        setDropdownOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className={`flex w-full items-start justify-between gap-3 rounded-xl px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-zinc-800 text-zinc-100'
                          : isSelected
                            ? 'bg-zinc-800/60 text-zinc-100'
                            : 'text-zinc-300 hover:bg-zinc-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium leading-snug truncate">
                            {option.displayName}
                          </span>
                          {sizeLabel && (
                            <span className="shrink-0 rounded-md bg-zinc-800 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                              {sizeLabel}
                            </span>
                          )}
                        </div>
                        {option.id !== option.displayName && (
                          <div className="mt-0.5 font-mono text-[11px] text-zinc-400 truncate">
                            {option.id}
                          </div>
                        )}
                        {option.description && (
                          <div className="mt-1 text-xs text-zinc-500 line-clamp-2">
                            {option.description}
                          </div>
                        )}
                      </div>
                      {isSelected && (
                        <Check
                          className={`h-4 w-4 shrink-0 mt-0.5 ${
                            provider === 'ollama'
                              ? 'text-emerald-400'
                              : 'text-blue-400'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={onToggleReasoning}
          aria-pressed={reasoningEnabled}
          aria-keyshortcuts="Alt+G"
          aria-label={`Reasoning ${reasoningEnabled ? 'ON' : 'OFF'}`}
          title={`Reasoning ${reasoningEnabled ? 'ON' : 'OFF'} — toggle with Alt+G`}
          className={`flex shrink-0 items-center gap-1 rounded-xl border px-2 py-1.5 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:cursor-not-allowed disabled:opacity-50 sm:gap-1.5 sm:px-2.5 sm:text-xs ${
            reasoningEnabled
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              : 'border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-200'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Reasoning</span>
          <span>{reasoningEnabled ? 'ON' : 'OFF'}</span>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onToggleWebSearch}
          aria-pressed={webSearchEnabled}
          aria-keyshortcuts="Alt+W"
          aria-label={`Web Search ${webSearchEnabled ? 'ON' : 'OFF'}`}
          title={
            tavilyConfigured
              ? 'Web Search (Powered by Tavily) — Alt+W'
              : 'Web Search requires a Tavily API Key — click to configure'
          }
          className={`flex shrink-0 items-center gap-1 rounded-xl border px-2 py-1.5 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50 sm:gap-1.5 sm:px-2.5 sm:text-xs ${
            webSearchEnabled
              ? 'border-blue-500/40 bg-blue-500/15 text-blue-300'
              : 'border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-200'
          }`}
        >
          <Globe className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Web Search</span>
          <span>{webSearchEnabled ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/90 text-zinc-400 transition-colors hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          title="Toggle theme (Alt+T)"
          aria-label="Toggle dark or light theme"
          aria-keyshortcuts="Alt+T"
        >
          <Sun className="hidden h-4 w-4 dark:block" />
          <Moon className="h-4 w-4 dark:hidden" />
        </button>

        <div className="relative" ref={controlsRef}>
          <button
            type="button"
            onClick={() => setControlsOpen((open) => !open)}
            aria-expanded={controlsOpen}
            aria-haspopup="menu"
            aria-label="Chat and system controls"
            title="Chat and system controls"
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/90 text-zinc-400 transition-colors hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Settings2 className="h-4 w-4" />
            {controlsActive && (
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-blue-400 ring-2 ring-zinc-900" />
            )}
          </button>

          {controlsOpen && (
            <div
              role="menu"
              aria-label="Chat and system controls"
              className="absolute right-0 top-11 z-30 w-[min(22rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 p-1.5 shadow-2xl shadow-black/40"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setControlsOpen(false);
                  onOpenCustomInstruction();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-keyshortcuts="Alt+I"
              >
                <Sparkles className="h-4 w-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1 text-sm text-zinc-200">
                  Custom Instruction
                </span>
                {hasCustomInstruction && (
                  <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-300">
                    {customInstructionLocked ? 'Locked' : 'Active'}
                  </span>
                )}
                <kbd className="shrink-0 rounded border border-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                  Alt + I
                </kbd>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setControlsOpen(false);
                  onOpenModelParameters();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-keyshortcuts="Alt+P"
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1 text-sm text-zinc-200">
                  Model Parameters
                </span>
                <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                  Temp {temperature.toFixed(1)}
                </span>
                <kbd className="shrink-0 rounded border border-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                  Alt + P
                </kbd>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setControlsOpen(false);
                  onOpenMemoryModal();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                aria-keyshortcuts="Alt+Y"
              >
                <Brain className="h-4 w-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1 text-sm text-zinc-200">
                  Persistent Memory
                </span>
                <span className="min-w-5 rounded-full bg-blue-600 px-1.5 py-0.5 text-center text-[10px] font-semibold text-white">
                  {memoryCount > 99 ? '99+' : memoryCount}
                </span>
                <kbd className="shrink-0 rounded border border-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                  Alt Y
                </kbd>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setControlsOpen(false);
                  onOpenSettings();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <Settings2 className="h-4 w-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1 text-sm text-zinc-200">
                  Settings
                </span>
              </button>

              <div className="my-1.5 border-t border-zinc-800" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setControlsOpen(false);
                  onOpenApiKeyModal();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <KeyRound className="h-4 w-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">
                  API Keys (Gemini &amp; Tavily)
                </span>
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    geminiReady && tavilyConfigured
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                  }`}
                  aria-label={
                    geminiReady && tavilyConfigured
                      ? 'Gemini and Tavily keys configured'
                      : 'Gemini or Tavily key needs configuration'
                  }
                />
              </button>

              {provider === 'ollama' && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setControlsOpen(false);
                    onOpenOllamaSettings();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Settings2 className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">
                    Ollama Server URL
                  </span>
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isLoadingModels
                        ? 'animate-pulse bg-zinc-400'
                        : ollamaConnected
                          ? 'bg-emerald-400'
                          : 'bg-red-400'
                    }`}
                    aria-label={
                      isLoadingModels
                        ? 'Checking connection'
                        : ollamaConnected
                          ? 'Ollama connected'
                          : 'Ollama disconnected'
                    }
                  />
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setControlsOpen(false);
                  onOpenShortcutsModal();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <Keyboard className="h-4 w-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1 text-sm text-zinc-200">
                  Keyboard Shortcuts
                </span>
                <kbd className="shrink-0 rounded border border-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                  Ctrl + /
                </kbd>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
