import {
  HADITH_JIBRIL_FLASHCARDS,
  HadithFlashcard,
} from '../data/hadithFlashcards';
import { getFlowingMnemonicStub } from './mnemonicEngine';

export type FlashcardTier = 1 | 2 | 3;
export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy';
export type ConfidenceLevel = 'confident' | 'steady' | 'hesitant';
export type FlashcardCardStep =
  | 'listen'
  | 'ex1_meaning'
  | 'ex2_fill_blank'
  | 'ex3_word_order'
  | 'ex4_spot_bridge'
  | 'ex5_mnemonic'
  | 'tier2_anchor'
  | 'tier3_blind';

export interface SilentConfidenceTelemetry {
  responseTimeMs: number;
  hintsUsed: number;
  mistakesCount: number;
}

export interface FlashcardProgress {
  cardId: string;
  tier: FlashcardTier;
  stabilityDays: number;
  intervalDays: number;
  dueDay: number;
  reps: number;
  lapses: number;
  lastRatedDay: number;
  lastRating?: FlashcardRating;
  lastConfidence?: ConfidenceLevel;
  easeFactor: number;
}

export interface DailySessionItem {
  card: HadithFlashcard;
  tier: FlashcardTier;
  isNew: boolean;
  isDueReview: boolean;
  progressSnapshot: FlashcardProgress | null;
}

export interface DailyQueueSummary {
  items: DailySessionItem[];
  dueCount: number;
  newCount: number;
  totalRemainingNewCards: number;
  allCardsIntroduced: boolean;
}

export const DAILY_NEW_CARDS_LIMIT = 3;

export function createInitialFlashcardProgress(
  cardId: string,
  currentDay = 1
): FlashcardProgress {
  return {
    cardId,
    tier: 1,
    stabilityDays: 0,
    intervalDays: 0,
    dueDay: currentDay,
    reps: 0,
    lapses: 0,
    lastRatedDay: 0,
    easeFactor: 2.2,
  };
}

export const CONFIDENT_RECALL_MAX_MS = 5000;
export const HESITANT_RECALL_MIN_MS = 14000;

export function classifySilentConfidence(
  telemetry?: SilentConfidenceTelemetry
): ConfidenceLevel {
  if (!telemetry) return 'steady';
  if (
    telemetry.hintsUsed > 0 ||
    telemetry.mistakesCount > 0 ||
    telemetry.responseTimeMs > HESITANT_RECALL_MIN_MS
  ) {
    return 'hesitant';
  }
  if (telemetry.responseTimeMs < CONFIDENT_RECALL_MAX_MS) {
    return 'confident';
  }
  return 'steady';
}

export function resolveEffectiveFSRSOutcome(
  rating: FlashcardRating,
  telemetry?: SilentConfidenceTelemetry
): {
  effectiveRating: FlashcardRating;
  confidence: ConfidenceLevel;
  wasDowngraded: boolean;
} {
  const confidence = classifySilentConfidence(telemetry);
  if (rating === 'again') {
    return {
      effectiveRating: 'again',
      confidence: telemetry ? confidence : 'hesitant',
      wasDowngraded: false,
    };
  }
  if (confidence === 'hesitant' && (rating === 'good' || rating === 'easy')) {
    return {
      effectiveRating: 'hard',
      confidence,
      wasDowngraded: true,
    };
  }
  return {
    effectiveRating: rating,
    confidence,
    wasDowngraded: false,
  };
}

