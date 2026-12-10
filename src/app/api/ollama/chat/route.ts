import { NextRequest, NextResponse } from 'next/server';
import { PDFParse } from 'pdf-parse';
import { stripBase64Prefix } from '@/lib/attachments';
import {
  isOllamaConnectionError,
  ollamaOfflineResponse,
  resolveOllamaUrl,
} from '@/lib/ollama';
import {
  normalizeModelParameters,
  sliceMessagesForContext,
} from '@/lib/modelParameters';
import {
  buildFinalSystemPrompt,
  VOICE_CALL_SYSTEM_INSTRUCTION,
} from '@/lib/corePrompt';
import { buildLiveWebSearchContext } from '@/lib/webSearch';
import type { ModelParameters } from '@/types/chat';

interface IncomingAttachment {
  name: string;
  mimeType: string;
  kind?: 'image' | 'pdf' | 'text';
  data?: string;
  textContent?: string;
}

interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
  attachments?: IncomingAttachment[];
}

interface OllamaChatRequestBody {
  messages?: IncomingMessage[];
  attachments?: IncomingAttachment[];
  contextSummary?: string;
  model?: string;
  customInstruction?: string;
  memories?: unknown;
  memoryEnabled?: boolean;
  voiceCall?: boolean;
  reasoningEnabled?: boolean;
  searchResults?: unknown;
  searchDate?: string;
  parameters?: Partial<ModelParameters>;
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
}

async function extractPdfText(base64DataUrl: string, filename: string): Promise<string> {
  const base64 = stripBase64Prefix(base64DataUrl);
  const buffer = Buffer.from(base64, 'base64');
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    const text = result.text?.trim();
    return text || `[No extractable text found in ${filename}]`;
  } finally {
    await parser.destroy().catch(() => {});
  }
}

