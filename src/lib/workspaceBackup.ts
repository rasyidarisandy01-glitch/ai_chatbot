import {
  API_KEY_STORAGE_KEY,
  OLLAMA_URL_STORAGE_KEY,
  STORAGE_KEY,
} from '@/lib/constants';

export interface WorkspaceBackupPayload {
  version: 1;
  app: 'nyx';
  exportedAt: string;
  storage: Record<string, string>;
}

const KNOWN_NON_PREFIX_KEYS = new Set<string>([
  STORAGE_KEY,
  API_KEY_STORAGE_KEY,
  OLLAMA_URL_STORAGE_KEY,
]);

const ARRAY_JSON_KEYS = new Set<string>([
  STORAGE_KEY,
  'nyx_memories',
  'nyx_semantic_cache',
  'nyx_custom_prompts_v1',
]);

function isAllowedNyxKey(key: string): boolean {
  return key.startsWith('nyx_') || KNOWN_NON_PREFIX_KEYS.has(key);
}

export function collectWorkspaceStorage(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const storage: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !isAllowedNyxKey(key)) continue;
      const value = localStorage.getItem(key);
      if (typeof value === 'string') {
        storage[key] = value;
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return storage;
}

export function exportWorkspaceBackup(): number {
  const storage = collectWorkspaceStorage();
  const payload: WorkspaceBackupPayload = {
    version: 1,
    app: 'nyx',
    exportedAt: new Date().toISOString(),
    storage,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'nyx-workspace-backup.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return Object.keys(storage).length;
}

export function importWorkspaceBackup(rawJson: string): {
  ok: boolean;
  keyCount?: number;
  error?: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'File JSON tidak valid atau rusak.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Struktur backup tidak valid.' };
  }

  const record = parsed as Partial<WorkspaceBackupPayload>;
  if (record.version !== 1 || record.app !== 'nyx') {
    return {
      ok: false,
      error: 'Format backup tidak dikenali (harus Nyx workspace backup v1).',
    };
  }

  if (
    !record.storage ||
    typeof record.storage !== 'object' ||
    Array.isArray(record.storage)
  ) {
    return { ok: false, error: 'Data storage pada file backup tidak ditemukan.' };
  }

  const entries = Object.entries(record.storage);
  if (entries.length === 0) {
    return { ok: false, error: 'File backup tidak berisi data apa pun.' };
  }

  const validatedEntries: Array<[string, string]> = [];
  for (const [key, value] of entries) {
    if (!isAllowedNyxKey(key) || typeof value !== 'string') {
      return {
        ok: false,
        error: `Entri backup tidak valid pada kunci "${key}".`,
      };
    }
    if (ARRAY_JSON_KEYS.has(key)) {
      try {
        const inner: unknown = JSON.parse(value);
        if (!Array.isArray(inner)) {
          return {
            ok: false,
            error: `Format data untuk "${key}" harus berupa array JSON.`,
          };
        }
      } catch {
        return {
          ok: false,
          error: `JSON korup pada kunci "${key}".`,
        };
      }
    }
    validatedEntries.push([key, value]);
  }

  try {
    for (const [key, value] of validatedEntries) {
      localStorage.setItem(key, value);
    }
  } catch {
    return {
      ok: false,
      error: 'Gagal menulis data ke localStorage (kuota penyimpanan penuh atau diblokir).',
    };
  }

  return { ok: true, keyCount: validatedEntries.length };
}
