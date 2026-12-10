'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Layers,
  Lightbulb,
  Loader2,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  loadStudyDeckState,
  saveStudyDeckState,
  type FlashcardMastery,
  type StudyDeckData,
  type StudyDeckItem,
  type StudyDeckMode,
  type StudyDeckPersistedState,
} from '@/lib/studyDeck';

const ACTIVATE_DECK_EVENT = 'nyx-study-deck-activate';
let activeDeckRegistryKey: string | null = null;

interface StudyDeckProps {
  deckKey: string;
  data: StudyDeckData;
  isLatestAssistant?: boolean;
  onSendPrompt: (prompt: string) => void;
}

export function StudyDeckLoadingCard() {
  return (
    <div className="my-3 flex items-center gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3.5 text-sm text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300">
      <Loader2
        className="h-4 w-4 shrink-0 animate-spin text-blue-400"
        style={{ transformOrigin: 'center' }}
      />
      <span className="font-medium">Menyiapkan latihan interaktif...</span>
    </div>
  );
}

function getDifficultyBadgeClass(difficulty: string): string {
  const lower = difficulty.toLowerCase();
  if (lower.includes('mudah') || lower.includes('easy')) {
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  }
  if (lower.includes('sulit') || lower.includes('hard')) {
    return 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
  }
  return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
}

function getItemKey(item: StudyDeckItem): string {
  return String(item.id);
}