export function computeNextFlashcardState(
  prevState: FlashcardProgress | undefined,
  cardId: string,
  rating: FlashcardRating,
  currentDay: number,
  telemetry?: SilentConfidenceTelemetry
): FlashcardProgress {
  const prev = prevState ?? createInitialFlashcardProgress(cardId, currentDay);
  const currentTier = prev.tier ?? 1;
  const { effectiveRating, confidence } = resolveEffectiveFSRSOutcome(rating, telemetry);
  const confidentBonus = confidence === 'confident' ? 0.5 : 0;

  if (effectiveRating === 'again') {
    const nextTier = (currentTier > 1 ? currentTier - 1 : 1) as FlashcardTier;
    return {
      ...prev,
      cardId,
      tier: nextTier,
      stabilityDays: 0.4,
      intervalDays: 0,
      dueDay: currentDay,
      lapses: prev.lapses + 1,
      lastRatedDay: currentDay,
      lastRating: effectiveRating,
      lastConfidence: confidence,
      easeFactor: Math.max(1.3, Number((prev.easeFactor - 0.2).toFixed(2))),
    };
  }

  if (effectiveRating === 'hard') {
    const nextInterval =
      prev.intervalDays <= 1 ? 1 : Math.max(2, Math.round(prev.intervalDays * 1.25));
    const nextStability = Math.max(1, Number((Math.max(1, prev.stabilityDays) * 1.2).toFixed(2)));
    return {
      ...prev,
      cardId,
      tier: currentTier,
      stabilityDays: nextStability,
      intervalDays: nextInterval,
      dueDay: currentDay + nextInterval,
      reps: prev.reps + 1,
      lastRatedDay: currentDay,
      lastRating: effectiveRating,
      lastConfidence: confidence,
      easeFactor: Math.max(1.4, Number((prev.easeFactor - 0.08).toFixed(2))),
    };
  }

  if (effectiveRating === 'good') {
    let nextInterval = 1;
    if (prev.intervalDays >= 3) {
      nextInterval = Math.max(7, Math.round(prev.intervalDays * 2.3));
    } else if (prev.intervalDays >= 1) {
      nextInterval = 3;
    } else {
      nextInterval = 1;
    }
    const nextTier = Math.min(3, currentTier + 1) as FlashcardTier;
    const nextStability = Math.max(
      nextInterval,
      Number((Math.max(1, prev.stabilityDays) * 1.9 + confidentBonus).toFixed(2))
    );
    return {
      ...prev,
      cardId,
      tier: nextTier,
      stabilityDays: nextStability,
      intervalDays: nextInterval,
      dueDay: currentDay + nextInterval,
      reps: prev.reps + 1,
      lastRatedDay: currentDay,
      lastRating: effectiveRating,
      lastConfidence: confidence,
      easeFactor: Math.min(2.6, Number((prev.easeFactor + 0.05).toFixed(2))),
    };
  }

  // effectiveRating === 'easy'
  let nextInterval = 3;
  if (prev.intervalDays >= 3) {
    nextInterval = Math.max(10, Math.round(prev.intervalDays * 2.8));
  } else if (prev.intervalDays >= 1) {
    nextInterval = 6;
  } else {
    nextInterval = 3;
  }
  const nextTier = Math.min(3, currentTier + 1) as FlashcardTier;
  const nextStability = Math.max(
    nextInterval + 1,
    Number((Math.max(2, prev.stabilityDays) * 2.4 + confidentBonus).toFixed(2))
  );
  return {
    ...prev,
    cardId,
    tier: nextTier,
    stabilityDays: nextStability,
    intervalDays: nextInterval,
    dueDay: currentDay + nextInterval,
    reps: prev.reps + 1,
    lastRatedDay: currentDay,
    lastRating: effectiveRating,
    lastConfidence: confidence,
    easeFactor: Math.min(2.8, Number((prev.easeFactor + 0.15).toFixed(2))),
  };
}

export function formatIntervalLabelAr(intervalDays: number, rating: FlashcardRating): string {
  if (rating === 'again' || intervalDays <= 0) {
    return 'تُعاد في الجلسة';
  }
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const toAr = (n: number) => String(n).replace(/\d/g, (d) => arabicDigits[Number(d)] ?? d);
  if (intervalDays === 1) return 'بعد يوم';
  if (intervalDays === 2) return 'بعد يومين';
  if (intervalDays <= 10) return `بعد ${toAr(intervalDays)} أيام`;
  return `بعد ${toAr(intervalDays)} يوماً`;
}

export function buildDailyFlashcardQueue(params: {
  flashcardStates: Record<string, FlashcardProgress>;
  currentDay: number;
  newCardsIntroducedDay: number;
  newCardsIntroducedCount: number;
  cards?: HadithFlashcard[];
  allowExtraPractice?: boolean;
}): DailyQueueSummary {
  const {
    flashcardStates,
    currentDay,
    newCardsIntroducedDay,
    newCardsIntroducedCount,
    cards = HADITH_JIBRIL_FLASHCARDS,
    allowExtraPractice = false,
  } = params;

  const dueItems: DailySessionItem[] = [];
  const unseenCards: HadithFlashcard[] = [];

  for (const card of cards) {
    const state = flashcardStates[card.id];
    if (!state) {
      unseenCards.push(card);
      continue;
    }
    if (state.dueDay <= currentDay) {
      dueItems.push({
        card,
        tier: state.tier,
        isNew: false,
        isDueReview: true,
        progressSnapshot: state,
      });
    }
  }

  const usedNewToday =
    newCardsIntroducedDay === currentDay ? Math.max(0, newCardsIntroducedCount) : 0;
  const remainingNewQuota = Math.max(0, DAILY_NEW_CARDS_LIMIT - usedNewToday);

  const selectedNewItems: DailySessionItem[] = unseenCards
    .slice(0, remainingNewQuota)
    .map((card) => ({
      card,
      tier: 1,
      isNew: true,
      isDueReview: false,
      progressSnapshot: null,
    }));

  let items = [...dueItems, ...selectedNewItems];

  // If user already finished today's scheduled cards and explicitly asks for extra practice
  if (items.length === 0 && allowExtraPractice) {
    const practiced = cards
      .filter((c) => Boolean(flashcardStates[c.id]))
      .sort(
        (a, b) =>
          (flashcardStates[a.id]?.dueDay ?? 0) - (flashcardStates[b.id]?.dueDay ?? 0) ||
          a.order - b.order
      )
      .slice(0, 3);
    items = practiced.map((card) => {
      const state = flashcardStates[card.id];
      return {
        card,
        tier: state?.tier ?? 1,
        isNew: false,
        isDueReview: false,
        progressSnapshot: state ?? null,
      };
    });
  }

  return {
    items,
    dueCount: dueItems.length,
    newCount: selectedNewItems.length,
    totalRemainingNewCards: unseenCards.length,
    allCardsIntroduced: unseenCards.length === 0,
  };
}

