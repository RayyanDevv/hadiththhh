import {
  CANONICAL_HADITH_TEXT,
  CognitivePhase,
  Exercise,
  HADITH_STAGES,
  HadithStage,
} from '../data/hadithJibril';

import type { VoiceId, VoiceSource } from './speechPrompt';
import type {
  MnemonicTier,
  MnemonicTierEvaluation,
  PassageTierProgress,
} from './mnemonicEngine';
import {
  computeNextFlashcardState,
  resolveEffectiveFSRSOutcome,
  type FlashcardProgress,
  type FlashcardRating,
  type SilentConfidenceTelemetry,
} from './flashcardEngine';

export interface ScheduledReviewItem {
  exerciseId: string;
  fromStageId: string;
  targetStageOrder: number;
}

export interface UserProgress {
  completedStageIds: string[];
  xp: number;
  streakDays: number;
  lastPracticedDate: string | null;
  bestAccuracyByStage: Record<string, number>;
  passageProgressByStage: Record<string, PassageTierProgress>;
  scheduledReviews: ScheduledReviewItem[];
  currentDay: number;
  newCardsIntroducedDay: number;
  newCardsIntroducedCount: number;
  flashcardStates: Record<string, FlashcardProgress>;
  chainBossPassed: boolean;
  chainBossBestScore: number;
  typingChallengeEnabled: boolean;
  soundEnabled: boolean;
  autoReadVoice: boolean;
  voiceName: VoiceId;
  voiceSource: VoiceSource;
  fajrAmbienceEnabled: boolean;
  tashkeelEnabled: boolean;
}

export interface LessonSessionState {
  stageId: string;
  queue: Exercise[];
  currentIndex: number;
  totalInitialCount: number;
  completedUniqueIds: string[];
  mistakesCount: number;
  hearts: number;
  maxHearts: number;
  combo: number;
  maxCombo: number;
  earnedXp: number;
  missCountByExerciseId: Record<string, number>;
  deferredExerciseIds: string[];
  scheduledSourceIds: string[];
  phase: 'preview' | 'playing' | 'summary';
}

export const INITIAL_USER_PROGRESS: UserProgress = {
  completedStageIds: [],
  xp: 0,
  streakDays: 1,
  lastPracticedDate: null,
  bestAccuracyByStage: {},
  passageProgressByStage: {},
  scheduledReviews: [],
  currentDay: 1,
  newCardsIntroducedDay: 1,
  newCardsIntroducedCount: 0,
  flashcardStates: {},
  chainBossPassed: false,
  chainBossBestScore: 0,
  typingChallengeEnabled: false,
  soundEnabled: true,
  autoReadVoice: true,
  voiceName: 'Charon',
  voiceSource: 'neural',
  fajrAmbienceEnabled: true,
  tashkeelEnabled: true,
};

export function stripArabicTashkeel(input: string): string {
  return input.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
}

export function formatHadithText(input: string, tashkeelEnabled: boolean): string {
  return tashkeelEnabled ? input : stripArabicTashkeel(input);
}

