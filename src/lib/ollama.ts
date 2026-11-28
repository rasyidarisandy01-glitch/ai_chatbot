import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_OLLAMA_URL } from '@/lib/constants';

export function resolveOllamaUrl(req: NextRequest): string | null {
  const raw = req.headers.get('x-ollama-url')?.trim() || DEFAULT_OLLAMA_URL;
  const normalized = raw.replace(/\/+$/, '');

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return normalized;
  } catch {
    return null;
  }
}

export function isOllamaConnectionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  const causeCode = (error as { cause?: { code?: string } })?.cause?.code;

  return (
    causeCode === 'ECONNREFUSED' ||
    causeCode === 'ENOTFOUND' ||
    causeCode === 'ETIMEDOUT' ||
    causeCode === 'ECONNRESET' ||
    error.name === 'TimeoutError' ||
    error.name === 'AbortError' ||
    msg.includes('fetch failed') ||
    msg.includes('econnrefused') ||
    msg.includes('network')
  );
}

export function ollamaOfflineResponse(ollamaUrl: string) {
  return NextResponse.json(
    {
      error: `Ollama not running or unreachable at ${ollamaUrl}. Start Ollama locally to load models.`,
    },
    { status: 503 }
  );
}
