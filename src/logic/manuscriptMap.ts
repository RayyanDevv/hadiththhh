import { Exercise, HADITH_STAGES, HadithStage } from '../data/hadithJibril';
import {
  CHAIN_BOSS_LINKS,
  HADITH_JIBRIL_FLASHCARDS,
} from '../data/hadithFlashcards';
import { NAWAWI_FORTY_HADITHS, NawawiHadithEntry } from '../data/nawawiForty';
import { formatHadithText, isStageUnlocked, UserProgress } from './lessonEngine';
import {
  buildDailyFlashcardQueue,
  DailyQueueSummary,
  getFlashcardMasteryContribution,
} from './flashcardEngine';
import {
  getPassageObjectiveSummary,
  getPassagePracticeText,
  getPassageScrollColorTier,
  MnemonicTier,
  ScrollMasteryColor,
} from './mnemonicEngine';

export const MASTERY_UNLOCK_THRESHOLD = 90;
export const CHAIN_BOSS_UNLOCK_PASSAGE_THRESHOLD = 70;

const ARABIC_NUMERALS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => ARABIC_NUMERALS[Number(d)] ?? d);
}

export type ChapterState = 'mastered' | 'active' | 'locked';

export interface ManuscriptChapterInfo {
  stage: HadithStage;
  state: ChapterState;
  unlocked: boolean;
  bestAccuracy: number | undefined;
  ctaLabel: string;
}

export interface LivingScrollPassageInfo {
  stage: HadithStage;
  order: number;
  title: string;
  subtitle: string;
  rawText: string;
  masteryPct: number;
  accuracyPct: number | null;
  maxTierPassed: 0 | 1 | 2 | 3 | 4;
  tier4CleanPassed: boolean;
  colorTier: ScrollMasteryColor;
  nextTier: MnemonicTier;
}

export function getChapterCtaLabel(
  state: ChapterState,
  hasCompletedAnyStage: boolean
): string {
  if (state === 'mastered') return 'مراجعة الفصل';
  if (state === 'active') {
    return hasCompletedAnyStage ? 'واصل الحفظ' : 'ابدأ المرحلة';
  }
  return 'فصل مقفل';
}

export function getStageOpeningExcerpt(
  rawText: string,
  tashkeelEnabled: boolean,
  maxChars = 112
): string {
  const formatted = formatHadithText(rawText, tashkeelEnabled).trim();
  if (formatted.length <= maxChars) return formatted;

  const slice = formatted.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const clipped = (lastSpace > 40 ? slice.slice(0, lastSpace) : slice).replace(
    /[،,:؛\s]+$/,
    ''
  );
  return `${clipped}...`;
}

export function buildManuscriptChapters(
  stages: HadithStage[],
  progress: UserProgress,
  activeStage: HadithStage
): ManuscriptChapterInfo[] {
  const hasCompletedAny = progress.completedStageIds.length > 0;
  return stages.map((stage) => {
    const isCompleted = progress.completedStageIds.includes(stage.id);
    const unlocked = isStageUnlocked(stage, progress.completedStageIds);
    const isCurrent = stage.id === activeStage.id && !isCompleted;
    const state: ChapterState = isCompleted
      ? 'mastered'
      : isCurrent || unlocked
      ? 'active'
      : 'locked';
    return {
      stage,
      state,
      unlocked,
      bestAccuracy: progress.bestAccuracyByStage[stage.id],
      ctaLabel: getChapterCtaLabel(state, hasCompletedAny),
    };
  });
}

export function buildLivingScrollPassages(
  progress: UserProgress,
  stages: HadithStage[] = HADITH_STAGES
): LivingScrollPassageInfo[] {
  const passageMap = progress.passageProgressByStage ?? {};
  return stages.map((stage) => {
    const legacyDone = progress.completedStageIds.includes(stage.id);
    const summary = getPassageObjectiveSummary(passageMap[stage.id], legacyDone);
    return {
      stage,
      order: stage.order,
      title: stage.title,
      subtitle: stage.subtitle,
      rawText: getPassagePracticeText(stage),
      masteryPct: summary.masteryPct,
      accuracyPct: summary.accuracyPct,
      maxTierPassed: summary.maxTierPassed,
      tier4CleanPassed: summary.tier4CleanPassed,
      colorTier: summary.colorTier,
      nextTier: summary.nextTier,
    };
  });
}

export type MasteryCtaKind = 'start' | 'continue' | 'reinforce' | 'mastered_review';

