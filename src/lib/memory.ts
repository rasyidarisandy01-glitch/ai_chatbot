export const MEMORY_STORAGE_KEY = 'nyx_memories';
export const MEMORY_ENABLED_STORAGE_KEY = 'nyx_memory_enabled';

export interface MemoryItem {
  id: string;
  content: string;
  createdAt: number;
}

export interface ParsedMemoryResponse {
  text: string;
  memories: string[];
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function readStoredMemories(): MemoryItem[] {
  const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
  if (!raw) return [];

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];

  return parsed.flatMap((item): MemoryItem[] => {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.id !== 'string' ||
      typeof item.content !== 'string' ||
      typeof item.createdAt !== 'number'
    ) {
      return [];
    }
    const content = item.content.trim();
    return content
      ? [{ id: item.id, content, createdAt: item.createdAt }]
      : [];
  });
}

export function readMemoryEnabled(): boolean {
  return localStorage.getItem(MEMORY_ENABLED_STORAGE_KEY) !== 'false';
}

export function createMemoryItem(content: string): MemoryItem {
  return { id: createId(), content: content.trim(), createdAt: Date.now() };
}

export function buildMemorySystemInstruction(
  systemInstruction: string,
  memories: MemoryItem[],
  enabled: boolean
): string {
  if (!enabled) return systemInstruction;

  const memoryBlock =
    memories.length > 0
      ? `[Persistent User Memory - Always keep these facts in mind across conversations]:\n${memories
          .map((memory) => `- ${memory.content}`)
          .join('\n')}`
      : '';
  const saveInstruction =
    'If the user explicitly asks you to remember something (e.g., "remember that...", "ingat bahwa...") or shares an important permanent preference/fact about themselves, output a single tag <save_memory>concise fact</save_memory> at the very end of your response.';

  return [systemInstruction.trim(), memoryBlock, saveInstruction]
    .filter(Boolean)
    .join('\n\n');
}

export function parseMemoryResponse(
  response: string,
  streaming = false
): ParsedMemoryResponse {
  const memories: string[] = [];
  const text = response.replace(
    /<save_memory>([\s\S]*?)<\/save_memory>/gi,
    (_, content: string) => {
      const fact = content.trim();
      if (fact) memories.push(fact);
      return '';
    }
  );

  if (!streaming) {
    return { text, memories };
  }

  const lastOpening = text.toLowerCase().lastIndexOf('<save_memory>');
  const lastClosing = text.toLowerCase().lastIndexOf('</save_memory>');
  if (lastOpening > lastClosing) {
    return { text: text.slice(0, lastOpening), memories };
  }

  const lowerText = text.toLowerCase();
  const marker = '<save_memory>';
  const maxPrefixLength = Math.min(marker.length - 1, lowerText.length);
  for (let length = maxPrefixLength; length > 0; length -= 1) {
    if (lowerText.endsWith(marker.slice(0, length))) {
      return { text: text.slice(0, -length), memories };
    }
  }

  return { text, memories };
}

export function mergeMemories(
  current: MemoryItem[],
  additions: string[]
): MemoryItem[] {
  const next = [...current];
  const existing = new Set(current.map((memory) => memory.content.trim()));

  for (const addition of additions) {
    const content = addition.trim();
    if (!content || existing.has(content)) continue;
    next.push(createMemoryItem(content));
    existing.add(content);
  }

  return next;
}
