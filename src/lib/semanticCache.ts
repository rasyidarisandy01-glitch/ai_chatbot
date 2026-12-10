import type { ProviderMode } from '@/types/chat';

export const SEMANTIC_CACHE_STORAGE_KEY = 'nyx_semantic_cache';
export const SEMANTIC_CACHE_LIMIT = 100;
export const SEMANTIC_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const SEMANTIC_CACHE_THRESHOLD = 0.86;

export interface SemanticCacheContext {
  provider: ProviderMode;
  customInstructions: string;
  hasAttachments: boolean;
  webSearch: boolean;
  isRerun: boolean;
  reasoningEnabled?: boolean;
}

export interface SemanticCacheEntry {
  id: string;
  normalizedPrompt: string;
  response: string;
  provider: ProviderMode;
  instructionHash: string;
  modelId: string;
  modelComplexity: 'light' | 'heavy';
  actions?: string[];
  createdAt: number;
  lastUsedAt: number;
}

export interface SemanticCacheMatch {
  entry: SemanticCacheEntry;
  similarityScore: number;
}

const FILLER_WORDS = new Set([
  'a', 'an', 'and', 'are', 'can', 'could', 'do', 'i', 'me', 'my',
  'please', 'the', 'to', 'would', 'you', 'your', 'aku', 'bisa', 'dan',
  'di', 'dong', 'ini', 'itu', 'kah', 'kamu', 'ke', 'lah', 'mohon',
  'nih', 'saja', 'saya', 'sih', 'tolong', 'untuk', 'ya', 'yang',
]);

const CANONICAL_WORDS: Record<string, string> = {
  'buat': 'create',
  'buatkan': 'create',
  'bikin': 'create',
  'create': 'create',
  'generate': 'create',
  'make': 'create',
  'carikan': 'find',
  'cari': 'find',
  'find': 'find',
  'look': 'find',
  'search': 'find',
  'situs': 'website',
  'site': 'website',
  'web': 'website',
  'website': 'website',
  'jelaskan': 'explain',
  'terangkan': 'explain',
  'explain': 'explain',
  'perbaiki': 'fix',
  'benahi': 'fix',
  'debug': 'fix',
  'fix': 'fix',
  'error': 'error',
  'masalah': 'problem',
  'problem': 'problem',
  'issue': 'problem',
  'ringkas': 'summarize',
  'summarize': 'summarize',
  'summary': 'summarize',
  'translate': 'translate',
  'terjemahkan': 'translate',
  'terjemahin': 'translate',
  'convert': 'convert',
  'ubah': 'convert',
  'what': 'what',
  'apa': 'what',
  'who': 'who',
  'siapa': 'who',
  'arti': 'meaning',
  'artinya': 'meaning',
  'meaning': 'meaning',
  'how': 'how',
  'bagaimana': 'how',
  'simple': 'simple',
  'sederhana': 'simple',
};

function hashInstruction(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function normalizeSemanticPrompt(prompt: string): string {
  const words = prompt
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => !FILLER_WORDS.has(word))
    .map((word) => CANONICAL_WORDS[word] ?? word)
    .filter((word, index, list) => index === 0 || word !== list[index - 1]);
  return words.join(' ');
}

function readCache(now: number): SemanticCacheEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SEMANTIC_CACHE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const entries = parsed.filter(isSemanticCacheEntry);
    const fresh = entries
      .filter((entry) => now - entry.createdAt < SEMANTIC_CACHE_TTL_MS)
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
      .slice(0, SEMANTIC_CACHE_LIMIT);
    if (fresh.length !== entries.length) writeCache(fresh);
    return fresh;
  } catch {
    return [];
  }
}

function isSemanticCacheEntry(value: unknown): value is SemanticCacheEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<SemanticCacheEntry>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.normalizedPrompt === 'string' &&
    typeof entry.response === 'string' &&
    (entry.provider === 'gemini' || entry.provider === 'ollama') &&
    typeof entry.instructionHash === 'string' &&
    typeof entry.modelId === 'string' &&
    (entry.modelComplexity === 'light' || entry.modelComplexity === 'heavy') &&
    typeof entry.createdAt === 'number' &&
    typeof entry.lastUsedAt === 'number' &&
    (entry.actions === undefined ||
      (Array.isArray(entry.actions) &&
        entry.actions.every((action) => typeof action === 'string')))
  );
}

function writeCache(entries: SemanticCacheEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      SEMANTIC_CACHE_STORAGE_KEY,
      JSON.stringify(entries.slice(0, SEMANTIC_CACHE_LIMIT))
    );
  } catch {
    // Cache writes must never interfere with chat generation.
  }
}

function documentFeatures(normalized: string): Map<string, number> {
  const features = new Map<string, number>();
  const words = normalized.split(/\s+/).filter(Boolean);
  for (const word of words) {
    const feature = `w:${word}`;
    features.set(feature, (features.get(feature) ?? 0) + 1);
    const padded = `_${word}_`;
    for (let index = 0; index < padded.length - 1; index += 1) {
      const bigram = `c:${padded.slice(index, index + 2)}`;
      features.set(bigram, (features.get(bigram) ?? 0) + 0.3);
    }
  }
  return features;
}

