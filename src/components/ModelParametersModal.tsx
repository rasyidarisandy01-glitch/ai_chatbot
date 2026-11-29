'use client';

import { useEffect, useState } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  CONTEXT_WINDOW_RANGE,
  DEFAULT_MODEL_PARAMETERS,
  MAX_TOKENS_RANGE,
  MODEL_PARAMETER_PRESETS,
  TEMPERATURE_RANGE,
  TOP_P_RANGE,
  modelParametersEqual,
  roundToStep,
} from '@/lib/modelParameters';
import type { ModelParameters } from '@/types/chat';

interface ModelParametersModalProps {
  isOpen: boolean;
  parameters: ModelParameters;
  error?: string | null;
  onClose: () => void;
  onChange: (parameters: ModelParameters) => void;
  onSaveAsDefault: (parameters: ModelParameters) => void;
  onResetToDefaults: () => void;
}

export function ModelParametersModal({
  isOpen,
  parameters,
  error,
  onClose,
  onChange,
  onSaveAsDefault,
  onResetToDefaults,
}: ModelParametersModalProps) {
  const [contextDraft, setContextDraft] = useState<number>(
    typeof parameters.contextWindow === 'number' ? parameters.contextWindow : 20
  );

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isDefault = modelParametersEqual(parameters, DEFAULT_MODEL_PARAMETERS);
  const contextIsAll = parameters.contextWindow === 'all';
  const contextSliderValue =
    parameters.contextWindow === 'all' ? contextDraft : parameters.contextWindow;

  function applyPreset(temperature: number, topP: number) {
    onChange({ ...parameters, temperature, topP });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="model-parameters-title"
    >
      <div
        className="flex max-h-[min(90vh,720px)] w-full max-w-lg flex-col rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-5 w-5 text-blue-400" />
            <h2
              id="model-parameters-title"
              className="text-base font-semibold text-zinc-100"
            >
              Model Parameters
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <p className="text-xs text-zinc-400 leading-relaxed">
            Applies to Cloud (Gemini) and Local (Ollama) in this conversation.
          </p>
          <div className="inline-flex rounded-full border border-blue-500/25 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-300">
            Editing settings for current conversation only
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </p>
          )}

          <div>
            <span className="block text-xs font-medium text-zinc-300 mb-2">
              Quick Presets
            </span>
            <div className="flex flex-wrap gap-2">
              {MODEL_PARAMETER_PRESETS.map((preset) => {
                const isActive =
                  parameters.temperature === preset.temperature &&
                  parameters.topP === preset.topP;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.temperature, preset.topP)}
                    title={`Temperature ${preset.temperature} · Top P ${preset.topP}`}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'border-blue-500/60 bg-blue-500/15 text-blue-300'
                        : 'border-zinc-700/80 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    {preset.label}
                    {preset.id === 'balanced' && (
                      <span className="ml-1.5 text-[10px] uppercase tracking-wide text-zinc-500">
                        Default
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <ParameterSlider
            id="param-temperature"
            label="Temperature"
            description="Controls randomness vs. determinism."
            min={TEMPERATURE_RANGE.min}
            max={TEMPERATURE_RANGE.max}
            step={TEMPERATURE_RANGE.step}
            value={parameters.temperature}
            display={parameters.temperature.toFixed(1)}
            onChange={(value) =>
              onChange({
                ...parameters,
                temperature: roundToStep(value, TEMPERATURE_RANGE.step),
              })
            }
          />

          <ParameterSlider
            id="param-top-p"
            label="Top P"
            description="Limits sampling to the most likely tokens."
            min={TOP_P_RANGE.min}
            max={TOP_P_RANGE.max}
            step={TOP_P_RANGE.step}
            value={parameters.topP}
            display={parameters.topP.toFixed(2)}
            onChange={(value) =>
              onChange({
                ...parameters,
                topP: roundToStep(value, TOP_P_RANGE.step),
              })
            }
          />

          <ParameterSlider
            id="param-max-tokens"
            label="Max tokens"
            description="Caps how long the model's reply can be."
            min={MAX_TOKENS_RANGE.min}
            max={MAX_TOKENS_RANGE.max}
            step={MAX_TOKENS_RANGE.step}
            value={parameters.maxTokens}
            display={parameters.maxTokens.toLocaleString()}
            onChange={(value) =>
              onChange({
                ...parameters,
                maxTokens: roundToStep(value, MAX_TOKENS_RANGE.step),
              })
            }
          />

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="param-context-window"
                className="text-sm font-medium text-zinc-100"
              >
                Context window
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (contextIsAll) {
                      onChange({ ...parameters, contextWindow: contextDraft });
                    } else {
                      setContextDraft(contextSliderValue);
                      onChange({ ...parameters, contextWindow: 'all' });
                    }
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    contextIsAll
                      ? 'border-blue-500/60 bg-blue-500/15 text-blue-300'
                      : 'border-zinc-700/80 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800'
                  }`}
                  aria-pressed={contextIsAll}
                >
                  All
                </button>
                <span className="min-w-12 rounded-md bg-zinc-800 px-2 py-0.5 text-center font-mono text-xs text-zinc-200 tabular-nums">
                  {contextIsAll ? 'All' : parameters.contextWindow}
                </span>
              </div>
            </div>
            <input
              id="param-context-window"
              type="range"
              min={CONTEXT_WINDOW_RANGE.min}
              max={CONTEXT_WINDOW_RANGE.max}
              step={CONTEXT_WINDOW_RANGE.step}
              value={contextSliderValue}
              disabled={contextIsAll}
              onChange={(e) => {
                const next = roundToStep(
                  Number(e.target.value),
                  CONTEXT_WINDOW_RANGE.step
                );
                setContextDraft(next);
                onChange({ ...parameters, contextWindow: next });
              }}
              aria-valuemin={CONTEXT_WINDOW_RANGE.min}
              aria-valuemax={CONTEXT_WINDOW_RANGE.max}
              aria-valuenow={contextSliderValue}
              aria-valuetext={
                contextIsAll ? 'All messages' : `${contextSliderValue} messages`
              }
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            />
            <p className="text-xs text-zinc-500">
              Recent messages sent with each request, to limit tokens and local RAM.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 bg-zinc-950/50 px-5 py-3.5">
          <button
            type="button"
            onClick={onResetToDefaults}
            disabled={isDefault}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Defaults
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSaveAsDefault(parameters)}
              className="rounded-xl border border-zinc-700 px-3 py-2 text-xs font-medium text-blue-300 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
            >
              Save as Default for New Chats
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ParameterSlider({
  id,
  label,
  description,
  min,
  max,
  step,
  value,
  display,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  min: number;
  max: number;
  step: number;
  value: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-zinc-100">
          {label}
        </label>
        <span className="min-w-12 rounded-md bg-zinc-800 px-2 py-0.5 text-center font-mono text-xs text-zinc-200 tabular-nums">
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={display}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-blue-500"
      />
      <p className="text-xs text-zinc-500">{description}</p>
    </div>
  );
}