export interface HadithMasteryMetrics {
  accuracyPct: number;
  retentionPct: number;
  masteryPct: number;
  unlockThreshold: number;
  completedCount: number;
  blindClearedCount: number;
  totalCount: number;
  flashcardsPracticedCount: number;
  flashcardsMasteredCount: number;
  flashcardsTotalCount: number;
  currentPassageOrder: number;
  recommendedStage: HadithStage;
  recommendedTier: MnemonicTier;
  isAllStagesCompleted: boolean;
  isAllBlindRecallPassed: boolean;
  isChainBossUnlocked: boolean;
  isChainBossPassed: boolean;
  chainBossReadyPassagesCount: number;
  isUnlockedNextHadith: boolean;
  isNeedsReinforcement: boolean;
  weakestStage: HadithStage;
  ctaKind: MasteryCtaKind;
  ctaLabel: string;
}

export interface ChainBossPassageStatus {
  passageOrder: number;
  title: string;
  anchorOpening: string;
  masteryPct: number;
  isReady: boolean;
}

export interface ChainBossEligibility {
  unlocked: boolean;
  passed: boolean;
  bestScore: number;
  readyCount: number;
  totalLinks: number;
  passages: ChainBossPassageStatus[];
}

export function computeChainBossEligibility(
  progress: UserProgress,
  stages: HadithStage[] = HADITH_STAGES
): ChainBossEligibility {
  const fcMap = progress.flashcardStates ?? {};
  const passageMap = progress.passageProgressByStage ?? {};

  const passages: ChainBossPassageStatus[] = CHAIN_BOSS_LINKS.map((link) => {
    const cardMasteries = link.cardIds.map(
      (cid) => getFlashcardMasteryContribution(fcMap[cid]).masteryPct
    );
    const fcAvg =
      cardMasteries.length === 0
        ? 0
        : Math.round(cardMasteries.reduce((a, b) => a + b, 0) / cardMasteries.length);

    const matchedStage = stages.find((s) => s.order === link.passageOrder);
    const stageEntry = matchedStage ? passageMap[matchedStage.id] : undefined;
    const legacyDone = matchedStage
      ? progress.completedStageIds.includes(matchedStage.id)
      : false;
    const stageMastery = matchedStage
      ? getPassageObjectiveSummary(stageEntry, legacyDone).masteryPct
      : 0;

    const masteryPct = Math.max(fcAvg, stageMastery);
    return {
      passageOrder: link.passageOrder,
      title: link.title,
      anchorOpening: link.anchorOpening,
      masteryPct,
      isReady: masteryPct >= CHAIN_BOSS_UNLOCK_PASSAGE_THRESHOLD,
    };
  });

  const readyCount = passages.filter((p) => p.isReady).length;
  const unlocked = passages.length > 0 && readyCount === passages.length;

  return {
    unlocked,
    passed: Boolean(progress.chainBossPassed),
    bestScore: progress.chainBossBestScore ?? 0,
    readyCount,
    totalLinks: passages.length,
    passages,
  };
}

const RETENTION_BY_TIER: Record<0 | 1 | 2 | 3 | 4, number> = {
  0: 0,
  1: 20,
  2: 45,
  3: 70,
  4: 96,
};

