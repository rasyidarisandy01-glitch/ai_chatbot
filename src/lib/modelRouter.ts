import type { ModelOption, ProviderMode } from '@/types/chat';

export type QueryComplexity = 'light' | 'heavy';

export interface ModelRoute {
  complexity: QueryComplexity;
  model: string;
}

const HEAVY_INTENT =
  /\b(code|coding|program|debug|bug|error|refactor|implement|architecture|system design|analy[sz]e|analysis|compare|reason|proof|prove|derive|math|mathematics|logic|theorem|equation|multi.step|step.by.step|file|document|spreadsheet|presentation|website|app|application|script|export|build|create|generate|buat|bikin|kode|program|debug|perbaiki|arsitektur|rancang|analisis|bandingkan|buktikan|langkah|file|dokumen|laporan|presentasi|aplikasi|website|jelaskan secara rinci)\b/i;
const LIGHT_INTENT =
  /\b(translate|translation|terjemahkan|terjemahin|convert|conversion|konversi|unit|fahrenheit|celsius|kilometer|miles|greeting|hello|hi|hey|halo|hai|terima kasih|thanks|thank you|what is|who is|berapa|siapa|apa itu|meaning|define)\b/i;
const MULTI_PART =
  /(?:^|\n)\s*(?:\d+[.)]|[-*])\s+|\b(first|second|then|also|additionally|and then|step \d+|lalu|kemudian|selanjutnya|selain itu)\b/i;

export function classifyQueryComplexity(
  prompt: string,
  hasAttachments: boolean,
  reasoningEnabled: boolean
): QueryComplexity {
  if (
    hasAttachments ||
    reasoningEnabled ||
    /```/.test(prompt) ||
    HEAVY_INTENT.test(prompt) ||
    MULTI_PART.test(prompt)
  ) {
    return 'heavy';
  }
  if (LIGHT_INTENT.test(prompt) && prompt.length < 2000) return 'light';
  return prompt.trim().length < 120 ? 'light' : 'heavy';
}

function modelSize(model: ModelOption): number | null {
  const taggedSize = `${model.parameterSize ?? ''} ${model.id} ${model.displayName}`.match(
    /(?:^|[:\s-])(\d+(?:\.\d+)?)\s*b(?:$|[-:\s])/i
  );
  if (taggedSize) return Number(taggedSize[1]);
  return typeof model.size === 'number' && model.size > 0
    ? model.size / (1024 ** 3)
    : null;
}

function selectGeminiModel(
  models: ModelOption[],
  complexity: QueryComplexity
): ModelOption {
  const id = (model: ModelOption) => model.id.toLowerCase();
  if (complexity === 'light') {
    return (
      models.find((model) => /flash[-.]lite/.test(id(model))) ??
      models.find((model) => /flash/.test(id(model)) && !/pro/.test(id(model))) ??
      models[0]
    );
  }
  return (
    models.find((model) => /pro/.test(id(model))) ??
    models.find((model) => /flash/.test(id(model))) ??
    models[0]
  );
}

function selectOllamaModel(
  models: ModelOption[],
  complexity: QueryComplexity
): ModelOption {
  const measured = models
    .map((model, index) => ({ model, index, size: modelSize(model) }))
    .filter((entry) => entry.size !== null);
  if (measured.length > 0) {
    measured.sort((a, b) => a.size! - b.size! || a.index - b.index);
    return complexity === 'light'
      ? measured[0].model
      : measured[measured.length - 1].model;
  }
  if (complexity === 'light') {
    return (
      models.find((model) => /\b(tiny|small|mini|fast|lite)\b/i.test(`${model.id} ${model.displayName}`)) ??
      models[0]
    );
  }
  return (
    [...models]
      .reverse()
      .find((model) => /\b(large|pro|instruct|reasoning)\b/i.test(`${model.id} ${model.displayName}`)) ??
    models[models.length - 1]
  );
}

export function routeQueryToModel(
  prompt: string,
  hasAttachments: boolean,
  reasoningEnabled: boolean,
  availableModels: ModelOption[],
  provider: ProviderMode
): ModelRoute {
  const complexity = classifyQueryComplexity(
    prompt,
    hasAttachments,
    reasoningEnabled
  );
  if (availableModels.length === 0) {
    return { complexity, model: '' };
  }
  const selected =
    provider === 'gemini'
      ? selectGeminiModel(availableModels, complexity)
      : selectOllamaModel(availableModels, complexity);
  return { complexity, model: selected.id };
}
