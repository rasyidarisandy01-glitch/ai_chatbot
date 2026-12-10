export interface PromptTemplate {
  id: string;
  command: string;
  title: string;
  prompt: string;
  isBuiltIn?: boolean;
}

export const CUSTOM_PROMPTS_STORAGE_KEY = 'nyx_custom_prompts_v1';
export const PROMPTS_UPDATED_EVENT = 'nyx-prompts-updated';

export const BUILT_IN_PROMPTS: PromptTemplate[] = [
  {
    id: 'builtin-ringkas',
    command: '/ringkas',
    title: 'Ringkas Teks',
    prompt: 'Ringkas teks berikut menjadi poin-poin inti yang singkat, jelas, dan mudah dipahami:\n\n',
    isBuiltIn: true,
  },
  {
    id: 'builtin-translate-en',
    command: '/translate-en',
    title: 'Translate to English',
    prompt: 'Translate the following text into natural, idiomatic English while preserving its original tone and meaning:\n\n',
    isBuiltIn: true,
  },
  {
    id: 'builtin-translate-id',
    command: '/translate-id',
    title: 'Terjemahkan ke Indonesia',
    prompt: 'Terjemahkan teks berikut ke dalam bahasa Indonesia yang natural dan jelas:\n\n',
    isBuiltIn: true,
  },
  {
    id: 'builtin-code-review',
    command: '/code-review',
    title: 'Code Review',
    prompt: 'Lakukan code review mendalam pada kode berikut. Soroti bug potensial, masalah performa, keamanan, dan saran refactoring:\n\n',
    isBuiltIn: true,
  },
  {
    id: 'builtin-explain',
    command: '/explain',
    title: 'Explain Simply',
    prompt: 'Jelaskan konsep atau kode berikut secara sederhana dengan analogi dan contoh konkret:\n\n',
    isBuiltIn: true,
  },
  {
    id: 'builtin-quiz',
    command: '/quiz',
    title: 'Buat Kuis Interaktif',
    prompt: 'Buatkan kuis interaktif 5 soal pilihan ganda (beserta hint dan pembahasan) tentang topik berikut:\n\n',
    isBuiltIn: true,
  },
];

export function normalizeSlashCommand(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9/_-]/g, '');
  if (!cleaned) return '';
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export function loadCustomPrompts(): PromptTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_PROMPTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is PromptTemplate => {
        if (!item || typeof item !== 'object') return false;
        const record = item as Partial<PromptTemplate>;
        return (
          typeof record.id === 'string' &&
          typeof record.command === 'string' &&
          typeof record.prompt === 'string' &&
          record.command.trim().length > 1 &&
          record.prompt.trim().length > 0
        );
      })
      .map((item) => ({
        id: item.id,
        command: normalizeSlashCommand(item.command),
        title:
          typeof item.title === 'string' && item.title.trim()
            ? item.title.trim()
            : normalizeSlashCommand(item.command),
        prompt: item.prompt,
        isBuiltIn: false,
      }));
  } catch {
    return [];
  }
}

export function saveCustomPrompts(prompts: PromptTemplate[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const sanitized = prompts.map((item) => ({
      id: item.id,
      command: normalizeSlashCommand(item.command),
      title: item.title.trim() || normalizeSlashCommand(item.command),
      prompt: item.prompt,
    }));
    localStorage.setItem(CUSTOM_PROMPTS_STORAGE_KEY, JSON.stringify(sanitized));
    window.dispatchEvent(new CustomEvent(PROMPTS_UPDATED_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function getAllPromptTemplates(): PromptTemplate[] {
  const custom = loadCustomPrompts();
  const customCommands = new Set(custom.map((item) => item.command));
  return [
    ...custom,
    ...BUILT_IN_PROMPTS.filter((item) => !customCommands.has(item.command)),
  ];
}