function computeFlashcardDeckMastery(
  progress: UserProgress,
  chainBossUnlocked: boolean
): {
  hasFlashcardActivity: boolean;
  accuracyPct: number;
  retentionPct: number;
  masteryPct: number;
  practicedCount: number;
  tier3MasteredCount: number;
  totalCards: number;
} {
  const cards = HADITH_JIBRIL_FLASHCARDS;
  const totalCards = cards.length;
  const stateMap = progress.flashcardStates ?? {};
  const practicedStates = cards
    .map((c) => stateMap[c.id])
    .filter((s): s is NonNullable<typeof s> => Boolean(s) && (s.reps > 0 || s.lapses > 0));

  if (practicedStates.length === 0) {
    return {
      hasFlashcardActivity: false,
      accuracyPct: 0,
      retentionPct: 0,
      masteryPct: 0,
      practicedCount: 0,
      tier3MasteredCount: 0,
      totalCards,
    };
  }

  const totalReps = practicedStates.reduce((acc, s) => acc + s.reps, 0);
  const totalLapses = practicedStates.reduce((acc, s) => acc + s.lapses, 0);
  const totalAttempts = totalReps + totalLapses;
  const accuracyPct =
    totalAttempts === 0 ? 0 : Math.round((totalReps / totalAttempts) * 100);

  let retentionSum = 0;
  let masterySum = 0;
  let tier3MasteredCount = 0;
  const currentDay = Math.max(1, progress.currentDay ?? 1);
  let overdueCount = 0;

  for (const card of cards) {
    const st = stateMap[card.id];
    const contrib = getFlashcardMasteryContribution(st);
    retentionSum += contrib.retentionPct;
    masterySum += contrib.masteryPct;
    if (contrib.isTier3Mastered) {
      tier3MasteredCount += 1;
    }
    if (st && st.reps > 0 && st.dueDay < currentDay) {
      overdueCount += 1;
    }
  }

  const overduePenalty = Math.min(18, overdueCount * 3);
  const baseRetentionPct = Math.max(
    0,
    Math.min(100, Math.round(retentionSum / totalCards) - overduePenalty)
  );
  const retentionPct = progress.chainBossPassed
    ? Math.max(baseRetentionPct, Math.min(100, Math.round(baseRetentionPct * 0.7 + 30)))
    : baseRetentionPct;

  const rawMasteryAvg = Math.round(masterySum / totalCards);
  let masteryPct = Math.min(MASTERY_UNLOCK_THRESHOLD - 2, Math.max(0, rawMasteryAvg));
  if (progress.chainBossPassed && chainBossUnlocked) {
    const bossScore = Math.max(70, progress.chainBossBestScore || 94);
    masteryPct = Math.max(
      92,
      Math.min(100, Math.round(rawMasteryAvg * 0.65 + bossScore * 0.35))
    );
  }

  return {
    hasFlashcardActivity: true,
    accuracyPct,
    retentionPct,
    masteryPct,
    practicedCount: practicedStates.filter((s) => s.reps > 0).length,
    tier3MasteredCount,
    totalCards,
  };
}

