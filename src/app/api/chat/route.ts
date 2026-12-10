import { GoogleGenAI, type Part } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { stripBase64Prefix } from '@/lib/attachments';
import {
  getGeminiErrorStatusAndMessage,
  missingApiKeyResponse,
  resolveGeminiApiKey,
} from '@/lib/gemini';
import {
  normalizeModelParameters,
  sliceMessagesForContext,
} from '@/lib/modelParameters';
import {
  buildFinalSystemPrompt,
  VOICE_CALL_SYSTEM_INSTRUCTION,
} from '@/lib/corePrompt';
import type { ModelParameters } from '@/types/chat';
import { buildLiveWebSearchContext } from '@/lib/webSearch';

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

interface ChatRequestBody {
  messages?: IncomingMessage[];
  attachments?: IncomingAttachment[];
  contextSummary?: string;
  model?: string;
  customInstruction?: string;
  memories?: unknown;
  memoryEnabled?: boolean;
  voiceCall?: boolean;
  reasoningEnabled?: boolean;
  webSearchEnabled?: boolean;
  searchResults?: unknown;
  searchDate?: string;
  parameters?: Partial<ModelParameters>;
}

function isInvalidArgumentError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return /400[\s\S]*INVALID_ARGUMENT|INVALID_ARGUMENT[\s\S]*400/i.test(
      String(error)
    );
  }

  const candidate = error as {
    code?: unknown;
    status?: unknown;
    statusCode?: unknown;
    message?: unknown;
  };
  const code = String(candidate.code ?? '').toUpperCase();
  const status = Number(candidate.status ?? candidate.statusCode);
  const message =
    typeof candidate.message === 'string' ? candidate.message : String(error);

  return (
    (status === 400 && code.includes('INVALID_ARGUMENT')) ||
    (status === 400 && /INVALID_ARGUMENT/i.test(message)) ||
    /400[\s\S]*INVALID_ARGUMENT|INVALID_ARGUMENT[\s\S]*400/i.test(message)
  );
}

export async function POST(req: NextRequest) {
  const apiKey = resolveGeminiApiKey(req);
  if (!apiKey) {
    return missingApiKeyResponse();
  }

  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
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
    webSearchEnabled = false,
    searchResults,
    searchDate,
    parameters,
  } =
    body;

  if (!model || typeof model !== 'string' || !model.trim()) {
    return NextResponse.json(
      { error: 'A valid model ID must be selected.' },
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

  const contents = windowedMessages
    .map((msg, idx) => {
      const parts: Part[] = [];
      const textBlocks: string[] = [];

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

        if (isText && typeof att.textContent === 'string') {
          textBlocks.push(`--- File: ${att.name} ---\n${att.textContent}`);
        } else if (att.data) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: stripBase64Prefix(att.data),
            },
          });
        }
      }

      const rawText = typeof msg?.text === 'string' ? msg.text : '';
      if (rawText.trim().length > 0) {
        textBlocks.push(rawText);
      }

      const combinedText = textBlocks.join('\n\n');
      if (combinedText.trim().length > 0) {
        parts.push({ text: combinedText });
      }

      return {
        role: msg.role === 'model' ? ('model' as const) : ('user' as const),
        parts,
      };
    })
    .filter((entry) => entry.parts.length > 0);

  if (contents.length === 0) {
    return NextResponse.json(
      { error: 'Messages must contain at least one non-empty text or attachment entry.' },
      { status: 400 }
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey });

    const systemPrompt = buildFinalSystemPrompt(
      customInstruction,
      memories,
      memoryEnabled,
      voiceCall ? VOICE_CALL_SYSTEM_INSTRUCTION : undefined
    );
    const liveSearchContext = buildLiveWebSearchContext(
      searchResults,
      searchDate
    );
    const samplingConfig = {
      ...(Number.isFinite(modelParameters.temperature)
        ? { temperature: modelParameters.temperature }
        : {}),
      ...(Number.isFinite(modelParameters.topP)
        ? { topP: modelParameters.topP }
        : {}),
      ...(Number.isFinite(modelParameters.maxTokens)
        ? { maxOutputTokens: modelParameters.maxTokens }
        : {}),
    };
    const baseConfig = {
      abortSignal: req.signal,
      systemInstruction: [
        systemPrompt,
        typeof contextSummary === 'string' && contextSummary.trim()
          ? `[Earlier Conversation Summary]:\n${contextSummary.trim()}`
          : '',
        liveSearchContext,
      ]
        .filter(Boolean)
        .join('\n\n'),
      ...samplingConfig,
    };
    const configWithFeatures = {
      ...baseConfig,
      ...(webSearchEnabled
        ? {
            tools: [{ googleSearch: {} }],
          }
        : {}),
      ...(reasoningEnabled
        ? {
            thinkingConfig: {
              thinkingBudget: -1,
            },
          }
        : {}),
    };
    let responseStream: Awaited<
      ReturnType<typeof ai.models.generateContentStream>
    >;
    try {
      responseStream = await ai.models.generateContentStream({
        model: model.trim(),
        contents,
        config: configWithFeatures,
      });
    } catch (error) {
      if (!isInvalidArgumentError(error)) throw error;
      responseStream = await ai.models.generateContentStream({
        model: model.trim(),
        contents,
        config: baseConfig,
      });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          const sources = new Map<string, { title: string; uri: string }>();
          for await (const chunk of responseStream) {
            const text = chunk.text;
            if (text) {
              controller.enqueue(encoder.encode(text));
            }
            const groundingChunks =
              chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
            for (const groundingChunk of groundingChunks ?? []) {
              const web = groundingChunk.web;
              if (!web?.uri || sources.has(web.uri)) continue;
              let hostname: string;
              try {
                hostname = new URL(web.uri).hostname;
              } catch {
                continue;
              }
              sources.set(web.uri, {
                title: web.title?.trim() || hostname,
                uri: web.uri,
              });
            }
          }
          if (sources.size > 0) {
            controller.enqueue(
              encoder.encode(`<sources>${JSON.stringify([...sources.values()])}</sources>`)
            );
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
    const { status, message } = getGeminiErrorStatusAndMessage(error);
    return NextResponse.json({ error: message }, { status });
  }
}
