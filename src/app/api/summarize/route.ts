import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import {
  getGeminiErrorStatusAndMessage,
  resolveGeminiApiKey,
} from '@/lib/gemini';
import { isOllamaConnectionError, resolveOllamaUrl } from '@/lib/ollama';

interface SummaryMessage {
  role: 'user' | 'model';
  text: string;
  attachments?: {
    name?: string;
    mimeType?: string;
    kind?: string;
    textContent?: string;
  }[];
}

interface SummarizeRequestBody {
  previousSummary?: string;
  messages?: SummaryMessage[];
  provider?: 'cloud' | 'local' | 'gemini' | 'ollama';
  model?: string;
  apiKey?: string;
  ollamaUrl?: string;
}

function cleanMessageText(text: string): string {
  return text
    .slice(0, 12000)
    .replace(/data:[^;\s]+;base64,[A-Za-z0-9+/=]+/g, '[base64 attachment omitted]')
    .replace(/```[^\n]*\n[\s\S]{2500,}?```/g, '[large generated file/code block omitted]')
    .slice(0, 2000);
}

function cleanMessages(messages: SummaryMessage[]): string {
  return messages
    .slice(-60)
    .map((message) => {
      const role = message.role === 'model' ? 'Assistant' : 'User';
      const text = typeof message.text === 'string'
        ? cleanMessageText(message.text)
        : '';
      const attachments = (message.attachments ?? [])
        .map((attachment) => {
          const description = typeof attachment.textContent === 'string'
            ? `; text: ${cleanMessageText(attachment.textContent).slice(0, 1000)}`
            : '';
          return `[Attachment: ${attachment.name ?? 'unnamed'} (${attachment.mimeType ?? attachment.kind ?? 'file'})${description}]`;
        })
        .join(' ');
      return `${role}: ${text}${attachments ? ` ${attachments}` : ''}`;
    })
    .join('\n\n')
    .slice(-40000);
}

function validOllamaUrl(value: string | undefined, request: NextRequest): string | null {
  if (!value?.trim()) return resolveOllamaUrl(request);
  try {
    const url = new URL(value.trim().replace(/\/+$/, ''));
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.toString().replace(/\/+$/, '')
      : null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  let body: SummarizeRequestBody;
  try {
    body = (await request.json()) as SummarizeRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json({ error: 'A non-empty messages array is required.' }, { status: 400 });
  }
  if (body.messages.some(
    (message) =>
      !message ||
      typeof message !== 'object' ||
      (message.role !== 'user' && message.role !== 'model') ||
      typeof message.text !== 'string' ||
      (message.attachments !== undefined &&
        (!Array.isArray(message.attachments) ||
          message.attachments.some(
            (attachment) =>
              !attachment || typeof attachment !== 'object'
          )))
  )) {
    return NextResponse.json({ error: 'Messages contain an invalid entry.' }, { status: 400 });
  }

  if (
    (body.previousSummary !== undefined &&
      typeof body.previousSummary !== 'string') ||
    (body.apiKey !== undefined && typeof body.apiKey !== 'string') ||
    (body.ollamaUrl !== undefined && typeof body.ollamaUrl !== 'string')
  ) {
    return NextResponse.json({ error: 'Optional summary settings have invalid values.' }, { status: 400 });
  }

  const provider = body.provider;
  const model = typeof body.model === 'string' ? body.model.trim() : '';
  if (!model) {
    return NextResponse.json({ error: 'A model is required to summarize this conversation.' }, { status: 400 });
  }

  const prompt = [
    'Update the running conversation summary using the new older messages below.',
    'Preserve useful context without inventing facts. Merge new information with the prior summary, resolve outdated decisions when the conversation clearly changes them, and keep it concise.',
    'Return only these four headings and their concise contents:',
    '## Primary Goal & User Intent',
    '## Key Facts, Preferences & Decisions',
    '## Technical / File / Code Context',
    '## Current State & Open Questions',
    body.previousSummary?.trim()
      ? `Previous summary:\n${body.previousSummary.trim()}`
      : 'Previous summary: none.',
    `Newly aged-out messages:\n${cleanMessages(body.messages)}`,
  ].join('\n\n');

  if (provider === 'cloud' || provider === 'gemini') {
    const apiKey = body.apiKey?.trim() || resolveGeminiApiKey(request);
    if (!apiKey) {
      return NextResponse.json({ error: 'No valid Gemini API key configured for summarization.' }, { status: 401 });
    }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { temperature: 0.2, maxOutputTokens: 1200, abortSignal: request.signal },
      });
      const summary = response.text?.trim();
      if (!summary) {
        return NextResponse.json({ error: 'Gemini returned an empty conversation summary.' }, { status: 502 });
      }
      return NextResponse.json({ summary });
    } catch (error) {
      const result = getGeminiErrorStatusAndMessage(error);
      return NextResponse.json({ error: result.message }, { status: result.status });
    }
  }

  if (provider === 'local' || provider === 'ollama') {
    const ollamaUrl = validOllamaUrl(body.ollamaUrl, request);
    if (!ollamaUrl) {
      return NextResponse.json({ error: 'Invalid Ollama Base URL.' }, { status: 400 });
    }
    try {
      const response = await fetch(`${ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: request.signal,
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          stream: false,
          options: { temperature: 0.2, num_predict: 1200 },
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        return NextResponse.json(
          { error: detail || `Ollama returned status ${response.status}.` },
          { status: response.status }
        );
      }
      const result = (await response.json()) as { message?: { content?: string }; error?: string };
      const summary = result.message?.content?.trim();
      if (!summary) {
        return NextResponse.json(
          { error: result.error || 'Ollama returned an empty conversation summary.' },
          { status: 502 }
        );
      }
      return NextResponse.json({ summary });
    } catch (error) {
      return NextResponse.json(
        { error: isOllamaConnectionError(error) ? 'Ollama is unavailable for conversation summarization.' : 'Failed to summarize the conversation with Ollama.' },
        { status: 503 }
      );
    }
  }

  return NextResponse.json({ error: 'Provider must be cloud or local.' }, { status: 400 });
}