export async function POST(req: NextRequest) {
  const ollamaUrl = resolveOllamaUrl(req);
  if (!ollamaUrl) {
    return NextResponse.json(
      { error: 'Invalid Ollama Base URL. Must be a valid http:// or https:// URL.' },
      { status: 400 }
    );
  }

  let body: OllamaChatRequestBody;
  try {
    body = (await req.json()) as OllamaChatRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const {
    messages,
    attachments: topLevelAttachments,
    contextSummary,
    model,
    customInstruction,
    memories,
    memoryEnabled,
    voiceCall,
    reasoningEnabled = false,
    searchResults,
    searchDate,
    parameters,
  } = body;

  if (!model || typeof model !== 'string' || !model.trim()) {
    return NextResponse.json(
      { error: 'A valid Ollama model must be selected.' },
      { status: 400 }
    );
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json(
      { error: 'Request must include a non-empty messages array.' },
      { status: 400 }
    );
  }

  const modelParameters = normalizeModelParameters(parameters);
  const windowedMessages = sliceMessagesForContext(
    messages,
    modelParameters.contextWindow
  );

  const ollamaMessages: OllamaMessage[] = [];
  const liveSearchContext = buildLiveWebSearchContext(
    searchResults,
    searchDate
  );

  ollamaMessages.push({
    role: 'system',
    content: [
      buildFinalSystemPrompt(
        customInstruction,
        memories,
        memoryEnabled,
        voiceCall ? VOICE_CALL_SYSTEM_INSTRUCTION : undefined
      ),
      typeof contextSummary === 'string' && contextSummary.trim()
        ? `[Earlier Conversation Summary]:\n${contextSummary.trim()}`
        : '',
      liveSearchContext,
    ]
      .filter(Boolean)
      .join('\n\n'),
  });

  for (let idx = 0; idx < windowedMessages.length; idx++) {
    const msg = windowedMessages[idx];
    const textBlocks: string[] = [];
    const images: string[] = [];

    const msgAttachments = [
      ...(Array.isArray(msg.attachments) ? msg.attachments : []),
      ...(idx === windowedMessages.length - 1 && Array.isArray(topLevelAttachments)
        ? topLevelAttachments
        : []),
    ];

    for (const att of msgAttachments) {
      const isText =
        att.kind === 'text' ||
        (typeof att.textContent === 'string' && !att.data);
      const isPdf =
        att.kind === 'pdf' || att.mimeType === 'application/pdf';
      const isImage =
        att.kind === 'image' || att.mimeType?.startsWith('image/');

      if (isText && typeof att.textContent === 'string') {
        textBlocks.push(`--- File: ${att.name} ---\n${att.textContent}`);
      } else if (isPdf && att.data) {
        try {
          const pdfText = await extractPdfText(att.data, att.name);
          textBlocks.push(`--- PDF: ${att.name} ---\n${pdfText}`);
        } catch {
          textBlocks.push(
            `--- PDF: ${att.name} ---\n[Failed to extract text from PDF]`
          );
        }
      } else if (isImage && att.data) {
        images.push(stripBase64Prefix(att.data));
      }
    }

    const rawText = typeof msg?.text === 'string' ? msg.text : '';
    if (rawText.trim().length > 0) {
      textBlocks.push(rawText);
    }

    const combinedContent = textBlocks.join('\n\n');
    if (combinedContent.trim().length === 0 && images.length === 0) {
      continue;
    }

    ollamaMessages.push({
      role: msg.role === 'model' ? 'assistant' : 'user',
      content: combinedContent,
      ...(images.length > 0 ? { images } : {}),
    });
  }

  if (ollamaMessages.length === 0) {
    return NextResponse.json(
      { error: 'Messages must contain at least one non-empty text or attachment entry.' },
      { status: 400 }
    );
  }

  try {
    const ollamaRes = await fetch(`${ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: req.signal,
      body: JSON.stringify({
        model: model.trim(),
        messages: ollamaMessages,
        stream: true,
        think: reasoningEnabled,
        options: {
          temperature: modelParameters.temperature,
          top_p: modelParameters.topP,
          num_predict: modelParameters.maxTokens,
          ...(reasoningEnabled
            ? { num_ctx: Math.max(8192, modelParameters.maxTokens * 2) }
            : {}),
        },
      }),
    });

    if (!ollamaRes.ok) {
      let errorMessage = `Ollama returned status ${ollamaRes.status}.`;
      try {
        const errData = (await ollamaRes.json()) as { error?: string };
        if (errData?.error) {
          errorMessage = errData.error;
        }
      } catch {
        // Ignore JSON parse error
      }
      return NextResponse.json({ error: errorMessage }, { status: ollamaRes.status });
    }

    if (!ollamaRes.body) {
      return NextResponse.json(
        { error: 'Ollama returned an empty response stream.' },
        { status: 502 }
      );
    }

    const reader = ollamaRes.body.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let buffer = '';
        let thinkingOpen = false;

        const processLine = (line: string) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          try {
            const parsed = JSON.parse(trimmed) as OllamaStreamChunk;
            if (parsed.error) {
              controller.error(new Error(parsed.error));
              return;
            }
            const thinking = parsed.message?.thinking;
            if (thinking) {
              if (!thinkingOpen) {
                controller.enqueue(encoder.encode('<think>'));
                thinkingOpen = true;
              }
              controller.enqueue(encoder.encode(thinking));
            }
            const content = parsed.message?.content;
            if (content) {
              if (thinkingOpen) {
                controller.enqueue(encoder.encode('</think>'));
                thinkingOpen = false;
              }
              controller.enqueue(encoder.encode(content));
            }
          } catch {
            // Skip malformed NDJSON line
          }
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) {
              processLine(line);
            }
          }

          buffer += decoder.decode();
          if (buffer.trim()) {
            processLine(buffer);
          }
          if (thinkingOpen) {
            controller.enqueue(encoder.encode('</think>'));
          }
          controller.close();
        } catch (streamError) {
          controller.error(streamError);
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  } catch (error) {
    if (isOllamaConnectionError(error)) {
      return ollamaOfflineResponse(ollamaUrl);
    }
    const message =
      error instanceof Error
        ? error.message
        : 'Unexpected error communicating with Ollama.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
