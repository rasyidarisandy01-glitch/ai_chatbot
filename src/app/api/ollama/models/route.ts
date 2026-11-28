import { NextRequest, NextResponse } from 'next/server';
import {
  isOllamaConnectionError,
  ollamaOfflineResponse,
  resolveOllamaUrl,
} from '@/lib/ollama';
import type { ModelOption } from '@/types/chat';

interface OllamaTagModel {
  name?: string;
  size?: number;
}

interface OllamaTagsResponse {
  models?: OllamaTagModel[];
}

export async function GET(req: NextRequest) {
  const ollamaUrl = resolveOllamaUrl(req);
  if (!ollamaUrl) {
    return NextResponse.json(
      { error: 'Invalid Ollama Base URL. Must be a valid http:// or https:// URL.' },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(`${ollamaUrl}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          error: `Ollama server at ${ollamaUrl} returned status ${response.status}.`,
        },
        { status: 503 }
      );
    }

    const data = (await response.json()) as OllamaTagsResponse;
    const rawModels = Array.isArray(data.models) ? data.models : [];

    const models: ModelOption[] = rawModels
      .filter((m) => typeof m.name === 'string' && m.name.trim().length > 0)
      .map((m) => {
        const name = m.name!.trim();
        return {
          id: name,
          displayName: name,
          description: '',
          ...(typeof m.size === 'number' ? { size: m.size } : {}),
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName));

    return NextResponse.json(models, { status: 200 });
  } catch (error) {
    if (isOllamaConnectionError(error)) {
      return ollamaOfflineResponse(ollamaUrl);
    }
    const message =
      error instanceof Error
        ? error.message
        : 'Unexpected error communicating with Ollama.';
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