export function getCardAnchorWords(
  card: HadithFlashcard,
  formatText: (text: string) => string
): string {
  const words = card.text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const count = Math.max(1, Math.min(card.anchorWordCount || 2, words.length));
  return formatText(words.slice(0, count).join(' '));
}

export function getCardFirstLetterCueLine(
  card: HadithFlashcard,
  tashkeelEnabled: boolean
): string[] {
  const words = card.text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return words.map((w) => getFlowingMnemonicStub(w, tashkeelEnabled) || '...');
}

/**
 * Determines the starting exercise step for a session card:
 * - New passage (Tier 1 & !isDueReview & isNew): starts at 'listen' -> Ex1 -> Ex2 -> Ex3 -> Ex4 Spot-Bridge -> Ex5 Mnemonic
 * - In-session re-queue after lapse at Tier 1: skips easy MCQs -> 'ex5_mnemonic'
 * - Day 2+ spaced review: skips warm-ups and jumps straight to Tier 2 Anchor or Tier 3 Blind Recall
 */
export function getInitialFlashcardCardStep(item: DailySessionItem): FlashcardCardStep {
  if (item.tier >= 3) return 'tier3_blind';
  if (item.tier === 2) return 'tier2_anchor';
  if (item.isNew && !item.isDueReview) return 'listen';
  return 'ex5_mnemonic';
}

export function getFlashcardTierTitle(tier: FlashcardTier): {
  badge: string;
  instruction: string;
} {
  switch (tier) {
    case 1:
      return {
        badge: 'المستوى ١ · فهم وتدرّج وربط',
        instruction: 'استمع وأضِئ النص، ثم تدرّج من المعنى إلى الفراغ والترتيب والربط فالتسميع.',
      };
    case 2:
      return {
        badge: 'المستوى ٢ · كلمتا البداية والتسميع الصوتي',
        instruction: 'استظهر بقية المقطع غيباً اعتماداً على كلمتي الافتتاح أو استمع للبداية وأكمل بصوتك.',
      };
    case 3:
      return {
        badge: 'المستوى ٣ · استذكار خالص بالعنوان',
        instruction: 'استحضر المقطع كاملاً من الذاكرة بالعنوان فقط دون أي مفاتيح نصية.',
      };
  }
}

export function getFlashcardMasteryContribution(state: FlashcardProgress | undefined): {
  masteryPct: number;
  retentionPct: number;
  isTier3Mastered: boolean;
} {
  if (!state || state.reps <= 0) {
    return {
      masteryPct: 0,
      retentionPct: 0,
      isTier3Mastered: false,
    };
  }

  // Tier 1 passed -> ~32% mastery (cream)
  // Tier 2 reached -> ~70%–78% mastery (amber, unlocks Chain Boss once all 7 passages >= 70%)
  // Tier 3 reached with solid stability -> 86%–98% (Chain Boss pushes total Hadith mastery >= 90%+)
  if (state.tier === 1) {
    return {
      masteryPct: 32,
      retentionPct: Math.min(48, Math.round(22 + state.stabilityDays * 8)),
      isTier3Mastered: false,
    };
  }

  if (state.tier === 2) {
    const bonus = Math.min(10, Math.round(state.stabilityDays * 2));
    return {
      masteryPct: 68 + bonus,
      retentionPct: Math.min(82, Math.round(48 + state.stabilityDays * 7)),
      isTier3Mastered: false,
    };
  }

  // Tier 3 (Blind Cold Recall reached)
  const isStrong = state.stabilityDays >= 3 || state.intervalDays >= 3;
  const masteryPct = isStrong
    ? Math.min(100, 92 + Math.min(8, Math.round(state.stabilityDays)))
    : 85;
  const retentionPct = Math.min(100, Math.round(78 + Math.min(22, state.stabilityDays * 3)));

  return {
    masteryPct,
    retentionPct,
    isTier3Mastered: isStrong,
  };
}
