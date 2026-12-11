import { PDFParse } from 'pdf-parse';
import { stripBase64Prefix } from '@/lib/attachments';
import { buildFinalSystemPrompt, VOICE_CALL_SYSTEM_INSTRUCTION } from '@/lib/corePrompt';
import { normalizeModelParameters, sliceMessagesForContext } from '@/lib/modelParameters';
import { buildLiveWebSearchContext } from '@/lib/webSearch';
import type { ModelOption, ModelParameters } from '@/types/chat';

export type OllamaClientErrorKind =
  | 'invalid-url'
  | 'cors'
  | 'unreachable'
  | 'network'
  | 'http'
  | 'invalid-response'
  | 'server';

export class OllamaClientError extends Error {
  constructor(
    message: string,
    readonly kind: OllamaClientErrorKind,
    readonly status?: number
  ) {
    super(message);
    this.name = 'OllamaClientError';
  }
}

interface OllamaModelDetails {
  format?: string;
  family?: string;
  families?: string[];
  parameter_size?: string;
  quantization_level?: string;
}

interface OllamaTagModel {
  name?: string;
  size?: number;
  details?: OllamaModelDetails;
}

interface OllamaAttachment {
  name: string;
  mimeType: string;
  kind?: 'image' | 'pdf' | 'text';
  data?: string;
  textContent?: string;
}

interface OllamaInputMessage {
  role: 'user' | 'model';
  text: string;
  attachments?: OllamaAttachment[];
}

export interface OllamaChatRequest {
  messages: OllamaInputMessage[];
  attachments?: OllamaAttachment[];
  contextSummary?: string;
  model: string;
  customInstruction?: string;
  memories?: unknown;
  memoryEnabled?: boolean;
  voiceCall?: boolean;
  reasoningEnabled?: boolean;
  searchResults?: unknown;
  searchDate?: string;
  parameters?: Partial<ModelParameters>;
}

interface OllamaSummaryMessage {
  role: 'user' | 'model';
  text: string;
  attachments?: {
    name?: string;
    mimeType?: string;
    kind?: string;
    textContent?: string;
  }[];
}

export interface OllamaSummaryRequest {
  previousSummary?: string;
  messages: OllamaSummaryMessage[];
  model: string;
}

interface OllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: string[];
}

interface OllamaStreamChunk {
  message?: {
    thinking?: string;
    content?: string;
  };
  error?: string;
  done?: boolean;
}

interface OllamaChatResponse {
  message?: { content?: string };
  error?: string;
}

