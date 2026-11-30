import type { GroundingSource } from '@/types/chat';

export interface ParsedGroundingResponse {
  text: string;
  sources: GroundingSource[];
}

function normalizeSources(value: unknown): GroundingSource[] {
  if (!Array.isArray(value)) return [];

  const sources = new Map<string, GroundingSource>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as { title?: unknown; uri?: unknown };
    if (typeof candidate.uri !== 'string') continue;

    const uri = candidate.uri.trim();
    let url: URL;
    try {
      url = new URL(uri);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;

    const title =
      typeof candidate.title === 'string' && candidate.title.trim()
        ? candidate.title.trim()
        : url.hostname;
    if (!sources.has(uri)) sources.set(uri, { title, uri });
  }
  return [...sources.values()];
}

export function parseGroundingResponse(
  response: string,
  streaming = false
): ParsedGroundingResponse {
  const sources: GroundingSource[] = [];
  const text = response.replace(
    /<sources>([\s\S]*?)<\/sources>/gi,
    (_, payload: string) => {
      try {
        sources.push(...normalizeSources(JSON.parse(payload)));
      } catch {
        // Ignore malformed source metadata without exposing it in the chat.
      }
      return '';
    }
  );

  if (!streaming) {
    return {
      text,
      sources: normalizeSources(sources),
    };
  }

  const lowerText = text.toLowerCase();
  const lastOpening = lowerText.lastIndexOf('<sources>');
  const lastClosing = lowerText.lastIndexOf('</sources>');
  if (lastOpening > lastClosing) {
    return {
      text: text.slice(0, lastOpening),
      sources: normalizeSources(sources),
    };
  }

  const marker = '<sources>';
  const maxPrefixLength = Math.min(marker.length - 1, lowerText.length);
  for (let length = maxPrefixLength; length > 0; length -= 1) {
    if (lowerText.endsWith(marker.slice(0, length))) {
      return {
        text: text.slice(0, -length),
        sources: normalizeSources(sources),
      };
    }
  }

  return {
    text,
    sources: normalizeSources(sources),
  };
}
