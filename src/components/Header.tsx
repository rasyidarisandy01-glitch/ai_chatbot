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
  reasoningEnabled: boolean;
  onToggleReasoning: () => void;
  customInstruction: string;
  onOpenCustomInstruction: () => void;
  hasCustomParameters: boolean;
  onOpenModelParameters: () => void;
  hasCustomApiKey: boolean;
  onOpenApiKeyModal: () => void;
  onOpenOllamaSettings: () => void;
  onOpenShortcutsModal: () => void;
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
  reasoningEnabled,
  onToggleReasoning,
  customInstruction,
  onOpenCustomInstruction,
  hasCustomParameters,
  onOpenModelParameters,
  hasCustomApiKey,
  onOpenApiKeyModal,
  onOpenOllamaSettings,
  onOpenShortcutsModal,
  memoryCount,
  onOpenMemoryModal,
  onToggleTheme,
  onToggleSidebar,
  disabled = false,
}: HeaderProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const currentModel = models.find((m) => m.id === selectedModel) ?? models[0];
  const hasCustomInstruction = customInstruction.trim() !== '';

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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

  const buttonLabel = isLoadingModels
    ? 'Loading models...'
    : currentModel
      ? currentModel.displayName
      : modelsError
        ? provider === 'ollama'
          ? 'Ollama offline'
          : 'No models available'
        : 'Select model';

  const ollamaConnected =
    provider === 'ollama' &&
    !isLoadingModels &&
    !modelsError &&
    models.length > 0;

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950/85 px-3 sm:px-5 backdrop-blur-md">
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer shrink-0"
          aria-label="Toggle sidebar"
          title="Toggle sidebar (Ctrl+B)"
        >
          <PanelLeft className="h-5 w-5" />
        </button>

        {/* Segmented Mode Toggle: Cloud (Gemini) | Local (Ollama) */}
        <div
          className="flex items-center rounded-xl border border-zinc-800 bg-zinc-900/90 p-0.5 shrink-0"
          role="group"
          aria-label="AI Provider Mode"
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeProvider('gemini')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer disabled:opacity-50 ${
              provider === 'gemini'
                ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
            title="Cloud (Gemini) — Alt+M to switch"
          >
            <Cloud className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Cloud (Gemini)</span>
            <span className="lg:hidden">Cloud</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeProvider('ollama')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-colors cursor-pointer disabled:opacity-50 ${
              provider === 'ollama'
                ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 shadow-xs'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
            title="Local (Ollama) — Alt+M to switch"
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Local (Ollama)</span>
            <span className="lg:hidden">Local</span>
          </button>
        </div>

        {/* Dynamic Model Selector Dropdown */}
        <div
          className="relative min-w-0"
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
            className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-2.5 sm:px-3 py-1.5 text-sm font-medium text-zinc-100 hover:bg-zinc-800 hover:border-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 transition-colors cursor-pointer max-w-full"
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
            <span className="truncate max-w-[110px] sm:max-w-[200px]">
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
              role="listbox"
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
                models.map((option, idx) => {
                  const isSelected =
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
                })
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
          className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:cursor-not-allowed disabled:opacity-50 ${
            reasoningEnabled
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              : 'border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-200'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Reasoning</span>
          <span>{reasoningEnabled ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Right Controls: Provider Settings, Parameters, Custom Instruction, Shortcuts */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {provider === 'gemini' ? (
          <button
            type="button"
            onClick={onOpenApiKeyModal}
            className="relative flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 px-2.5 sm:px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800 hover:border-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
            title="Configure Gemini API Key"
          >
            <KeyRound className="h-4 w-4 text-zinc-400" />
            <span className="hidden xl:inline">API Key</span>
            {hasCustomApiKey && (
              <span
                className="h-2 w-2 rounded-full bg-emerald-400"
                title="Using custom browser API key"
              />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenOllamaSettings}
            className="relative flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 px-2.5 sm:px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800 hover:border-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-colors cursor-pointer"
            title={
              ollamaConnected
                ? 'Ollama connected — click to configure URL'
                : 'Ollama offline — click to configure URL'
            }
          >
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                isLoadingModels
                  ? 'bg-zinc-400 animate-pulse'
                  : ollamaConnected
                    ? 'bg-emerald-400'
                    : 'bg-amber-400'
              }`}
            />
            <Settings2 className="h-4 w-4 text-zinc-400" />
            <span className="hidden xl:inline">Ollama URL</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenModelParameters}
          className="relative flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 px-2.5 sm:px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800 hover:border-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
          title="Model parameters (Alt+P)"
          aria-keyshortcuts="Alt+P"
        >
          <SlidersHorizontal className="h-4 w-4 text-zinc-400" />
          <span className="hidden xl:inline">Parameters</span>
          {hasCustomParameters && (
            <span
              className="h-2 w-2 rounded-full bg-blue-400"
              title="Custom model parameters active"
            />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenCustomInstruction}
          className="relative flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 px-2.5 sm:px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800 hover:border-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
          title="Configure Custom Instruction (Alt+I)"
          aria-label="Custom Instruction"
          aria-keyshortcuts="Alt+I"
        >
          <Sparkles className="h-4 w-4 text-zinc-400" />
          <span className="hidden xl:inline">Custom Instruction</span>
          <span className="xl:hidden">Custom</span>
          {hasCustomInstruction && (
            <span
              className="h-2 w-2 rounded-full bg-blue-400"
              title="Custom instruction active"
            />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenShortcutsModal}
          className="flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/90 p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 hover:border-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
          title="Shortcuts: Ctrl+/"
          aria-label="Keyboard shortcuts"
        >
          <Keyboard className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onOpenMemoryModal}
          className="relative flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/90 p-2 text-zinc-400 transition-colors hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          title={`Persistent memory${memoryCount ? ` (${memoryCount})` : ''} — Alt+Y`}
          aria-label={`Persistent memory, ${memoryCount} saved ${memoryCount === 1 ? 'memory' : 'memories'}`}
          aria-keyshortcuts="Alt+Y"
        >
          <Brain className="h-4 w-4" />
          {memoryCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full border border-zinc-950 bg-blue-600 px-1 text-[9px] font-semibold leading-none text-white">
              {memoryCount > 99 ? '99+' : memoryCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/90 p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 hover:border-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
          title="Toggle theme (Alt+T)"
          aria-label="Toggle dark or light theme"
          aria-keyshortcuts="Alt+T"
        >
          <Sun className="hidden h-4 w-4 dark:block" />
          <Moon className="h-4 w-4 dark:hidden" />
        </button>
      </div>
    </header>
  );
}
