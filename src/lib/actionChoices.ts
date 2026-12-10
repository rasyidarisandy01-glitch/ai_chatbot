export interface ParsedActionChoices {
  text: string;
  actions: string[];
}

const ACTION_MARKER = /<<<ACTIONS\s*:\s*([\s\S]*?)\s*>>>/gi;

function readActions(value: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return null;
    const actions = parsed
      .filter((action): action is string => typeof action === 'string')
      .map((action) => action.trim())
      .filter(Boolean)
      .slice(0, 3)
      .map((action) => Array.from(action).slice(0, 45).join(''));
    return actions.length >= 2 ? actions : null;
  } catch {
    return null;
  }
}

export function parseActionChoices(
  value: string
): ParsedActionChoices {
  let actions: string[] = [];
  let text = value.replace(ACTION_MARKER, (_marker, payload: string) => {
    const parsed = readActions(payload);
    if (parsed) actions = parsed;
    return '';
  });

  const incompleteStart = text.lastIndexOf('<<<ACTIONS');
  if (incompleteStart >= 0) {
    const trailing = text.slice(incompleteStart);
    if (!trailing.includes('>>>')) {
      text = text.slice(0, incompleteStart);
    }
  }

  const markerStart = '<<<ACTIONS';
  for (
    let length = Math.min(markerStart.length - 1, text.length);
    length > 0;
    length -= 1
  ) {
    if (text.endsWith(markerStart.slice(0, length))) {
      text = text.slice(0, -length);
      break;
    }
  }

  return {
    text: text.replace(/\n+[ \t]*$/, ''),
    actions,
  };
}
