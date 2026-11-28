import type { AttachmentKind, ChatAttachment, ChatSession } from '@/types/chat';

export const MAX_ATTACHMENTS = 3;
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

const IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'json',
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'py',
  'html',
  'htm',
  'css',
  'scss',
  'sass',
  'sh',
  'bash',
  'zsh',
  'yaml',
  'yml',
  'toml',
  'sql',
  'xml',
  'env',
  'log',
  'rs',
  'go',
  'java',
  'c',
  'cpp',
  'h',
  'hpp',
  'rb',
  'php',
]);

export const ACCEPTED_FILE_EXTENSIONS =
  '.png,.jpg,.jpeg,.webp,.pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,.sh,.yaml,.yml,.toml,.sql,.xml,.log';

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function stripBase64Prefix(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

function classifyFile(file: File): { kind: AttachmentKind; mimeType: string } | null {
  const ext = getExtension(file.name);
  const mime = file.type.toLowerCase();

  if (IMAGE_MIME_TYPES.has(mime) || IMAGE_EXTENSIONS.has(ext)) {
    const resolvedMime =
      mime && IMAGE_MIME_TYPES.has(mime)
        ? mime === 'image/jpg'
          ? 'image/jpeg'
          : mime
        : ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : 'image/jpeg';
    return { kind: 'image', mimeType: resolvedMime };
  }

  if (mime === 'application/pdf' || ext === 'pdf') {
    return { kind: 'pdf', mimeType: 'application/pdf' };
  }

  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    mime === 'application/typescript' ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return { kind: 'text', mimeType: mime || 'text/plain' };
  }

  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function createAttachmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function processFilesToAttachments(
  files: FileList | File[],
  existingCount: number
): Promise<{ attachments: ChatAttachment[]; errors: string[] }> {
  const fileArray = Array.from(files);
  const attachments: ChatAttachment[] = [];
  const errors: string[] = [];

  let remainingSlots = MAX_ATTACHMENTS - existingCount;
  if (remainingSlots <= 0) {
    return {
      attachments: [],
      errors: [`Maximum of ${MAX_ATTACHMENTS} attachments per message reached.`],
    };
  }

  for (const file of fileArray) {
    if (remainingSlots <= 0) {
      errors.push(`Only up to ${MAX_ATTACHMENTS} files can be attached per message.`);
      break;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      errors.push(`${file.name} exceeds the 5 MB file size limit.`);
      continue;
    }

    const classified = classifyFile(file);
    if (!classified) {
      errors.push(`${file.name} has an unsupported file type.`);
      continue;
    }

    try {
      if (classified.kind === 'text') {
        const textContent = await file.text();
        attachments.push({
          id: createAttachmentId(),
          name: file.name,
          mimeType: classified.mimeType,
          size: file.size,
          kind: 'text',
          textContent,
        });
      } else {
        const dataUrl = await readFileAsDataUrl(file);
        attachments.push({
          id: createAttachmentId(),
          name: file.name,
          mimeType: classified.mimeType,
          size: file.size,
          kind: classified.kind,
          data: dataUrl,
          ...(classified.kind === 'image' ? { previewUrl: dataUrl } : {}),
        });
      }
      remainingSlots--;
    } catch {
      errors.push(`Failed to read ${file.name}.`);
    }
  }

  return { attachments, errors };
}

export function sanitizeSessionsForStorage(
  sessions: ChatSession[]
): ChatSession[] {
  return sessions.map((session) => ({
    ...session,
    messages: session.messages.map((msg) => {
      if (!msg.attachments || msg.attachments.length === 0) {
        return msg;
      }
      return {
        ...msg,
        attachments: msg.attachments.map((att) => ({
          id: att.id,
          name: att.name,
          mimeType: att.mimeType,
          size: att.size,
          kind: att.kind,
        })),
      };
    }),
  }));
}