export function StudyDeck({
  deckKey,
  data,
  isLatestAssistant = false,
  onSendPrompt,
}: StudyDeckProps) {
  const [state, setState] = useState<StudyDeckPersistedState>(() =>
    loadStudyDeckState(deckKey, data.defaultMode)
  );
  const [showHint, setShowHint] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(activeDeckRegistryKey);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync persisted state when deckKey changes
  useEffect(() => {
    setState(loadStudyDeckState(deckKey, data.defaultMode));
    setShowHint(false);
    setIsFlipped(false);
  }, [deckKey, data.defaultMode]);

  // Persist state on change
  useEffect(() => {
    saveStudyDeckState(deckKey, state);
  }, [deckKey, state]);

  // Reset explicit deck selection when a newer assistant message becomes latest
  useEffect(() => {
    if (isLatestAssistant) {
      activeDeckRegistryKey = null;
      setActiveKey(null);
    }
  }, [isLatestAssistant]);

  // Listen for deck activation events across messages
  useEffect(() => {
    function handleActivate(event: Event) {
      const custom = event as CustomEvent<string>;
      activeDeckRegistryKey = custom.detail;
      setActiveKey(custom.detail);
    }
    window.addEventListener(ACTIVATE_DECK_EVENT, handleActivate);
    return () => window.removeEventListener(ACTIVATE_DECK_EVENT, handleActivate);
  }, []);

  function activateThisDeck() {
    if (activeDeckRegistryKey !== deckKey) {
      activeDeckRegistryKey = deckKey;
      window.dispatchEvent(
        new CustomEvent<string>(ACTIVATE_DECK_EVENT, { detail: deckKey })
      );
    }
  }

  const isDeckActive =
    activeKey !== null ? activeKey === deckKey : isLatestAssistant;

  // Compute active items for Quiz mode (all items or filtered to missed items)
  const quizItems = useMemo(() => {
    if (!state.retryMissedIds || state.retryMissedIds.length === 0) {
      return data.items;
    }
    const missedSet = new Set(state.retryMissedIds);
    const filtered = data.items.filter((item) => missedSet.has(getItemKey(item)));
    return filtered.length > 0 ? filtered : data.items;
  }, [data.items, state.retryMissedIds]);

  // Compute active items for Flashcard mode (all or unmastered)
  const flashcardItems = useMemo(() => {
    if (!state.filterUnmastered) return data.items;
    const unmastered = data.items.filter(
      (item) => state.mastery[getItemKey(item)] !== 'mastered'
    );
    return unmastered.length > 0 ? unmastered : data.items;
  }, [data.items, state.filterUnmastered, state.mastery]);

  const activeItems = state.mode === 'quiz' ? quizItems : flashcardItems;
  const safeIndex = Math.min(
    Math.max(0, state.currentIndex),
    Math.max(0, activeItems.length - 1)
  );
  const currentItem = activeItems[safeIndex];
  const currentItemKey = currentItem ? getItemKey(currentItem) : '';
  const selectedOption =
    currentItemKey && currentItemKey in state.answers
      ? state.answers[currentItemKey]
      : undefined;
  const isAnswered = selectedOption !== undefined;

  // Quiz score calculations over active quizItems
  const quizStats = useMemo(() => {
    let correct = 0;
    let answered = 0;
    const missed: StudyDeckItem[] = [];
    for (const item of quizItems) {
      const key = getItemKey(item);
      if (key in state.answers) {
        answered += 1;
        if (state.answers[key] === item.correctIndex) {
          correct += 1;
        } else {
          missed.push(item);
        }
      } else {
        missed.push(item);
      }
    }
    const total = quizItems.length;
    const percentage = total > 0 ? Math.round((correct / total) * 100) : 0;
    return { correct, answered, total, percentage, missed };
  }, [quizItems, state.answers]);

  // Flashcard mastery counts
  const masteryStats = useMemo(() => {
    let mastered = 0;
    let review = 0;
    for (const item of data.items) {
      const status = state.mastery[getItemKey(item)];
      if (status === 'mastered') mastered += 1;
      else if (status === 'review') review += 1;
    }
    const unmastered = data.items.length - mastered;
    return { mastered, review, unmastered };
  }, [data.items, state.mastery]);

  function handleSelectOption(optionIndex: number) {
    if (!currentItem || isAnswered) return;
    activateThisDeck();
    const key = getItemKey(currentItem);
    setState((prev) => ({
      ...prev,
      answers: { ...prev.answers, [key]: optionIndex },
    }));
  }

  function handleModeChange(nextMode: StudyDeckMode) {
    activateThisDeck();
    setShowHint(false);
    setIsFlipped(false);
    setState((prev) => ({
      ...prev,
      mode: nextMode,
      currentIndex: 0,
      showSummary: false,
    }));
  }

  function handleNext() {
    activateThisDeck();
    setShowHint(false);
    setIsFlipped(false);
    if (state.mode === 'quiz' && safeIndex >= activeItems.length - 1) {
      setState((prev) => ({ ...prev, showSummary: true }));
      return;
    }
    setState((prev) => ({
      ...prev,
      currentIndex: Math.min(activeItems.length - 1, safeIndex + 1),
    }));
  }

  function handlePrev() {
    activateThisDeck();
    setShowHint(false);
    setIsFlipped(false);
    if (state.mode === 'quiz' && state.showSummary) {
      setState((prev) => ({
        ...prev,
        showSummary: false,
        currentIndex: Math.max(0, activeItems.length - 1),
      }));
      return;
    }
    setState((prev) => ({
      ...prev,
      currentIndex: Math.max(0, safeIndex - 1),
    }));
  }

  function handleRetryMissed() {
    activateThisDeck();
    setShowHint(false);
    const missedIds = quizStats.missed.map((item) => getItemKey(item));
    if (missedIds.length === 0) {
      // Restart full quiz if user got 100%
      setState((prev) => ({
        ...prev,
        answers: {},
        retryMissedIds: null,
        currentIndex: 0,
        showSummary: false,
      }));
      return;
    }
    setState((prev) => {
      const nextAnswers = { ...prev.answers };
      for (const id of missedIds) {
        delete nextAnswers[id];
      }
      return {
        ...prev,
        answers: nextAnswers,
        retryMissedIds: missedIds,
        currentIndex: 0,
        showSummary: false,
      };
    });
  }

  function handleResetFullQuiz() {
    activateThisDeck();
    setShowHint(false);
    setState((prev) => ({
      ...prev,
      answers: {},
      retryMissedIds: null,
      currentIndex: 0,
      showSummary: false,
    }));
  }

  function handleDeepenMissed() {
    const missed = quizStats.missed;
    if (missed.length === 0) {
      onSendPrompt(
        `Jelaskan lebih mendalam konsep-konsep kunci dari topik "${data.title}" beserta contoh aplikasinya.`
      );
      return;
    }
    const summaryList = missed
      .slice(0, 5)
      .map((item, idx) => `${idx + 1}. ${item.question}`)
      .join('\n');
    onSendPrompt(
      `Saya masih keliru pada beberapa soal di "${data.title}". Tolong jelaskan materi berikut lebih mendalam agar saya benar-benar paham:\n${summaryList}`
    );
  }

  function handleHarderQuiz() {
    onSendPrompt(
      `Buatkan kuis lanjutan yang lebih sulit (tingkat Sulit/Analisis) tentang topik "${data.title}" dengan soal-soal baru.`
    );
  }

  function handleRateFlashcard(rating: FlashcardMastery) {
    if (!currentItem) return;
    activateThisDeck();
    const key = getItemKey(currentItem);
    setState((prev) => ({
      ...prev,
      mastery: { ...prev.mastery, [key]: rating },
    }));
    // Advance smoothly to next card if available
    if (safeIndex < activeItems.length - 1) {
      setIsFlipped(false);
      setShowHint(false);
      setState((prev) => ({
        ...prev,
        mastery: { ...prev.mastery, [key]: rating },
        currentIndex: safeIndex + 1,
      }));
    }
  }

  // Keyboard-first controls when this deck is active & chat textarea is not focused
  useEffect(() => {
    if (!isDeckActive) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const activeEl = document.activeElement as HTMLElement | null;
      const isEditing = (el: HTMLElement | null) =>
        Boolean(
          el &&
            (el.tagName === 'INPUT' ||
              el.tagName === 'TEXTAREA' ||
              el.tagName === 'SELECT' ||
              el.isContentEditable ||
              el.dataset.messageEdit === 'true')
        );

      if (isEditing(target) || isEditing(activeEl)) return;
      if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return;

      const key = e.key.toLowerCase();

      if (key === 'h') {
        if (currentItem?.hint && !(state.mode === 'quiz' && state.showSummary)) {
          e.preventDefault();
          setShowHint((prev) => !prev);
        }
        return;
      }

      if (state.mode === 'flashcards') {
        if (e.code === 'Space' || key === 'f') {
          e.preventDefault();
          setIsFlipped((prev) => !prev);
          return;
        }
      }

      if (state.mode === 'quiz' && !state.showSummary && currentItem) {
        const letterIdx = ['a', 'b', 'c', 'd'].indexOf(key);
        const numIdx = ['1', '2', '3', '4'].indexOf(key);
        const chosen = letterIdx >= 0 ? letterIdx : numIdx;
        if (chosen >= 0 && chosen < currentItem.options.length) {
          e.preventDefault();
          if (!isAnswered) {
            handleSelectOption(chosen);
          }
          return;
        }
      }

      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (state.mode === 'quiz' && state.showSummary) return;
        e.preventDefault();
        handleNext();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  if (!currentItem && !(state.mode === 'quiz' && state.showSummary)) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      onClick={activateThisDeck}
      className={`my-3 overflow-hidden rounded-2xl border transition-colors shadow-sm ${
        isDeckActive
          ? 'border-blue-500/40 bg-white dark:border-blue-500/35 dark:bg-zinc-900/95'
          : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/85'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-200 bg-zinc-50/90 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/60">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {data.title}
            </h3>
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${getDifficultyBadgeClass(
                data.difficulty
              )}`}
            >
              {data.difficulty}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            <span>
              {state.mode === 'quiz'
                ? state.showSummary
                  ? `Evaluasi (${quizStats.total} Soal)`
                  : `Soal ${safeIndex + 1} dari ${activeItems.length}`
                : `Kartu ${safeIndex + 1} dari ${activeItems.length}`}
            </span>
            {state.mode === 'quiz' ? (
              <span className="font-medium text-blue-600 dark:text-blue-400">
                Skor: {quizStats.correct} / {quizStats.total}
              </span>
            ) : (
              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                Paham: {masteryStats.mastered} / {data.items.length}
              </span>
            )}
            {state.mode === 'quiz' && state.retryMissedIds && (
              <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                Mode Ulang Soal Salah
              </span>
            )}
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center rounded-xl border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => handleModeChange('quiz')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              state.mode === 'quiz'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            Quiz
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('flashcards')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              state.mode === 'flashcards'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Flashcard
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5">
        {state.mode === 'quiz' ? (
          state.showSummary ? (
            /* Final Evaluation Summary Card */
            <div className="space-y-4">
              <div className="flex flex-col items-center rounded-2xl border border-zinc-200 bg-zinc-50/70 px-4 py-6 text-center dark:border-zinc-800 dark:bg-zinc-950/50">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                  <Trophy className="h-6 w-6" />
                </div>
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Hasil Akhir
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-zinc-900 dark:text-zinc-100">
                    {quizStats.correct} / {quizStats.total}
                  </span>
                  <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-sm font-semibold text-blue-600 dark:text-blue-400">
                    {quizStats.percentage}%
                  </span>
                </div>
                <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                  {quizStats.percentage === 100
                    ? 'Sempurna! Semua soal berhasil dijawab dengan benar.'
                    : quizStats.percentage >= 70
                      ? 'Bagus! Tinggal perdalam beberapa bagian yang masih keliru.'
                      : 'Terus berlatih! Tinjau kembali materi yang belum tepat.'}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={handleRetryMissed}
                  className="flex items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {quizStats.missed.length > 0
                    ? `Ulangi Soal Salah (${quizStats.missed.length})`
                    : 'Ulangi Semua Soal'}
                </button>
                <button
                  type="button"
                  onClick={handleDeepenMissed}
                  className="flex items-center justify-center gap-2 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-2.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/20"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Perdalam Materi Salah
                </button>
                <button
                  type="button"
                  onClick={handleHarderQuiz}
                  className="flex items-center justify-center gap-2 rounded-xl border border-purple-500/30 bg-purple-500/10 px-3 py-2.5 text-xs font-medium text-purple-700 transition-colors hover:bg-purple-500/15 dark:text-purple-300 dark:hover:bg-purple-500/20"
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  Soal Lebih Sulit
                </button>
              </div>

              {state.retryMissedIds && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleResetFullQuiz}
                    className="text-xs text-zinc-500 underline underline-offset-2 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                  >
                    Reset seluruh kuis ({data.items.length} soal)
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Active Quiz Question */
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium leading-relaxed text-zinc-900 sm:text-[15px] dark:text-zinc-100">
                  {currentItem.question}
                </p>
                {currentItem.hint && (
                  <button
                    type="button"
                    onClick={() => setShowHint((prev) => !prev)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      showHint
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-300 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>Hint</span>
                    <kbd className="rounded bg-black/5 px-1 py-0.2 font-mono text-[10px] dark:bg-white/10">
                      H
                    </kbd>
                  </button>
                )}
              </div>

              {showHint && currentItem.hint && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
                  <span className="font-semibold">Petunjuk: </span>
                  {currentItem.hint}
                </div>
              )}

              {/* Options */}
              <div
                className={`grid gap-2 ${
                  currentItem.options.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1'
                }`}
              >
                {currentItem.options.map((option, optIdx) => {
                  const letter = String.fromCharCode(65 + optIdx);
                  const isCorrectOption = optIdx === currentItem.correctIndex;
                  const isSelected = selectedOption === optIdx;

                  let optionStyle =
                    'border-zinc-200 bg-zinc-50/70 text-zinc-800 hover:border-blue-400 hover:bg-blue-50/50 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-200 dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10';
                  let badgeStyle =
                    'border-zinc-300 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300';

                  if (isAnswered) {
                    if (isCorrectOption) {
                      optionStyle =
                        'border-emerald-500/60 bg-emerald-500/10 text-emerald-900 dark:border-emerald-500/50 dark:bg-emerald-500/15 dark:text-emerald-100';
                      badgeStyle =
                        'border-emerald-500 bg-emerald-500 text-white';
                    } else if (isSelected) {
                      optionStyle =
                        'border-rose-500/60 bg-rose-500/10 text-rose-900 dark:border-rose-500/50 dark:bg-rose-500/15 dark:text-rose-100';
                      badgeStyle = 'border-rose-500 bg-rose-500 text-white';
                    } else {
                      optionStyle =
                        'border-zinc-200/70 bg-zinc-50/40 text-zinc-400 opacity-70 dark:border-zinc-800/60 dark:bg-zinc-950/20 dark:text-zinc-500';
                    }
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => handleSelectOption(optIdx)}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm transition-all ${optionStyle} ${
                        isAnswered ? 'cursor-default' : 'cursor-pointer'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold ${badgeStyle}`}
                        >
                          {letter}
                        </span>
                        <span className="leading-snug">{option}</span>
                      </span>
                      {isAnswered && isCorrectOption && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                      )}
                      {isAnswered && isSelected && !isCorrectOption && (
                        <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Explanation callout */}
              {isAnswered && currentItem.explanation && (
                <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 px-3.5 py-3 text-xs leading-relaxed text-zinc-700 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-zinc-200">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Pembahasan</span>
                  </div>
                  <p>{currentItem.explanation}</p>
                </div>
              )}
            </div>
          )
        ) : (
          /* Flashcard Mode */
          <div className="space-y-4">
            {/* Filter bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      filterUnmastered: false,
                      currentIndex: 0,
                    }))
                  }
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    !state.filterUnmastered
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                  }`}
                >
                  Semua ({data.items.length})
                </button>
                <button
                  type="button"
                  disabled={masteryStats.unmastered === 0}
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      filterUnmastered: true,
                      currentIndex: 0,
                    }))
                  }
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    state.filterUnmastered
                      ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-zinc-950'
                      : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                  }`}
                >
                  Belum Paham ({masteryStats.unmastered})
                </button>
              </div>

              {currentItem.hint && !isFlipped && (
                <button
                  type="button"
                  onClick={() => setShowHint((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    showHint
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>Hint</span>
                  <kbd className="rounded bg-black/5 px-1 font-mono text-[10px] dark:bg-white/10">
                    H
                  </kbd>
                </button>
              )}
            </div>

            {showHint && currentItem.hint && !isFlipped && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
                <span className="font-semibold">Petunjuk: </span>
                {currentItem.hint}
              </div>
            )}

            {/* Flip Card */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setIsFlipped((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.code === 'Space') {
                  e.preventDefault();
                  setIsFlipped((prev) => !prev);
                }
              }}
              className={`min-h-[170px] cursor-pointer rounded-2xl border p-5 transition-all flex flex-col justify-between ${
                isFlipped
                  ? 'border-blue-500/40 bg-blue-500/5 dark:border-blue-500/35 dark:bg-blue-500/10'
                  : 'border-zinc-200 bg-zinc-50/80 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950/60 dark:hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <span>{isFlipped ? 'Jawaban & Konsep' : 'Pertanyaan'}</span>
                {state.mastery[currentItemKey] && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      state.mastery[currentItemKey] === 'mastered'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {state.mastery[currentItemKey] === 'mastered'
                      ? 'Sudah Paham'
                      : 'Perlu Diulang'}
                  </span>
                )}
              </div>

              <div className="my-4 space-y-2.5">
                {isFlipped ? (
                  <>
                    <p className="text-sm font-semibold leading-relaxed text-zinc-900 sm:text-[15px] dark:text-zinc-100">
                      {currentItem.flashcardBack}
                    </p>
                    {currentItem.explanation &&
                      currentItem.explanation !== currentItem.flashcardBack && (
                        <p className="border-t border-zinc-200/80 pt-2.5 text-xs leading-relaxed text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
                          {currentItem.explanation}
                        </p>
                      )}
                  </>
                ) : (
                  <p className="text-center text-sm font-medium leading-relaxed text-zinc-900 sm:text-base dark:text-zinc-100">
                    {currentItem.question}
                  </p>
                )}
              </div>

              <p className="text-center text-[11px] text-zinc-400 dark:text-zinc-500">
                {isFlipped
                  ? 'Klik kartu atau tekan [Space] untuk melihat pertanyaan'
                  : 'Klik kartu atau tekan [Space] untuk membalik'}
              </p>
            </div>

            {/* Self-rating buttons on back */}
            {isFlipped && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleRateFlashcard('review')}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-500/20 dark:text-amber-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Perlu Diulang
                </button>
                <button
                  type="button"
                  onClick={() => handleRateFlashcard('mastered')}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-500/20 dark:text-emerald-200"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Sudah Paham
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer: Navigation & Keycap Hints */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 bg-zinc-50/70 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/50">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safeIndex === 0 && !(state.mode === 'quiz' && state.showSummary)}
            onClick={handlePrev}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Sebelumnya</span>
          </button>
          {!(state.mode === 'quiz' && state.showSummary) && (
            <button
              type="button"
              disabled={
                state.mode === 'flashcards' && safeIndex >= activeItems.length - 1
              }
              onClick={handleNext}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <span>
                {state.mode === 'quiz' && safeIndex >= activeItems.length - 1
                  ? 'Lihat Hasil'
                  : 'Berikutnya'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Keycap discoverability badges */}
        <div className="hidden flex-wrap items-center gap-2 text-[10px] text-zinc-500 sm:flex dark:text-zinc-400">
          {state.mode === 'quiz' ? (
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-zinc-300 bg-white px-1 py-0.5 font-mono dark:border-zinc-700 dark:bg-zinc-900">
                A-D
              </kbd>
              <span>Jawab</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-zinc-300 bg-white px-1 py-0.5 font-mono dark:border-zinc-700 dark:bg-zinc-900">
                Space
              </kbd>
              <span>Balik</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-zinc-300 bg-white px-1 py-0.5 font-mono dark:border-zinc-700 dark:bg-zinc-900">
              H
            </kbd>
            <span>Hint</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-zinc-300 bg-white px-1 py-0.5 font-mono dark:border-zinc-700 dark:bg-zinc-900">
              Enter
            </kbd>
            <span>Lanjut</span>
          </span>
        </div>
      </div>
    </div>
  );
}
