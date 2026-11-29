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
  model?: string;
  customInstruction?: string;
  memories?: unknown;
  memoryEnabled?: boolean;
  voiceCall?: boolean;
  reasoningEnabled?: boolean;
  parameters?: Partial<ModelParameters>;
}

function isUnsupportedThinkingConfigError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    /thinking/i.test(message) &&
    /(unsupported|does not support|doesn't support|not supported|invalid|unknown|unrecognized)/i.test(
      message
    )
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

  const { messages, attachments: topLevelAttachments, model, customInstruction, memories, memoryEnabled, voiceCall, reasoningEnabled = false, parameters } =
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
    const config = {
      abortSignal: req.signal,
      systemInstruction: systemPrompt,
      temperature: modelParameters.temperature,
      topP: modelParameters.topP,
      maxOutputTokens: modelParameters.maxTokens,
    };
    let responseStream;
    try {
      responseStream = await ai.models.generateContentStream({
        model: model.trim(),
        contents,
        config: {
          ...config,
          thinkingConfig: {
            thinkingBudget: reasoningEnabled ? -1 : 0,
          },
        },
      });
    } catch (error) {
      if (!isUnsupportedThinkingConfigError(error)) throw error;
      responseStream = await ai.models.generateContentStream({
        model: model.trim(),
        contents,
        config,
      });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const chunk of responseStream) {
            const text = chunk.text;
            if (text) {
              controller.enqueue(encoder.encode(text));
            }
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
