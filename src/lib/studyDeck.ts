import { tryParseGeneratedJson } from '@/lib/generatedFiles';

export type StudyDeckMode = 'quiz' | 'flashcards';
export type FlashcardMastery = 'unseen' | 'review' | 'mastered';

export interface StudyDeckItem {
  id: number | string;
  question: string;
  hint: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  flashcardBack: string;
}

export interface StudyDeckData {
  title: string;
  defaultMode: StudyDeckMode;
  difficulty: string;
  items: StudyDeckItem[];
}

export interface StudyDeckPersistedState {
  mode: StudyDeckMode;
  currentIndex: number;
  /** Map of item id (stringified) -> selected option index */
  answers: Record<string, number>;
  /** Map of item id (stringified) -> flashcard mastery status */
  mastery: Record<string, FlashcardMastery>;
  /** When true, quiz is filtered to only items missed in the previous pass */
  retryMissedIds: string[] | null;
  /** When true, quiz shows the final evaluation summary card */
  showSummary: boolean;
  /** When true, flashcard mode filters to only unmastered ('unseen' | 'review') cards */
  filterUnmastered: boolean;
}

const STUDY_DECK_STORAGE_PREFIX = 'nyx_study_deck_v1:';

export function isStudyDeckTag(tag: string | undefined): boolean {
  if (!tag) return false;
  const normalized = tag.trim().toLowerCase();
  return (
    normalized === 'quiz' ||
    normalized === 'flashcards' ||
    normalized === 'flashcard' ||
    normalized === 'json:quiz' ||
    normalized === 'json:flashcards' ||
    normalized === 'json:flashcard'
  );
}

export function looksLikeStudyDeckRaw(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return false;
  return (
    /"items"\s*:/.test(trimmed) &&
    (/"question"\s*:/.test(trimmed) ||
      /"correctIndex"\s*:/.test(trimmed) ||
      /"flashcardBack"\s*:/.test(trimmed) ||
      /"defaultMode"\s*:/.test(trimmed))
  );
}

export function parseStudyDeck(raw: string, tag?: string): StudyDeckData | null {
  const parsed = tryParseGeneratedJson(raw);
  if (!parsed) return null;

  const rawItems = parsed.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return null;
  }

  const items: StudyDeckItem[] = [];
  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const entry = rawItems[idx];
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;

    const question =
      typeof record.question === 'string' ? record.question.trim() : '';
    const rawOptions = Array.isArray(record.options)
      ? record.options.filter(
          (opt): opt is string => typeof opt === 'string' && opt.trim().length > 0
        )
      : [];

    if (!question || rawOptions.length < 2) continue;

    const rawCorrect =
      typeof record.correctIndex === 'number' && Number.isInteger(record.correctIndex)
        ? record.correctIndex
        : 0;
    const correctIndex =
      rawCorrect >= 0 && rawCorrect < rawOptions.length ? rawCorrect : 0;

    const hint = typeof record.hint === 'string' ? record.hint.trim() : '';
    const explanation =
      typeof record.explanation === 'string' ? record.explanation.trim() : '';
    const flashcardBackRaw =
      typeof record.flashcardBack === 'string' ? record.flashcardBack.trim() : '';
    const flashcardBack =
      flashcardBackRaw || rawOptions[correctIndex] || explanation;

    const id =
      typeof record.id === 'number' || typeof record.id === 'string'
        ? record.id
        : idx + 1;

    items.push({
      id,
      question,
      hint,
      options: rawOptions,
      correctIndex,
      explanation,
      flashcardBack,
    });
  }

  if (items.length === 0) return null;

  const title =
    typeof parsed.title === 'string' && parsed.title.trim()
      ? parsed.title.trim()
      : 'Latihan Interaktif';

  const normalizedTag = tag?.trim().toLowerCase() ?? '';
  const rawDefaultMode =
    typeof parsed.defaultMode === 'string'
      ? parsed.defaultMode.trim().toLowerCase()
      : '';
  const defaultMode: StudyDeckMode =
    rawDefaultMode === 'flashcards' ||
    rawDefaultMode === 'flashcard' ||
    normalizedTag.includes('flashcard')
      ? 'flashcards'
      : 'quiz';

  const difficulty =
    typeof parsed.difficulty === 'string' && parsed.difficulty.trim()
      ? parsed.difficulty.trim()
      : 'Menengah';

  return {
    title,
    defaultMode,
    difficulty,
    items,
  };
}

export function getDefaultStudyDeckState(
  defaultMode: StudyDeckMode
): StudyDeckPersistedState {
  return {
    mode: defaultMode,
    currentIndex: 0,
    answers: {},
    mastery: {},
    retryMissedIds: null,
    showSummary: false,
    filterUnmastered: false,
  };
}

export function loadStudyDeckState(
  deckKey: string,
  defaultMode: StudyDeckMode
): StudyDeckPersistedState {
  const fallback = getDefaultStudyDeckState(defaultMode);
  if (typeof window === 'undefined' || !deckKey) return fallback;
  try {
    const raw = localStorage.getItem(`${STUDY_DECK_STORAGE_PREFIX}${deckKey}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StudyDeckPersistedState>;
    return {
      mode: parsed.mode === 'flashcards' || parsed.mode === 'quiz' ? parsed.mode : defaultMode,
      currentIndex:
        typeof parsed.currentIndex === 'number' && parsed.currentIndex >= 0
          ? parsed.currentIndex
          : 0,
      answers:
        parsed.answers && typeof parsed.answers === 'object' && !Array.isArray(parsed.answers)
          ? parsed.answers
          : {},
      mastery:
        parsed.mastery && typeof parsed.mastery === 'object' && !Array.isArray(parsed.mastery)
          ? parsed.mastery
          : {},
      retryMissedIds: Array.isArray(parsed.retryMissedIds)
        ? parsed.retryMissedIds.filter((id): id is string => typeof id === 'string')
        : null,
      showSummary: Boolean(parsed.showSummary),
      filterUnmastered: Boolean(parsed.filterUnmastered),
    };
  } catch {
    return fallback;
  }
}

export function saveStudyDeckState(
  deckKey: string,
  state: StudyDeckPersistedState
): void {
  if (typeof window === 'undefined' || !deckKey) return;
  try {
    localStorage.setItem(
      `${STUDY_DECK_STORAGE_PREFIX}${deckKey}`,
      JSON.stringify(state)
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
