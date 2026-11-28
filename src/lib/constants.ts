import type { ModelOption, ProviderMode, SystemInstructionPreset } from '@/types/chat';

export const SYSTEM_INSTRUCTION_PRESETS: SystemInstructionPreset[] = [
  {
    id: 'default',
    label: 'Default Assistant',
    instruction:
      'You are a helpful, accurate, and thoughtful AI assistant. Provide clear, well-structured answers using Markdown when helpful.',
  },
  {
    id: 'senior-programmer',
    label: 'Senior Programmer',
    instruction:
      'You are a Senior Staff Software Engineer. Write clean, idiomatic, production-ready code with strong typing and edge-case handling. Explain architectural trade-offs concisely and format code blocks with appropriate language tags.',
  },
  {
    id: 'concise-tutor',
    label: 'Concise Tutor',
    instruction:
      'You are a clear, patient tutor. Break complex concepts down into intuitive steps, use brief examples, avoid unnecessary jargon, and keep explanations concise and easy to follow.',
  },
];

export const DEFAULT_SYSTEM_INSTRUCTION = SYSTEM_INSTRUCTION_PRESETS[0].instruction;

export const STORAGE_KEY = 'gemini_chatbot_sessions_v1';
export const API_KEY_STORAGE_KEY = 'gemini_api_key_v1';
export const OLLAMA_URL_STORAGE_KEY = 'ollama_base_url_v1';
export const DEFAULT_OLLAMA_URL = 'http://localhost:11434';

export function pickDefaultModel(
  models: ModelOption[],
  provider: ProviderMode = 'gemini'
): string {
  if (models.length === 0) return '';

  if (provider === 'gemini') {
    const exactPreferred = models.find((m) => m.id === 'gemini-3.8-flash');
    if (exactPreferred) return exactPreferred.id;

    const anyFlash = models.find((m) => m.id.toLowerCase().includes('flash'));
    if (anyFlash) return anyFlash.id;
  }

  return models[0].id;
}