export function computeHadithMasteryMetrics(
  progress: UserProgress,
  stages: HadithStage[] = HADITH_STAGES
): HadithMasteryMetrics {
  const totalCount = Math.max(1, stages.length);
  const passages = buildLivingScrollPassages(progress, stages);
  const passageMap = progress.passageProgressByStage ?? {};

  const practicedPassages = passages.filter(
    (p) => p.maxTierPassed > 0 || typeof progress.bestAccuracyByStage[p.stage.id] === 'number'
  );
  const completedCount = passages.filter((p) => p.maxTierPassed > 0).length;
  const blindClearedCount = passages.filter((p) => p.tier4CleanPassed).length;

  const isAllStagesCompleted = completedCount === stages.length && stages.length > 0;
  const isAllBlindRecallPassed = blindClearedCount === stages.length && stages.length > 0;

  const recordedAccuracies = practicedPassages.map((p) => {
    if (typeof p.accuracyPct === 'number') return p.accuracyPct;
    const legacy = progress.bestAccuracyByStage[p.stage.id];
    return typeof legacy === 'number' ? Math.max(0, Math.min(100, legacy)) : 100;
  });

  const legacyAccuracyPct =
    recordedAccuracies.length === 0
      ? 0
      : Math.round(
          recordedAccuracies.reduce((sum, val) => sum + val, 0) /
            recordedAccuracies.length
        );

  let legacyRetentionPct = 0;
  if (completedCount > 0) {
    const retentionSum = passages.reduce((sum, p) => {
      const entry = passageMap[p.stage.id];
      let base = RETENTION_BY_TIER[p.maxTierPassed];
      if (p.maxTierPassed === 4 && !p.tier4CleanPassed) {
        base = 80;
      } else if (
        p.tier4CleanPassed &&
        typeof entry?.coldRecallAccuracy === 'number'
      ) {
        base = Math.round(base * 0.65 + entry.coldRecallAccuracy * 0.35);
      }
      return sum + base;
    }, 0);
    const reviewPenalty = Math.min(20, (progress.scheduledReviews?.length ?? 0) * 6);
    legacyRetentionPct = Math.max(
      0,
      Math.min(100, Math.round(retentionSum / totalCount) - reviewPenalty)
    );
  }

  const rawLegacyMasteryAvg = Math.round(
    passages.reduce((sum, p) => sum + p.masteryPct, 0) / totalCount
  );
  const legacyMasteryPct = isAllBlindRecallPassed
    ? Math.max(0, Math.min(100, rawLegacyMasteryAvg))
    : Math.min(MASTERY_UNLOCK_THRESHOLD - 1, Math.max(0, rawLegacyMasteryAvg));

  // Chain Boss (7-passage >= 70% unlock) + Flashcard FSRS metrics
  const chainEligibility = computeChainBossEligibility(progress, stages);
  const fc = computeFlashcardDeckMastery(progress, chainEligibility.unlocked);

  const accuracyPct = fc.hasFlashcardActivity ? fc.accuracyPct : legacyAccuracyPct;
  const retentionPct = Math.max(fc.retentionPct, legacyRetentionPct);
  const masteryPct = Math.max(fc.masteryPct, legacyMasteryPct);

  const firstUnstarted = passages.find((p) => p.maxTierPassed === 0);
  const lowestTierIncomplete = [...passages]
    .filter((p) => !p.tier4CleanPassed)
    .sort((a, b) => a.maxTierPassed - b.maxTierPassed || a.order - b.order)[0];

  const targetPassage = firstUnstarted ?? lowestTierIncomplete ?? passages[passages.length - 1];
  const recommendedStage = targetPassage?.stage ?? stages[0];
  const recommendedTier: MnemonicTier = targetPassage?.nextTier ?? 4;
  const currentPassageOrder = recommendedStage.order;

  const weakestPassage =
    [...passages].sort(
      (a, b) => a.masteryPct - b.masteryPct || a.order - b.order
    )[0] ?? passages[0];
  const weakestStage = weakestPassage?.stage ?? stages[0];

  const isUnlockedNextHadith = masteryPct >= MASTERY_UNLOCK_THRESHOLD;
  const isNeedsReinforcement =
    (isAllStagesCompleted || fc.practicedCount >= fc.totalCards) && !isUnlockedNextHadith;

  let ctaKind: MasteryCtaKind = 'start';
  let ctaLabel = 'ابدأ جلسة اليوم';
  if (fc.practicedCount === 0 && completedCount === 0) {
    ctaKind = 'start';
    ctaLabel = 'ابدأ جلسة اليوم';
  } else if (!isUnlockedNextHadith) {
    ctaKind = isNeedsReinforcement ? 'reinforce' : 'continue';
    ctaLabel = 'ابدأ جلسة اليوم';
  } else {
    ctaKind = 'mastered_review';
    ctaLabel = 'مراجعة التثبيت اليومية';
  }

  return {
    accuracyPct,
    retentionPct,
    masteryPct,
    unlockThreshold: MASTERY_UNLOCK_THRESHOLD,
    completedCount,
    blindClearedCount,
    totalCount: stages.length,
    flashcardsPracticedCount: fc.practicedCount,
    flashcardsMasteredCount: fc.tier3MasteredCount,
    flashcardsTotalCount: fc.totalCards,
    currentPassageOrder,
    recommendedStage,
    recommendedTier,
    isAllStagesCompleted,
    isAllBlindRecallPassed,
    isChainBossUnlocked: chainEligibility.unlocked,
    isChainBossPassed: chainEligibility.passed,
    chainBossReadyPassagesCount: chainEligibility.readyCount,
    isUnlockedNextHadith,
    isNeedsReinforcement,
    weakestStage,
    ctaKind,
    ctaLabel,
  };
}

export type WindingHadithNodeStatus = 'active' | 'mastered' | 'next_unlocked' | 'locked';

export interface WindingHadithNode {
  hadith: NawawiHadithEntry;
  pathIndex: number;
  status: WindingHadithNodeStatus;
  masteryPct: number;
  accuracyPct: number;
  retentionPct: number;
  colorTier: ScrollMasteryColor;
  glowIntensity: number;
  isUnlockThresholdMet: boolean;
}

const WINDING_PATH_HADITH_ORDERS = [2, 1, 3, 4, 5, 6, 7];

export function buildWindingHadithNodes(progress: UserProgress): WindingHadithNode[] {
  const mastery = computeHadithMasteryMetrics(progress, HADITH_STAGES);
  const byOrder = new Map(NAWAWI_FORTY_HADITHS.map((h) => [h.order, h]));
  const selected = WINDING_PATH_HADITH_ORDERS.map((order) => byOrder.get(order)).filter(
    (h): h is NawawiHadithEntry => Boolean(h)
  );

  return selected.map((hadith, idx) => {
    if (hadith.isAvailableNow) {
      const colorTier = getPassageScrollColorTier(
        mastery.masteryPct,
        mastery.isUnlockedNextHadith
      );
      return {
        hadith,
        pathIndex: idx,
        status: mastery.isUnlockedNextHadith ? 'mastered' : 'active',
        masteryPct: mastery.masteryPct,
        accuracyPct: mastery.accuracyPct,
        retentionPct: mastery.retentionPct,
        colorTier,
        glowIntensity: Math.max(0.08, Math.min(1, mastery.masteryPct / 100)),
        isUnlockThresholdMet: mastery.isUnlockedNextHadith,
      };
    }

    const isImmediateNext = idx === 1 && mastery.isUnlockedNextHadith;
    return {
      hadith,
      pathIndex: idx,
      status: isImmediateNext ? 'next_unlocked' : 'locked',
      masteryPct: 0,
      accuracyPct: 0,
      retentionPct: 0,
      colorTier: isImmediateNext ? 'cream' : 'slate',
      glowIntensity: isImmediateNext ? 0.28 : 0,
      isUnlockThresholdMet: false,
    };
  });
}