export function normalizeArabicSpacing(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

export function reconstructHadithFromStages(stages: HadithStage[] = HADITH_STAGES): string {
  const coreStages = stages.filter((s) => !s.isMasterReview);
  return normalizeArabicSpacing(coreStages.map((s) => s.text).join(' '));
}

export function verifyCanonicalHadithIntegrity(): boolean {
  return reconstructHadithFromStages() === normalizeArabicSpacing(CANONICAL_HADITH_TEXT);
}

export function isStageUnlocked(stage: HadithStage, completedStageIds: string[]): boolean {
  if (stage.order === 1) return true;
  const previousStage = HADITH_STAGES.find((s) => s.order === stage.order - 1);
  if (!previousStage) return true;
  return completedStageIds.includes(previousStage.id);
}

export function getActiveStage(completedStageIds: string[]): HadithStage {
  for (const stage of HADITH_STAGES) {
    if (!completedStageIds.includes(stage.id) && isStageUnlocked(stage, completedStageIds)) {
      return stage;
    }
  }
  return HADITH_STAGES[HADITH_STAGES.length - 1];
}

export function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getCognitivePhaseLabel(phase: CognitivePhase): string {
  switch (phase) {
    case 'encoding':
      return '١ · الفهم العام';
    case 'recall':
      return '٢ · التذكّر في السياق';
    case 'reconstruction':
      return '٣ · تركيب المقاطع';
    case 'synthesis':
      return '٤ · التثبيت والربط';
  }
}

export function getDueScheduledExercises(
  progress: UserProgress,
  stage: HadithStage,
  allStages: HadithStage[] = HADITH_STAGES
): Exercise[] {
  const due = (progress.scheduledReviews ?? []).filter(
    (item) =>
      item.targetStageOrder <= stage.order &&
      !stage.exercises.some((ex) => ex.id === item.exerciseId)
  );
  if (due.length === 0) return [];

  const allExercises = allStages.flatMap((s) => s.exercises);
  const resolved: Exercise[] = [];
  for (const item of due.slice(0, 2)) {
    const found = allExercises.find((ex) => ex.id === item.exerciseId);
    if (found) resolved.push(found);
  }
  return resolved;
}

export function createLessonSession(
  stage: HadithStage,
  skipPreview = false,
  scheduledExercises: Exercise[] = []
): LessonSessionState {
  const combinedQueue = [...stage.exercises, ...scheduledExercises];
  return {
    stageId: stage.id,
    queue: combinedQueue,
    currentIndex: 0,
    totalInitialCount: combinedQueue.length,
    completedUniqueIds: [],
    mistakesCount: 0,
    hearts: 5,
    maxHearts: 5,
    combo: 0,
    maxCombo: 0,
    earnedXp: 0,
    missCountByExerciseId: {},
    deferredExerciseIds: [],
    scheduledSourceIds: scheduledExercises.map((e) => e.id),
    phase: skipPreview || stage.isMasterReview ? 'playing' : 'preview',
  };
}

export interface WordOrderPartialCreditResult {
  isExact: boolean;
  lockedIndices: number[];
  misplacedIndices: number[];
}

export function evaluateWordOrderPartialCredit(
  correctTokens: string[],
  placedSlots: (string | null)[]
): WordOrderPartialCreditResult {
  const lockedIndices: number[] = [];
  const misplacedIndices: number[] = [];

  for (let i = 0; i < correctTokens.length; i++) {
    const placed = placedSlots[i];
    if (!placed) continue;
    const isMatch =
      normalizeArabicSpacing(stripArabicTashkeel(placed)) ===
      normalizeArabicSpacing(stripArabicTashkeel(correctTokens[i]));
    if (isMatch) {
      lockedIndices.push(i);
    } else {
      misplacedIndices.push(i);
    }
  }

  const isExact =
    placedSlots.length === correctTokens.length &&
    lockedIndices.length === correctTokens.length &&
    misplacedIndices.length === 0;

  return { isExact, lockedIndices, misplacedIndices };
}

export interface AdaptiveExerciseView {
  showHint: boolean;
  isSteppedDown: boolean;
  steppedDownKind: 'two_choice' | 'guided_cloze' | null;
  twoOptions: string[];
  guidedCloze?: {
    beforeBlank: string;
    afterBlank: string;
    correctAnswer: string;
    options: [string, string];
  };
  pairStepDownPrompt?: {
    rightText: string;
    correctAnswer: string;
    options: [string, string];
  };
}

export function getAdaptiveExerciseView(
  exercise: Exercise,
  missCount: number
): AdaptiveExerciseView {
  const showHint = missCount >= 1;
  const isSteppedDown = missCount >= 2;

  if (!isSteppedDown) {
    return {
      showHint,
      isSteppedDown: false,
      steppedDownKind: null,
      twoOptions: [],
    };
  }

  switch (exercise.type) {
    case 'comprehension':
    case 'fill_blank':
    case 'complete_reply': {
      const firstDistractor =
        exercise.options.find(
          (opt) =>
            normalizeArabicSpacing(stripArabicTashkeel(opt)) !==
            normalizeArabicSpacing(stripArabicTashkeel(exercise.correctAnswer))
        ) ?? exercise.options[0];
      return {
        showHint: true,
        isSteppedDown: true,
        steppedDownKind: 'two_choice',
        twoOptions: [exercise.correctAnswer, firstDistractor],
      };
    }
    case 'word_order': {
      return {
        showHint: true,
        isSteppedDown: true,
        steppedDownKind: 'guided_cloze',
        twoOptions: [...exercise.stepDownCloze.options],
        guidedCloze: exercise.stepDownCloze,
      };
    }
    case 'match_pairs': {
      const p0 = exercise.pairs[0];
      const p1 = exercise.pairs[1] ?? exercise.pairs[0];
      return {
        showHint: true,
        isSteppedDown: true,
        steppedDownKind: 'two_choice',
        twoOptions: [p0.leftText, p1.leftText],
        pairStepDownPrompt: {
          rightText: p0.rightText,
          correctAnswer: p0.leftText,
          options: [p0.leftText, p1.leftText],
        },
      };
    }
  }
}

export function evaluateAnswer(
  exercise: Exercise,
  answer: string | string[] | Record<string, string>,
  missCount = 0
): boolean {
  if (missCount >= 2) {
    const adaptive = getAdaptiveExerciseView(exercise, missCount);
    if (adaptive.isSteppedDown && typeof answer === 'string') {
      if (exercise.type === 'word_order' && adaptive.guidedCloze) {
        return (
          normalizeArabicSpacing(stripArabicTashkeel(answer)) ===
          normalizeArabicSpacing(stripArabicTashkeel(adaptive.guidedCloze.correctAnswer))
        );
      }
      if (exercise.type === 'match_pairs' && adaptive.pairStepDownPrompt) {
        return (
          normalizeArabicSpacing(stripArabicTashkeel(answer)) ===
          normalizeArabicSpacing(stripArabicTashkeel(adaptive.pairStepDownPrompt.correctAnswer))
        );
      }
    }
  }

  switch (exercise.type) {
    case 'comprehension':
    case 'fill_blank':
    case 'complete_reply': {
      if (typeof answer !== 'string') return false;
      return (
        normalizeArabicSpacing(stripArabicTashkeel(answer)) ===
        normalizeArabicSpacing(stripArabicTashkeel(exercise.correctAnswer))
      );
    }
    case 'word_order': {
      if (!Array.isArray(answer)) return false;
      if (answer.length !== exercise.correctTokens.length) return false;
      return exercise.correctTokens.every(
        (token, idx) =>
          normalizeArabicSpacing(stripArabicTashkeel(token)) ===
          normalizeArabicSpacing(stripArabicTashkeel(answer[idx]))
      );
    }
    case 'match_pairs': {
      if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return false;
      return exercise.pairs.every((pair) => answer[pair.id] === pair.id);
    }
  }
}

export function advanceLessonSession(
  session: LessonSessionState,
  isCorrect: boolean
): LessonSessionState {
  const currentExercise = session.queue[session.currentIndex];
  if (!currentExercise) {
    return { ...session, phase: 'summary' };
  }

  let nextQueue = [...session.queue];
  let nextCompleted = [...session.completedUniqueIds];
  let nextCombo = session.combo;
  let nextMaxCombo = session.maxCombo;
  let nextMistakes = session.mistakesCount;
  let nextHearts = session.hearts;
  let nextXp = session.earnedXp;
  const nextMissMap = { ...session.missCountByExerciseId };
  let nextDeferred = [...session.deferredExerciseIds];

  if (isCorrect) {
    if (!nextCompleted.includes(currentExercise.id)) {
      nextCompleted.push(currentExercise.id);
    }
    nextCombo += 1;
    nextMaxCombo = Math.max(nextMaxCombo, nextCombo);
    const comboBonus = nextCombo >= 3 ? 5 : 0;
    nextXp += 10 + comboBonus;
  } else {
    nextCombo = 0;
    nextMistakes += 1;
    // Bonus mastery streak shield: softens down to 0 without ever locking out the learner
    nextHearts = Math.max(0, nextHearts - 1);
    const nextMissesForItem = (nextMissMap[currentExercise.id] ?? 0) + 1;
    nextMissMap[currentExercise.id] = nextMissesForItem;
    if (nextMissesForItem >= 2 && !nextDeferred.includes(currentExercise.id)) {
      nextDeferred = [...nextDeferred, currentExercise.id];
    }
    // Re-queue for guided retry (with hint on 1st miss, 2-option step-down on 2nd miss)
    nextQueue.push(currentExercise);
  }

  const nextIndex = session.currentIndex + 1;
  const isFinished = nextIndex >= nextQueue.length;

  return {
    ...session,
    queue: nextQueue,
    currentIndex: nextIndex,
    completedUniqueIds: nextCompleted,
    mistakesCount: nextMistakes,
    hearts: nextHearts,
    combo: nextCombo,
    maxCombo: nextMaxCombo,
    earnedXp: nextXp,
    missCountByExerciseId: nextMissMap,
    deferredExerciseIds: nextDeferred,
    phase: isFinished ? 'summary' : 'playing',
  };
}

export function calculateLessonAccuracy(session: LessonSessionState): number {
  const totalAttempts = session.completedUniqueIds.length + session.mistakesCount;
  if (totalAttempts === 0) return 100;
  return Math.round((session.completedUniqueIds.length / totalAttempts) * 100);
}

export function recordStageCompletion(
  progress: UserProgress,
  stage: HadithStage,
  session: LessonSessionState,
  todayIso: string
): UserProgress {
  const isReinforcement = stage.id.startsWith('reinforcement-');
  const completedStageIds =
    isReinforcement || progress.completedStageIds.includes(stage.id)
      ? progress.completedStageIds
      : [...progress.completedStageIds, stage.id];

  const accuracy = calculateLessonAccuracy(session);
  const nextBestAccuracyByStage = { ...progress.bestAccuracyByStage };

  if (isReinforcement) {
    const drilledStageIds = Array.from(
      new Set(session.queue.map((ex) => ex.stageId))
    );
    for (const sId of drilledStageIds) {
      const prev = nextBestAccuracyByStage[sId] ?? 0;
      nextBestAccuracyByStage[sId] = Math.max(prev, accuracy);
    }
  } else {
    const prevBest = nextBestAccuracyByStage[stage.id] ?? 0;
    nextBestAccuracyByStage[stage.id] = Math.max(prevBest, accuracy);
  }

  let streakDays = progress.streakDays;
  if (progress.lastPracticedDate && progress.lastPracticedDate !== todayIso) {
    const prevDate = new Date(progress.lastPracticedDate);
    const currDate = new Date(todayIso);
    const diffDays = Math.round(
      (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    streakDays = diffDays === 1 ? progress.streakDays + 1 : 1;
  } else if (!progress.lastPracticedDate) {
    streakDays = 1;
  }

  const resolvedScheduled = new Set(
    [
      ...session.scheduledSourceIds,
      ...(isReinforcement ? session.completedUniqueIds : []),
    ].filter((id) => !session.deferredExerciseIds.includes(id))
  );
  const remainingScheduled = (progress.scheduledReviews ?? []).filter(
    (item) =>
      !resolvedScheduled.has(item.exerciseId) &&
      !session.deferredExerciseIds.includes(item.exerciseId)
  );

  const nextTargetOrder = stage.order < 7 ? stage.order + 1 : 7;
  const newlyScheduled: ScheduledReviewItem[] = session.deferredExerciseIds.map((exId) => ({
    exerciseId: exId,
    fromStageId: isReinforcement ? stage.exercises[0]?.stageId ?? 'stage-1' : stage.id,
    targetStageOrder: nextTargetOrder,
  }));

  const nextPassageMap = { ...(progress.passageProgressByStage ?? {}) };
  if (!isReinforcement) {
    const existing = nextPassageMap[stage.id] ?? {
      maxTierPassed: 0 as const,
      tierMasteryByTier: {},
      tierAccuracyByTier: {},
      tier4CleanPassed: false,
    };
    const nextTierMastery = {
      ...existing.tierMasteryByTier,
      [1]: Math.max(existing.tierMasteryByTier[1] ?? 0, Math.min(25, Math.round((25 * accuracy) / 100))),
    };
    const nextTierAcc = {
      ...existing.tierAccuracyByTier,
      [1]: Math.max(existing.tierAccuracyByTier[1] ?? 0, accuracy),
    };
    nextPassageMap[stage.id] = {
      ...existing,
      maxTierPassed: Math.max(existing.maxTierPassed, 1) as 0 | 1 | 2 | 3 | 4,
      tierMasteryByTier: nextTierMastery,
      tierAccuracyByTier: nextTierAcc,
    };
  }

  return {
    ...progress,
    completedStageIds,
    xp: progress.xp + session.earnedXp + stage.xpReward,
    streakDays,
    lastPracticedDate: todayIso,
    bestAccuracyByStage: nextBestAccuracyByStage,
    passageProgressByStage: nextPassageMap,
    scheduledReviews: [...remainingScheduled, ...newlyScheduled],
  };
}

export function recordPassageTierCompletion(
  progress: UserProgress,
  stage: HadithStage,
  evaluation: MnemonicTierEvaluation,
  todayIso: string
): UserProgress {
  const existingMap = progress.passageProgressByStage ?? {};
  const existing: PassageTierProgress = existingMap[stage.id] ?? {
    maxTierPassed: 0,
    tierMasteryByTier: {},
    tierAccuracyByTier: {},
    tier4CleanPassed: false,
  };

  const existingMastery = existing.tierMasteryByTier ?? {};
  const existingAccuracy = existing.tierAccuracyByTier ?? {};
  const nextMaxTier = Math.max(existing.maxTierPassed ?? 0, evaluation.tier) as
    | 0
    | 1
    | 2
    | 3
    | 4;
  const prevTierMastery = existingMastery[evaluation.tier] ?? 0;
  const prevTierAcc = existingAccuracy[evaluation.tier] ?? 0;

  const updatedEntry: PassageTierProgress = {
    maxTierPassed: nextMaxTier,
    tierMasteryByTier: {
      ...existingMastery,
      [evaluation.tier]: Math.max(prevTierMastery, evaluation.masteryAwardedPct),
    },
    tierAccuracyByTier: {
      ...existingAccuracy,
      [evaluation.tier]: Math.max(prevTierAcc, evaluation.accuracyPct),
    },
    tier4CleanPassed: Boolean(existing.tier4CleanPassed) || evaluation.tier4CleanPassed,
    coldRecallAccuracy:
      evaluation.coldRecallAccuracyPct !== null
        ? Math.max(existing.coldRecallAccuracy ?? 0, evaluation.coldRecallAccuracyPct)
        : existing.coldRecallAccuracy,
  };

  const completedStageIds = progress.completedStageIds.includes(stage.id)
    ? progress.completedStageIds
    : [...progress.completedStageIds, stage.id];

  const prevBest = progress.bestAccuracyByStage[stage.id] ?? 0;
  const nextBestAccuracyByStage = {
    ...progress.bestAccuracyByStage,
    [stage.id]: Math.max(prevBest, evaluation.accuracyPct),
  };

  let streakDays = progress.streakDays;
  if (progress.lastPracticedDate && progress.lastPracticedDate !== todayIso) {
    const prevDate = new Date(progress.lastPracticedDate);
    const currDate = new Date(todayIso);
    const diffDays = Math.round(
      (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    streakDays = diffDays === 1 ? progress.streakDays + 1 : 1;
  } else if (!progress.lastPracticedDate) {
    streakDays = 1;
  }

  const tierXpBonus: Record<MnemonicTier, number> = {
    1: 20,
    2: 35,
    3: 50,
    4: evaluation.tier4CleanPassed ? 80 : 40,
  };

  return {
    ...progress,
    completedStageIds,
    bestAccuracyByStage: nextBestAccuracyByStage,
    passageProgressByStage: {
      ...existingMap,
      [stage.id]: updatedEntry,
    },
    xp: progress.xp + tierXpBonus[evaluation.tier],
    streakDays,
    lastPracticedDate: todayIso,
  };
}

export function recordFlashcardRating(
  progress: UserProgress,
  cardId: string,
  rating: FlashcardRating,
  todayIso: string,
  telemetry?: SilentConfidenceTelemetry
): UserProgress {
  const existingMap = progress.flashcardStates ?? {};
  const prevCard = existingMap[cardId];
  const isNewCard = !prevCard;
  const currentDay = Math.max(1, progress.currentDay ?? 1);

  const { effectiveRating } = resolveEffectiveFSRSOutcome(rating, telemetry);
  const nextCard = computeNextFlashcardState(
    prevCard,
    cardId,
    rating,
    currentDay,
    telemetry
  );

  const sameIntroDay = progress.newCardsIntroducedDay === currentDay;
  const baseIntroCount = sameIntroDay ? progress.newCardsIntroducedCount ?? 0 : 0;
  const nextIntroCount = isNewCard ? baseIntroCount + 1 : baseIntroCount;

  const xpByRating: Record<FlashcardRating, number> = {
    again: 2,
    hard: 8,
    good: 12,
    easy: 18,
  };

  let streakDays = progress.streakDays;
  if (progress.lastPracticedDate && progress.lastPracticedDate !== todayIso) {
    const prevDate = new Date(progress.lastPracticedDate);
    const currDate = new Date(todayIso);
    const diffDays = Math.round(
      (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    streakDays = diffDays === 1 ? progress.streakDays + 1 : 1;
  } else if (!progress.lastPracticedDate) {
    streakDays = 1;
  }

  return {
    ...progress,
    flashcardStates: {
      ...existingMap,
      [cardId]: nextCard,
    },
    newCardsIntroducedDay: currentDay,
    newCardsIntroducedCount: nextIntroCount,
    xp: progress.xp + xpByRating[effectiveRating],
    streakDays,
    lastPracticedDate: todayIso,
  };
}

export function recordChainBossCompletion(
  progress: UserProgress,
  fluencyPct: number,
  todayIso: string
): UserProgress {
  const clampedScore = Math.max(0, Math.min(100, Math.round(fluencyPct)));
  const passed = clampedScore >= 70;

  let streakDays = progress.streakDays;
  if (progress.lastPracticedDate && progress.lastPracticedDate !== todayIso) {
    const prevDate = new Date(progress.lastPracticedDate);
    const currDate = new Date(todayIso);
    const diffDays = Math.round(
      (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    streakDays = diffDays === 1 ? progress.streakDays + 1 : 1;
  } else if (!progress.lastPracticedDate) {
    streakDays = 1;
  }

  return {
    ...progress,
    chainBossPassed: Boolean(progress.chainBossPassed) || passed,
    chainBossBestScore: Math.max(progress.chainBossBestScore ?? 0, clampedScore),
    xp: progress.xp + (passed ? 60 : 20),
    streakDays,
    lastPracticedDate: todayIso,
  };
}

export function advanceSimulatedDay(
  progress: UserProgress,
  days = 1
): UserProgress {
  const delta = Math.max(1, Math.round(days));
  const nextDay = Math.max(1, progress.currentDay ?? 1) + delta;
  return {
    ...progress,
    currentDay: nextDay,
    newCardsIntroducedDay: nextDay,
    newCardsIntroducedCount: 0,
  };
}

