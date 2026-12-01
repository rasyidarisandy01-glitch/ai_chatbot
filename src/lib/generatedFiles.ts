type JsonRecord = Record<string, unknown>;

function stripMarkdownWrapper(value: string): string {
  const trimmed = value.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const unwrapped = fenced?.[1] ?? trimmed;
  const firstObject = unwrapped.indexOf('{');
  const lastObject = unwrapped.lastIndexOf('}');
  return firstObject >= 0 && lastObject >= firstObject
    ? unwrapped.slice(firstObject, lastObject + 1)
    : unwrapped;
}

function stripTrailingCommas(value: string): string {
  let output = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (inString) {
      output += character;
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
      output += character;
      continue;
    }
    if (character === ',') {
      let nextIndex = index + 1;
      while (/\s/.test(value[nextIndex] ?? '')) nextIndex += 1;
      if (value[nextIndex] === '}' || value[nextIndex] === ']') continue;
    }
    output += character;
  }
  return output;
}

export function tryParseGeneratedJson(value: string): JsonRecord | null {
  try {
    const parsed: unknown = JSON.parse(
      stripTrailingCommas(stripMarkdownWrapper(value))
    );
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as JsonRecord)
      : null;
  } catch {
    return null;
  }
}

function replaceExtension(filename: string | null, extension: string): string {
  const original = filename?.trim() || 'document';
  const dot = original.lastIndexOf('.');
  const base = dot > original.lastIndexOf('/') ? original.slice(0, dot) : original;
  return `${base || 'document'}${extension}`;
}

export function inferGeneratedDocumentFilenames(
  filename: string | null,
  source: string,
  userPrompt: string
): string[] {
  const data = tryParseGeneratedJson(source);
  if (!data) return filename ? [filename] : [];

  const extension = filename?.slice(filename.lastIndexOf('.')).toLowerCase();
  const prompt = userPrompt.toLowerCase();
  const asksForPdf = /\bpdf\b/.test(prompt);
  const asksForDocx = /\bdocx\b|\bword(?:\s+document)?\b/.test(prompt);

  if (Array.isArray(data.slides)) {
    return [replaceExtension(filename, '.pptx')];
  }
  if (Array.isArray(data.sheets)) {
    return [replaceExtension(filename, '.xlsx')];
  }
  if (Array.isArray(data.sections)) {
    if (asksForPdf && asksForDocx) {
      return [
        replaceExtension(filename, '.pdf'),
        replaceExtension(filename, '.docx'),
      ];
    }
    if (asksForPdf) return [replaceExtension(filename, '.pdf')];
    if (asksForDocx) return [replaceExtension(filename, '.docx')];
    if (extension === '.pdf' || extension === '.docx') return [filename!];
    return [replaceExtension(filename, '.docx')];
  }

  return filename ? [filename] : [];
}