function cosineSimilarity(query: string, documents: string[]): number[] {
  const featureDocuments = [query, ...documents].map(documentFeatures);
  const documentFrequency = new Map<string, number>();
  for (const features of featureDocuments) {
    for (const feature of features.keys()) {
      documentFrequency.set(feature, (documentFrequency.get(feature) ?? 0) + 1);
    }
  }
  const idf = (feature: string) =>
    Math.log(
      1 + (featureDocuments.length + 1) / (1 + (documentFrequency.get(feature) ?? 0))
    );
  const weighted = featureDocuments.map((features) => {
    const vector = new Map<string, number>();
    for (const [feature, termFrequency] of features) {
      vector.set(feature, termFrequency * idf(feature));
    }
    return vector;
  });
  const queryVector = weighted[0];
  const queryMagnitude = Math.sqrt(
    [...queryVector.values()].reduce((sum, value) => sum + value * value, 0)
  );
  return weighted.slice(1).map((vector) => {
    const magnitude = Math.sqrt(
      [...vector.values()].reduce((sum, value) => sum + value * value, 0)
    );
    if (!queryMagnitude || !magnitude) return 0;
    let dot = 0;
    for (const [feature, value] of queryVector) {
      dot += value * (vector.get(feature) ?? 0);
    }
    return dot / (queryMagnitude * magnitude);
  });
}

function cacheContextMatches(
  entry: SemanticCacheEntry,
  context: SemanticCacheContext
): boolean {
  return (
    !context.hasAttachments &&
    !context.webSearch &&
    !context.isRerun &&
    !context.reasoningEnabled &&
    entry.provider === context.provider &&
    entry.instructionHash === hashInstruction(context.customInstructions)
  );
}

export function findSemanticCacheMatch(
  prompt: string,
  context: SemanticCacheContext,
  now = Date.now()
): SemanticCacheMatch | null {
  if (
    context.hasAttachments ||
    context.webSearch ||
    context.isRerun ||
    context.reasoningEnabled
  ) {
    return null;
  }
  const normalizedPrompt = normalizeSemanticPrompt(prompt);
  if (!normalizedPrompt) return null;
  const allEntries = readCache(now);
  const entries = allEntries.filter((entry) =>
    cacheContextMatches(entry, context)
  );
  if (entries.length === 0) return null;
  const scores = cosineSimilarity(
    normalizedPrompt,
    entries.map((entry) => entry.normalizedPrompt)
  );
  let bestIndex = -1;
  let bestScore = 0;
  scores.forEach((score, index) => {
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  if (bestIndex < 0 || bestScore < SEMANTIC_CACHE_THRESHOLD) return null;

  const match = entries[bestIndex];
  const touched = { ...match, lastUsedAt: now };
  writeCache([
    touched,
    ...allEntries.filter((entry) => entry.id !== match.id),
  ]);
  return { entry: touched, similarityScore: bestScore };
}

export function saveSemanticCacheResponse(
  prompt: string,
  response: string,
  context: SemanticCacheContext,
  modelId: string,
  modelComplexity: 'light' | 'heavy',
  now = Date.now(),
  actions?: string[]
): void {
  if (
    !response.trim() ||
    response.length > 50000 ||
    context.hasAttachments ||
    context.webSearch ||
    context.isRerun ||
    context.reasoningEnabled
  ) {
    return;
  }
  const normalizedPrompt = normalizeSemanticPrompt(prompt);
  if (!normalizedPrompt) return;
  const entries = readCache(now);
  const instructionHash = hashInstruction(context.customInstructions);
  const reusableContext = entries.filter(
    (entry) =>
      entry.provider === context.provider &&
      entry.instructionHash === instructionHash
  );
  const scores = cosineSimilarity(
    normalizedPrompt,
    reusableContext.map((entry) => entry.normalizedPrompt)
  );
  const matchedIndex = scores.reduce(
    (bestIndex, score, index) =>
      score >= SEMANTIC_CACHE_THRESHOLD &&
      (bestIndex < 0 || score > scores[bestIndex])
        ? index
        : bestIndex,
    -1
  );
  const existing =
    matchedIndex >= 0 ? reusableContext[matchedIndex] : undefined;
  const replacement: SemanticCacheEntry = {
    id: existing?.id ?? `${now}-${Math.random().toString(36).slice(2, 8)}`,
    normalizedPrompt,
    response,
    provider: context.provider,
    instructionHash,
    modelId,
    modelComplexity,
    ...(actions && actions.length > 0 ? { actions } : {}),
    createdAt: now,
    lastUsedAt: now,
  };
  writeCache([
    replacement,
    ...entries.filter((entry) => entry.id !== replacement.id),
  ]);
}

export function getSemanticCacheCount(now = Date.now()): number {
  return readCache(now).length;
}

export function clearSemanticCache(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SEMANTIC_CACHE_STORAGE_KEY);
  } catch {
    // Clearing cache is best-effort when browser storage is unavailable.
  }
}