export function getDailySessionSummaryForProgress(
  progress: UserProgress,
  allowExtraPractice = false
): DailyQueueSummary {
  return buildDailyFlashcardQueue({
    flashcardStates: progress.flashcardStates ?? {},
    currentDay: Math.max(1, progress.currentDay ?? 1),
    newCardsIntroducedDay: progress.newCardsIntroducedDay ?? 1,
    newCardsIntroducedCount: progress.newCardsIntroducedCount ?? 0,
    allowExtraPractice,
  });
}

export function buildReinforcementDrillStage(
  progress: UserProgress,
  stages: HadithStage[] = HADITH_STAGES
): HadithStage {
  const metrics = computeHadithMasteryMetrics(progress, stages);
  const allExercises = stages.flatMap((s) => s.exercises);
  const selected: Exercise[] = [];
  const seenIds = new Set<string>();

  const pushExercise = (ex: Exercise | undefined) => {
    if (!ex || seenIds.has(ex.id) || selected.length >= 4) return;
    seenIds.add(ex.id);
    selected.push(ex);
  };

  for (const item of progress.scheduledReviews ?? []) {
    pushExercise(allExercises.find((e) => e.id === item.exerciseId));
  }

  const sortedByWeakness = [...stages].sort((a, b) => {
    const accA = progress.bestAccuracyByStage[a.id] ?? 100;
    const accB = progress.bestAccuracyByStage[b.id] ?? 100;
    return accA - accB || a.order - b.order;
  });

  for (const weakStage of sortedByWeakness) {
    pushExercise(weakStage.exercises.find((e) => e.cognitivePhase === 'recall'));
    pushExercise(weakStage.exercises.find((e) => e.cognitivePhase === 'reconstruction'));
  }

  for (const ex of metrics.weakestStage.exercises) {
    pushExercise(ex);
  }

  return {
    id: `reinforcement-${metrics.weakestStage.id}`,
    order: metrics.weakestStage.order,
    title: 'تدريب التثبيت للوصول إلى ٩٠٪',
    subtitle: `تركيز ذكي على: ${metrics.weakestStage.title}`,
    text: metrics.weakestStage.text,
    isMasterReview: true,
    xpReward: 35,
    exercises: selected,
  };
}

export interface MasterySummaryMetrics {
  completedCount: number;
  blindClearedCount: number;
  totalCount: number;
  masteryPercent: number;
  xp: number;
  compactText: string;
  fullText: string;
}

export function formatTopMasterySummary(
  progress: UserProgress,
  totalStages: number,
  stages: HadithStage[] = HADITH_STAGES
): MasterySummaryMetrics {
  const metrics = computeHadithMasteryMetrics(progress, stages);
  const pctAr = toArabicDigits(metrics.masteryPct);
  const practicedAr = toArabicDigits(
    metrics.flashcardsPracticedCount > 0
      ? metrics.flashcardsMasteredCount
      : metrics.blindClearedCount
  );
  const denomCount =
    metrics.flashcardsPracticedCount > 0 || metrics.completedCount === 0
      ? metrics.flashcardsTotalCount
      : totalStages;
  const totalAr = toArabicDigits(denomCount);
  const xpAr = toArabicDigits(progress.xp);

  return {
    completedCount: metrics.completedCount,
    blindClearedCount: metrics.blindClearedCount,
    totalCount: denomCount,
    masteryPercent: metrics.masteryPct,
    xp: progress.xp,
    compactText: `${pctAr}٪ • ${practicedAr}/${totalAr}`,
    fullText: `${pctAr}٪ إتقان • ${practicedAr}/${totalAr} بطاقات متقنة • ${xpAr} نقطة`,
  };
}
