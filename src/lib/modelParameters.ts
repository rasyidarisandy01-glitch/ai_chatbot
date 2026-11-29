import type { ModelParameters } from '@/types/chat';

export const MODEL_PARAMS_STORAGE_KEY = 'nyx_default_model_params';
const LEGACY_MODEL_PARAMS_STORAGE_KEY = 'nyx_model_params';

export const TEMPERATURE_RANGE = { min: 0, max: 2, step: 0.1 } as const;
export const TOP_P_RANGE = { min: 0, max: 1, step: 0.05 } as const;
export const MAX_TOKENS_RANGE = { min: 256, max: 32768, step: 256 } as const;
export const CONTEXT_WINDOW_RANGE = { min: 2, max: 50, step: 1 } as const;

export const DEFAULT_MODEL_PARAMETERS: ModelParameters = {
  temperature: 0.7,
  topP: 0.95,
  maxTokens: 4096,
  contextWindow: 20,
};

export interface ModelParameterPreset {
  id: string;
  label: string;
  temperature: number;
  topP: number;
}

export const MODEL_PARAMETER_PRESETS: ModelParameterPreset[] = [
  { id: 'precise', label: 'Precise / Coding', temperature: 0.2, topP: 0.85 },
  { id: 'balanced', label: 'Balanced', temperature: 0.7, topP: 0.95 },
  { id: 'creative', label: 'Creative', temperature: 1.2, topP: 0.98 },
];

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) {
    return value;
  }
  const decimals = (step.toString().split('.')[1] ?? '').length;
  const rounded = Math.round(value / step) * step;
  return Number(rounded.toFixed(decimals));
}

export function normalizeContextWindow(value: unknown): number | 'all' {
  if (typeof value === 'string' && value.trim().toLowerCase() === 'all') {
    return 'all';
  }
  const n = clampNumber(
    value,
    CONTEXT_WINDOW_RANGE.min,
    CONTEXT_WINDOW_RANGE.max,
    DEFAULT_MODEL_PARAMETERS.contextWindow === 'all'
      ? CONTEXT_WINDOW_RANGE.min
      : DEFAULT_MODEL_PARAMETERS.contextWindow
  );
  return Math.round(n);
}

export function normalizeModelParameters(input: unknown): ModelParameters {
  const raw =
    input && typeof input === 'object'
      ? (input as Record<string, unknown>)
      : {};

  const temperature = roundTo(
    clampNumber(
      raw.temperature,
      TEMPERATURE_RANGE.min,
      TEMPERATURE_RANGE.max,
      DEFAULT_MODEL_PARAMETERS.temperature
    ),
    2
  );
  const topP = roundTo(
    clampNumber(
      raw.topP,
      TOP_P_RANGE.min,
      TOP_P_RANGE.max,
      DEFAULT_MODEL_PARAMETERS.topP
    ),
    2
  );
  const maxTokensRaw = clampNumber(
    raw.maxTokens,
    MAX_TOKENS_RANGE.min,
    MAX_TOKENS_RANGE.max,
    DEFAULT_MODEL_PARAMETERS.maxTokens
  );
  const maxTokens = Math.min(
    MAX_TOKENS_RANGE.max,
    Math.max(
      MAX_TOKENS_RANGE.min,
      Math.round(maxTokensRaw / MAX_TOKENS_RANGE.step) * MAX_TOKENS_RANGE.step
    )
  );

  return {
    temperature,
    topP,
    maxTokens,
    contextWindow: normalizeContextWindow(
      raw.contextWindow === undefined
        ? DEFAULT_MODEL_PARAMETERS.contextWindow
        : raw.contextWindow
    ),
  };
}

export function modelParametersEqual(
  a: ModelParameters,
  b: ModelParameters
): boolean {
  return (
    a.temperature === b.temperature &&
    a.topP === b.topP &&
    a.maxTokens === b.maxTokens &&
    a.contextWindow === b.contextWindow
  );
}

export function readStoredModelParameters(): ModelParameters {
  if (typeof window === 'undefined') return DEFAULT_MODEL_PARAMETERS;
  try {
    let raw = localStorage.getItem(MODEL_PARAMS_STORAGE_KEY);
    if (raw === null) {
      raw = localStorage.getItem(LEGACY_MODEL_PARAMS_STORAGE_KEY);
      if (raw !== null) {
        const migrated = normalizeModelParameters(JSON.parse(raw));
        localStorage.setItem(MODEL_PARAMS_STORAGE_KEY, JSON.stringify(migrated));
        localStorage.removeItem(LEGACY_MODEL_PARAMS_STORAGE_KEY);
        return migrated;
      }
    }
    if (!raw) return DEFAULT_MODEL_PARAMETERS;
    return normalizeModelParameters(JSON.parse(raw));
  } catch {
    return DEFAULT_MODEL_PARAMETERS;
  }
}

export function writeStoredModelParameters(params: ModelParameters): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(
      MODEL_PARAMS_STORAGE_KEY,
      JSON.stringify(normalizeModelParameters(params))
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Keep only the last `contextWindow` messages. The newest message is always
 * retained so the current user turn is never dropped.
 */
export function sliceMessagesForContext<T>(
  messages: T[],
  contextWindow: ModelParameters['contextWindow']
): T[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  if (contextWindow === 'all') return messages;

  const limit = normalizeContextWindow(contextWindow);
  if (limit === 'all' || messages.length <= limit) return messages;

  const latest = messages[messages.length - 1];
  const sliced = messages.slice(-limit);
  if (sliced[sliced.length - 1] === latest) return sliced;

  return [...messages.filter((message) => message !== latest).slice(-(limit - 1)), latest];
}
