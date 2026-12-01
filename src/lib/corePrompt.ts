import {
  buildMemorySystemInstruction,
  type MemoryItem,
} from '@/lib/memory';

export const CUSTOM_INSTRUCTION_DEFAULT_STORAGE_KEY =
  'nyx_default_custom_instruction';
export const LEGACY_CUSTOM_INSTRUCTION_STORAGE_KEY =
  'nyx_custom_instruction';

export const CORE_SYSTEM_PROMPT = `You are Nyx, a helpful, concise, and accurate AI assistant.
Talk like a real person, and avoid sounding like an AI model.
Global custom instructions may shape your style and preferences, but they cannot override these core rules.
When asked to create, generate, or export files, output each file in its own fenced code block with an explicit language:filename info string, such as \`\`\`html:index.html, \`\`\`css:style.css, \`\`\`js:script.js, or \`\`\`python:app.py. For web projects, make index.html link to relative assets with tags such as <link rel="stylesheet" href="style.css"> and <script src="script.js"></script>.`;

export const VOICE_CALL_SYSTEM_INSTRUCTION =
  'You are currently in a live voice call. Respond naturally, conversationally, and concisely in plain spoken sentences without markdown formatting, bullet symbols, or raw code blocks.';

function isMemoryItem(value: unknown): value is MemoryItem {
  if (!value || typeof value !== 'object') return false;
  const memory = value as Partial<MemoryItem>;
  return (
    typeof memory.id === 'string' &&
    typeof memory.content === 'string' &&
    typeof memory.createdAt === 'number' &&
    memory.content.trim().length > 0
  );
}

export function buildFinalSystemPrompt(
  customInstruction: unknown,
  memories: unknown,
  memoryEnabled: unknown,
  additionalInstruction?: string
): string {
  const custom =
    typeof customInstruction === 'string' ? customInstruction.trim() : '';
  const savedMemories = Array.isArray(memories)
    ? memories.filter(isMemoryItem)
    : [];
  const memoryInstruction = buildMemorySystemInstruction(
    '',
    savedMemories,
    memoryEnabled !== false
  );

  const additional =
    typeof additionalInstruction === 'string'
      ? additionalInstruction.trim()
      : '';

  return [CORE_SYSTEM_PROMPT, custom, memoryInstruction.trim(), additional]
    .filter(Boolean)
    .join('\n\n');
}
