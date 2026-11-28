import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import {
  getGeminiErrorStatusAndMessage,
  missingApiKeyResponse,
  resolveGeminiApiKey,
} from '@/lib/gemini';
import type { ModelOption } from '@/types/chat';

const EXCLUDED_MODEL_SUBSTRINGS = [
  'embedding',
  'imagen',
  'veo',
  'aqa',
  'tts',
  'robotics',
  'computer-use',
  'native-audio',
];

function isTextChatModel(
  id: string,
  supportedActions?: string[]
): boolean {
  const lowerId = id.toLowerCase();

  if (EXCLUDED_MODEL_SUBSTRINGS.some((term) => lowerId.includes(term))) {
    return false;
  }

  if (Array.isArray(supportedActions) && supportedActions.length > 0) {
    return supportedActions.includes('generateContent');
  }

  return lowerId.startsWith('gemini-');
}

export async function GET(req: NextRequest) {
  const apiKey = resolveGeminiApiKey(req);
  if (!apiKey) {
    return missingApiKeyResponse();
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const pager = await ai.models.list();

    const models: ModelOption[] = [];
    for await (const model of pager) {
      const rawName = model.name ?? '';
      const id = rawName.replace(/^models\//, '').trim();
      if (!id) continue;

      if (!isTextChatModel(id, model.supportedActions)) {
        continue;
      }

      models.push({
        id,
        displayName: model.displayName?.trim() || id,
        description: model.description?.trim() || '',
      });
    }

    models.sort((a, b) => a.displayName.localeCompare(b.displayName));

    return NextResponse.json(models, { status: 200 });
  } catch (error) {
    const { status, message } = getGeminiErrorStatusAndMessage(error);
    return NextResponse.json({ error: message }, { status });
  }
}