export function cleanOllamaBaseUrl(baseUrl: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, '');
  try {
    const url = new URL(normalized);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error();
    }
    return normalized;
  } catch {
    throw new OllamaClientError(
      'Invalid Ollama Base URL. Use a valid http:// or https:// URL.',
      'invalid-url'
    );
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

async function networkError(baseUrl: string): Promise<OllamaClientError> {
  let kind: OllamaClientErrorKind = 'network';
  let message =
    `Could not connect to Ollama at ${baseUrl}. The server may be stopped, ` +
    'unreachable, or blocking this browser request.';
  try {
    const probe = await fetch(`${baseUrl}/api/tags`, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (probe.type === 'opaque') {
      kind = 'cors';
      message =
        `Ollama at ${baseUrl} is responding, but its CORS policy blocks this browser origin. ` +
        'Set OLLAMA_ORIGINS="*" and restart Ollama.';
    }
  } catch {
    kind = 'unreachable';
    message =
      `Ollama is unreachable at ${baseUrl}. Check that it is running and that the URL is correct. ` +
      'If Ollama is running, browser CORS may be blocking access; set OLLAMA_ORIGINS="*" and restart it.';
  }
  return new OllamaClientError(
    message,
    kind
  );
}

async function fetchOllama(
  baseUrl: string,
  path: string,
  init: RequestInit
): Promise<Response> {
  const normalizedUrl = cleanOllamaBaseUrl(baseUrl);
  try {
    return await fetch(`${normalizedUrl}${path}`, init);
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw await networkError(normalizedUrl);
  }
}

async function responseError(response: Response): Promise<OllamaClientError> {
  let message = `Ollama returned status ${response.status}.`;
  try {
    const data = (await response.json()) as { error?: string };
    if (typeof data.error === 'string' && data.error.trim()) {
      message = data.error;
    }
  } catch {
    // Keep the HTTP status message when Ollama does not return JSON.
  }
  return new OllamaClientError(message, 'http', response.status);
}

export async function fetchOllamaModelsClient(
  baseUrl: string,
  signal?: AbortSignal
): Promise<ModelOption[]> {
  const response = await fetchOllama(baseUrl, '/api/tags', {
    method: 'GET',
    signal: signal ?? AbortSignal.timeout(5000),
    cache: 'no-store',
  });
  if (!response.ok) throw await responseError(response);

  let data: { models?: OllamaTagModel[] };
  try {
    data = (await response.json()) as { models?: OllamaTagModel[] };
  } catch {
    throw new OllamaClientError(
      'Ollama returned an invalid model list.',
      'invalid-response'
    );
  }

  return (Array.isArray(data.models) ? data.models : [])
    .filter((model) => typeof model.name === 'string' && model.name.trim())
    .map((model) => {
      const details = model.details;
      const description = [
        details?.family,
        details?.families?.join(', '),
        details?.parameter_size,
        details?.quantization_level,
        details?.format,
      ]
        .filter((value): value is string => Boolean(value))
        .join(' · ');
      return {
        id: model.name!.trim(),
        displayName: model.name!.trim(),
        description,
        ...(typeof model.size === 'number' ? { size: model.size } : {}),
        ...(details?.parameter_size
          ? { parameterSize: details.parameter_size }
          : {}),
        ...(details?.quantization_level
          ? { quantizationLevel: details.quantization_level }
          : {}),
        ...(details?.family ? { family: details.family } : {}),
        ...(details?.families ? { families: details.families } : {}),
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(stripBase64Prefix(value));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function extractPdfText(
  dataUrl: string,
  filename: string
): Promise<string> {
  PDFParse.setWorker(
    new URL(
      '../../node_modules/pdf-parse/dist/pdf-parse/web/pdf.worker.mjs',
      import.meta.url
    ).toString()
  );
  const parser = new PDFParse({ data: base64ToBytes(dataUrl) });
  try {
    const result = await parser.getText();
    return result.text?.trim() || `[No extractable text found in ${filename}]`;
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function buildOllamaMessages(
  request: OllamaChatRequest
): Promise<OllamaMessage[]> {
  const parameters = normalizeModelParameters(request.parameters);
  const messages = sliceMessagesForContext(
    request.messages,
    parameters.contextWindow
  );
  const searchContext = buildLiveWebSearchContext(
    request.searchResults,
    request.searchDate
  );
  const ollamaMessages: OllamaMessage[] = [
    {
      role: 'system',
      content: [
        buildFinalSystemPrompt(
          request.customInstruction,
          request.memories,
          request.memoryEnabled,
          request.voiceCall ? VOICE_CALL_SYSTEM_INSTRUCTION : undefined
        ),
        request.contextSummary?.trim()
          ? `[Earlier Conversation Summary]:\n${request.contextSummary.trim()}`
          : '',
        searchContext,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ];

  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    const textBlocks: string[] = [];
    const images: string[] = [];
    const attachments = [
      ...(Array.isArray(message.attachments) ? message.attachments : []),
      ...(index === messages.length - 1 && Array.isArray(request.attachments)
        ? request.attachments
        : []),
    ];

    for (const attachment of attachments) {
      const isText =
        attachment.kind === 'text' ||
        (typeof attachment.textContent === 'string' && !attachment.data);
      const isPdf =
        attachment.kind === 'pdf' ||
        attachment.mimeType === 'application/pdf';
      const isImage =
        attachment.kind === 'image' ||
        attachment.mimeType?.startsWith('image/');

      if (isText && typeof attachment.textContent === 'string') {
        textBlocks.push(`--- File: ${attachment.name} ---\n${attachment.textContent}`);
      } else if (isPdf && attachment.data) {
        try {
          const pdfText = await extractPdfText(attachment.data, attachment.name);
          textBlocks.push(`--- PDF: ${attachment.name} ---\n${pdfText}`);
        } catch {
          textBlocks.push(
            `--- PDF: ${attachment.name} ---\n[Failed to extract text from PDF]`
          );
        }
      } else if (isImage && attachment.data) {
        images.push(stripBase64Prefix(attachment.data));
      }
    }

    const rawText = typeof message.text === 'string' ? message.text : '';
    if (rawText.trim()) textBlocks.push(rawText);
    const content = textBlocks.join('\n\n');
    if (!content.trim() && images.length === 0) continue;

    ollamaMessages.push({
      role: message.role === 'model' ? 'assistant' : 'user',
      content,
      ...(images.length ? { images } : {}),
    });
  }

  if (ollamaMessages.length === 1) {
    throw new OllamaClientError(
      'Messages must contain at least one non-empty text or attachment entry.',
      'invalid-response'
    );
  }
  return ollamaMessages;
}

export async function streamOllamaChatClient(
  baseUrl: string,
  request: OllamaChatRequest,
  signal: AbortSignal
): Promise<ReadableStream<Uint8Array>> {
  if (!request.model.trim()) {
    throw new OllamaClientError('A valid Ollama model must be selected.', 'invalid-response');
  }
  if (!Array.isArray(request.messages) || request.messages.length === 0) {
    throw new OllamaClientError(
      'Request must include a non-empty messages array.',
      'invalid-response'
    );
  }

  const parameters = normalizeModelParameters(request.parameters);
  const messages = await buildOllamaMessages(request);
  const response = await fetchOllama(baseUrl, '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model: request.model.trim(),
      messages,
      stream: true,
      think: request.reasoningEnabled === true,
      options: {
        temperature: parameters.temperature,
        top_p: parameters.topP,
        num_predict: parameters.maxTokens,
        ...(request.reasoningEnabled
          ? { num_ctx: Math.max(8192, parameters.maxTokens * 2) }
          : {}),
      },
    }),
  });
  if (!response.ok) throw await responseError(response);
  if (!response.body) {
    throw new OllamaClientError(
      'Ollama returned an empty response stream.',
      'invalid-response'
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = '';
      let thinkingOpen = false;
      const processLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let chunk: OllamaStreamChunk;
        try {
          chunk = JSON.parse(trimmed) as OllamaStreamChunk;
        } catch {
          return;
        }
        if (chunk.error) {
          throw new OllamaClientError(chunk.error, 'server');
        }
        const thinking =
          request.reasoningEnabled === true ? chunk.message?.thinking : '';
        if (thinking) {
          if (!thinkingOpen) {
            controller.enqueue(encoder.encode('<think>'));
            thinkingOpen = true;
          }
          controller.enqueue(encoder.encode(thinking));
        }
        const content = chunk.message?.content;
        if (content) {
          if (thinkingOpen) {
            controller.enqueue(encoder.encode('</think>'));
            thinkingOpen = false;
          }
          controller.enqueue(encoder.encode(content));
        }
        if (chunk.done && thinkingOpen) {
          controller.enqueue(encoder.encode('</think>'));
          thinkingOpen = false;
        }
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) processLine(line);
        }
        buffer += decoder.decode();
        if (buffer.trim()) processLine(buffer);
        if (thinkingOpen) controller.enqueue(encoder.encode('</think>'));
        controller.close();
      } catch (error) {
        controller.error(error);
        await reader.cancel(error).catch(() => {});
      } finally {
        reader.releaseLock();
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

function cleanMessageText(text: string): string {
  return text
    .slice(0, 12000)
    .replace(/data:[^;\s]+;base64,[A-Za-z0-9+/=]+/g, '[base64 attachment omitted]')
    .replace(/```[^\n]*\n[\s\S]{2500,}?```/g, '[large generated file/code block omitted]')
    .slice(0, 2000);
}

function cleanSummaryMessages(messages: OllamaSummaryMessage[]): string {
  return messages
    .slice(-60)
    .map((message) => {
      const role = message.role === 'model' ? 'Assistant' : 'User';
      const text = cleanMessageText(message.text);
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

function createSummaryPrompt(request: OllamaSummaryRequest): string {
  return [
    'Update the running conversation summary using the new older messages below.',
    'Preserve useful context without inventing facts. Merge new information with the prior summary, resolve outdated decisions when the conversation clearly changes them, and keep it concise.',
    'Return only these four headings and their concise contents:',
    '## Primary Goal & User Intent',
    '## Key Facts, Preferences & Decisions',
    '## Technical / File / Code Context',
    '## Current State & Open Questions',
    request.previousSummary?.trim()
      ? `Previous summary:\n${request.previousSummary.trim()}`
      : 'Previous summary: none.',
    `Newly aged-out messages:\n${cleanSummaryMessages(request.messages)}`,
  ].join('\n\n');
}

export async function summarizeOllamaClient(
  baseUrl: string,
  request: OllamaSummaryRequest,
  signal?: AbortSignal
): Promise<string> {
  if (!request.model.trim()) {
    throw new OllamaClientError(
      'A model is required to summarize this conversation.',
      'invalid-response'
    );
  }
  const response = await fetchOllama(baseUrl, '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model: request.model,
      messages: [{ role: 'user', content: createSummaryPrompt(request) }],
      stream: false,
      options: { temperature: 0.2, num_predict: 1200 },
    }),
  });
  if (!response.ok) throw await responseError(response);

  let result: OllamaChatResponse;
  try {
    result = (await response.json()) as OllamaChatResponse;
  } catch {
    throw new OllamaClientError(
      'Ollama returned an invalid conversation summary response.',
      'invalid-response'
    );
  }
  const summary = result.message?.content?.trim();
  if (!summary) {
    throw new OllamaClientError(
      result.error || 'Ollama returned an empty conversation summary.',
      'invalid-response'
    );
  }
  return summary;
}

export function getOllamaNetworkErrorMessage(error: unknown): string | null {
  if (
    error instanceof OllamaClientError &&
    ['cors', 'network', 'unreachable'].includes(error.kind)
  ) {
    return error.message;
  }
  if (
    error instanceof TypeError &&
    /failed to fetch|networkerror/i.test(error.message)
  ) {
    return 'Could not connect to Ollama. Check that it is running and that OLLAMA_ORIGINS="*" is enabled for browser access.';
  }
  return null;
}
