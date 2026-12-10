import { HadithStage } from '../data/hadithJibril';

export type MnemonicTier = 1 | 2 | 3 | 4;
export type MnemonicCueType = 'visible' | 'first_letter' | 'empty';
export type ScrollMasteryColor = 'slate' | 'cream' | 'amber' | 'gold';

export interface PassageTierProgress {
  maxTierPassed: 0 | 1 | 2 | 3 | 4;
  tierMasteryByTier: Partial<Record<MnemonicTier, number>>;
  tierAccuracyByTier: Partial<Record<MnemonicTier, number>>;
  tier4CleanPassed: boolean;
  coldRecallAccuracy?: number;
}

export interface MnemonicTierMeta {
  tier: MnemonicTier;
  shortLabel: string;
  title: string;
  subtitle: string;
  maxMasteryPct: number;
}

export const TIER_MAX_MASTERY: Record<MnemonicTier, number> = {
  1: 25,
  2: 55,
  3: 75,
  4: 100,
};

export const MNEMONIC_TIERS: MnemonicTierMeta[] = [
  {
    tier: 1,
    shortLabel: 'المستوى ١',
    title: 'المعنى ومفاتيح البداية',
    subtitle: 'فهم المعنى ثم إكمال ٣٥٪ من الكلمات بالحرف الأول',
    maxMasteryPct: 25,
  },
  {
    tier: 2,
    shortLabel: 'المستوى ٢',
    title: 'اختبار الحرف الأول الشامل',
    subtitle: 'استحضار المقطع كاملاً اعتماداً على الحرف الأول لكل كلمة',
    maxMasteryPct: 55,
  },
  {
    tier: 3,
    shortLabel: 'المستوى ٣',
    title: 'رؤوس الجمل فقط',
    subtitle: 'يظهر الحرف الأول لبداية كل جملة وتختفي الكلمات الوسطى',
    maxMasteryPct: 75,
  },
  {
    tier: 4,
    shortLabel: 'المستوى ٤',
    title: 'التسميع الحر بدون مفاتيح',
    subtitle: 'فراغات صمّاء بلا تلميحات — يفتح الإتقان الكامل ٩٠٪–١٠٠٪',
    maxMasteryPct: 100,
  },
];

export const CAPSTONE_MNEMONIC_TEXT =
  'يَا مُحَمَّدُ، أَخْبِرْنِي عَنِ الْإِسْلَامِ؟ قَالَ: «الْإِسْلَامُ أَنْ تَشْهَدَ أَنْ لَا إِلَهَ إِلَّا اللَّهُ، وَأَنَّ مُحَمَّداً رَسُولُ اللَّهِ». قَالَ: فَأَخْبِرْنِي عَنِ الْإِيمَانِ؟ قَالَ: «أَنْ تُؤْمِنَ بِاللَّهِ، وَمَلَائِكَتِهِ، وَكُتُبِهِ، وَرُسُلِهِ، وَالْيَوْمِ الْآخِرِ، وَتُؤْمِنَ بِالْقَدَرِ خَيْرِهِ وَشَرِّهِ». قَالَ: فَأَخْبِرْنِي عَنِ الْإِحْسَانِ؟ قَالَ: «أَنْ تَعْبُدَ اللَّهَ كَأَنَّكَ تَرَاهُ». قَالَ: فَأَخْبِرْنِي عَنِ السَّاعَةِ؟ قَالَ: «مَا الْمَسْؤُولُ عَنْهَا بِأَعْلَمَ مِنَ السَّائِلِ». قَالَ: «فَإِنَّهُ جِبْرِيلُ، أَتَاكُمْ يُعَلِّمُكُمْ دِينَكُمْ»';

export interface MnemonicToken {
  index: number;
  displayWord: string;
  leadingPunct: string;
  coreBody: string;
  trailingPunct: string;
  normalizedExpected: string;
  clauseIndex: number;
  isClauseStart: boolean;
  cueType: MnemonicCueType;
  isBlank: boolean;
}

export interface ColdRecallSpec {
  fromStageId: string;
  fromStageTitle: string;
  text: string;
  tokens: MnemonicToken[];
}

export interface MnemonicTierEvaluation {
  tier: MnemonicTier;
  accuracyPct: number;
  coldRecallAccuracyPct: number | null;
  masteryAwardedPct: number;
  maxCapPct: number;
  tier4CleanPassed: boolean;
  hintDeductionPct: number;
  mistakeDeductionPct: number;
}

const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC_PUNCTUATION_REGEX = /[«»"'،,:؛.!؟()\-]/g;
const NON_CONNECTING_ARABIC_LETTERS = new Set([
  'ا',
  'أ',
  'إ',
  'آ',
  'ٱ',
  'د',
  'ذ',
  'ر',
  'ز',
  'و',
  'ؤ',
  'ء',
  'ة',
  'ى',
]);

export function stripArabicMarksForMnemonic(input: string): string {
  return input.replace(ARABIC_DIACRITICS_REGEX, '').replace(/\u0640/g, '');
}

/**
 * Normalizes Arabic input for fast, forgiving zero-Tashkeel memorization typing:
 * - Strips Tashkeel [\u064B-\u065F\u0670] & Quranic marks
 * - Strips punctuation marks (، ؟ ! . : « »)
 * - Normalizes أ / إ / آ / ٱ -> ا
 * - Allows ى / ي and ة / ه tolerance
 */
export function normalizeArabicForTyping(input: string): string {
  return input
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(/\u0640/g, '')
    .replace(ARABIC_PUNCTUATION_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitWordCoreAndPunctuation(token: string): {
  leadingPunct: string;
  coreBody: string;
  trailingPunct: string;
} {
  const trimmed = token.trim();
  const leadingMatch = trimmed.match(/^[«"'(\s]+/);
  const leadingPunct = leadingMatch ? leadingMatch[0] : '';
  const withoutLeading = trimmed.slice(leadingPunct.length);

  const trailingMatch = withoutLeading.match(/[»"',،:؛.!؟)\s]+$/);
  const trailingPunct = trailingMatch ? trailingMatch[0] : '';
  const coreBody = withoutLeading.slice(0, withoutLeading.length - trailingPunct.length);

  return {
    leadingPunct,
    coreBody: coreBody || trimmed,
    trailingPunct,
  };
}

export function isTypedWordMatch(
  typedInput: string,
  expectedDisplayToken: string
): boolean {
  const normalizedTyped = normalizeArabicForTyping(typedInput);
  if (!normalizedTyped) return false;
  return normalizedTyped === normalizeArabicForTyping(expectedDisplayToken);
}

/**
 * Splits a core Arabic word into grapheme units (base letter + trailing diacritics).
 */
function splitArabicGraphemes(coreWord: string): string[] {
  const units: string[] = [];
  for (const ch of coreWord) {
    if (/[\u064B-\u065F\u0670\u06D6-\u06ED]/.test(ch)) {
      if (units.length > 0) {
        units[units.length - 1] += ch;
      }
    } else if (ch !== '\u0640') {
      units.push(ch);
    }
  }
  return units;
}

/**
 * Builds a clean Arabic first-letter (or progressively hinted prefix) stub:
 * e.g. بَيَاضِ -> بَـ... , رَجُلٌ -> رَ... , فَإِنَّهُ -> فَـ...
 * When revealCharCount === 0, returns '' for blind zero-cue slots.
 */
export function getArabicFirstLetterStub(
  displayToken: string,
  tashkeelEnabled = true,
  revealCharCount = 1
): string {
  if (revealCharCount <= 0) return '';
  const { coreBody } = splitWordCoreAndPunctuation(displayToken);
  const graphemes = splitArabicGraphemes(coreBody);
  if (graphemes.length === 0) return '';

  const shownCount = Math.min(revealCharCount, graphemes.length);
  const slice = graphemes.slice(0, shownCount).join('');
  const cleanSlice = tashkeelEnabled ? slice : stripArabicMarksForMnemonic(slice);

  if (shownCount >= graphemes.length) {
    return cleanSlice;
  }

  const lastBaseChar = stripArabicMarksForMnemonic(graphemes[shownCount - 1]);
  const connector = NON_CONNECTING_ARABIC_LETTERS.has(lastBaseChar) ? '...' : 'ـ...';
  return `${cleanSlice}${connector}`;
}

/**
 * Builds a flowing RTL Arabic prose mnemonic cue that preserves punctuation and
 * reveals definite-article "ال" + first root letter (e.g. الْخَطَّابِ -> الْخَـ..., عَنْ -> عَـ...).
 */
export function getFlowingMnemonicStub(
  displayToken: string,
  tashkeelEnabled = true
): string {
  const { leadingPunct, coreBody, trailingPunct } = splitWordCoreAndPunctuation(displayToken);
  const graphemes = splitArabicGraphemes(coreBody);
  if (graphemes.length === 0) return displayToken;

  const firstBase = stripArabicMarksForMnemonic(graphemes[0]);
  const secondBase = graphemes.length > 1 ? stripArabicMarksForMnemonic(graphemes[1]) : '';
  const hasDefiniteArticle =
    graphemes.length >= 3 && (firstBase === 'ا' || firstBase === 'ٱ') && secondBase === 'ل';

  const shownCount = hasDefiniteArticle ? 3 : 1;
  if (shownCount >= graphemes.length) {
    const whole = tashkeelEnabled ? coreBody : stripArabicMarksForMnemonic(coreBody);
    return `${leadingPunct}${whole}${trailingPunct}`;
  }

  const slice = graphemes.slice(0, shownCount).join('');
  const cleanSlice = tashkeelEnabled ? slice : stripArabicMarksForMnemonic(slice);
  const lastBaseChar = stripArabicMarksForMnemonic(graphemes[shownCount - 1]);
  const connector = NON_CONNECTING_ARABIC_LETTERS.has(lastBaseChar) ? '...' : 'ـ...';
  return `${leadingPunct}${cleanSlice}${connector}${trailingPunct}`;
}

export function getPassagePracticeText(stage: HadithStage): string {
  if (stage.isMasterReview) {
    return CAPSTONE_MNEMONIC_TEXT;
  }
  return stage.text;
}

function segmentClauseInfo(words: string[]): { clauseIndices: number[]; isClauseStarts: boolean[] } {
  const clauseIndices: number[] = [];
  const isClauseStarts: boolean[] = [];

  let currentClause = 0;
  let wordsInClause = 0;

  for (let i = 0; i < words.length; i++) {
    const isStart = i === 0 || wordsInClause === 0;
    clauseIndices.push(currentClause);
    isClauseStarts.push(isStart);
    wordsInClause += 1;

    const word = words[i];
    const endsMajorClause = /[،,:؛.!؟»]$/.test(word);
    if (endsMajorClause || wordsInClause >= 6) {
      currentClause += 1;
      wordsInClause = 0;
    }
  }

  return { clauseIndices, isClauseStarts };
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates the token sequence & cue mask for a specific Mnemonic Tier (1..4):
 * - Tier 1: ~35% key content words blanked with first_letter stub
 * - Tier 2: 85%–100% of words converted into first_letter stubs
 * - Tier 3: ONLY clause-opening words have first_letter stubs; middle words are empty blanks
 * - Tier 4: 100% empty blanks (0 mnemonics, 0 letters, 0 word bank)
 */
export function buildTierMnemonicTokens(
  passageText: string,
  tier: MnemonicTier,
  seed = 'hadith-tier'
): MnemonicToken[] {
  const rawWords = passageText
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 0);

  const { clauseIndices, isClauseStarts } = segmentClauseInfo(rawWords);
  const n = rawWords.length;
  const blankSet = new Set<number>();

  if (tier === 1) {
    const targetCount = Math.max(1, Math.min(n - 1, Math.round(n * 0.35)));
    const scoredIndices = rawWords
      .map((w, idx) => {
        const norm = normalizeArabicForTyping(w);
        const h = (deterministicHash(`${seed}:${idx}:${w}`) % 100) / 1000;
        // Prefer longer meaningful words, avoid blanking word 0 when passage >= 6 words
        const lengthScore = (idx === 0 && n >= 6 ? -10 : 0) + norm.length + h;
        return { idx, lengthScore };
      })
      .sort((a, b) => b.lengthScore - a.lengthScore);

    for (let i = 0; i < Math.min(targetCount, scoredIndices.length); i++) {
      blankSet.add(scoredIndices[i].idx);
    }
  } else if (tier === 2) {
    // Keep at most 1 opening anchor word visible on longer passages so 88%-100% are first-letter stubs
    const keepVisible = new Set<number>();
    if (n >= 15) {
      keepVisible.add(0);
    }
    for (let i = 0; i < n; i++) {
      if (!keepVisible.has(i)) {
        blankSet.add(i);
      }
    }
  } else {
    // Tier 3 & Tier 4 blank 100% of words in the passage (Tier 3 keeps 1st-letter on clause starts only)
    for (let i = 0; i < n; i++) {
      blankSet.add(i);
    }
  }

  return rawWords.map((displayWord, idx) => {
    const { leadingPunct, coreBody, trailingPunct } = splitWordCoreAndPunctuation(displayWord);
    const normalizedExpected = normalizeArabicForTyping(displayWord);
    const isBlank = blankSet.has(idx);

    let cueType: MnemonicCueType = 'visible';
    if (isBlank) {
      if (tier === 1 || tier === 2) {
        cueType = 'first_letter';
      } else if (tier === 3) {
        cueType = isClauseStarts[idx] ? 'first_letter' : 'empty';
      } else {
        cueType = 'empty';
      }
    }

    return {
      index: idx,
      displayWord,
      leadingPunct,
      coreBody,
      trailingPunct,
      normalizedExpected,
      clauseIndex: clauseIndices[idx],
      isClauseStart: isClauseStarts[idx],
      cueType,
      isBlank,
    };
  });
}

const COLD_RECALL_BY_STAGE_ORDER: Record<number, { fromStageId: string; text: string }> = {
  2: {
    fromStageId: 'stage-1',
    text: 'فَأَسْنَدَ رُكْبَتَيْهِ إِلَى رُكْبَتَيْهِ، وَوَضَعَ كَفَّيْهِ عَلَى فَخِذَيْهِ،',
  },
  3: {
    fromStageId: 'stage-2',
    text: 'وَتُقِيمَ الصَّلَاةَ، وَتُؤْتِيَ الزَّكَاةَ، وَتَصُومَ رَمَضَانَ،',
  },
  4: {
    fromStageId: 'stage-3',
    text: 'وَالْيَوْمِ الْآخِرِ، وَتُؤْمِنَ بِالْقَدَرِ خَيْرِهِ وَشَرِّهِ».',
  },
  5: {
    fromStageId: 'stage-4',
    text: '«أَنْ تَعْبُدَ اللَّهَ كَأَنَّكَ تَرَاهُ، فَإِنْ لَمْ تَكُنْ تَرَاهُ فَإِنَّهُ يَرَاكَ».',
  },
  6: {
    fromStageId: 'stage-5',
    text: '«مَا الْمَسْؤُولُ عَنْهَا بِأَعْلَمَ مِنَ السَّائِلِ».',
  },
  7: {
    fromStageId: 'stage-1',
    text: 'شَدِيدُ بَيَاضِ الثِّيَابِ، شَدِيدُ سَوَادِ الشَّعْرِ، لَا يُرَى عَلَيْهِ أَثَرُ السَّفَرِ،',
  },
};

export function getColdRecallSpec(
  stageOrder: number,
  stages: HadithStage[]
): ColdRecallSpec | null {
  const entry = COLD_RECALL_BY_STAGE_ORDER[stageOrder];
  if (!entry) return null;
  const sourceStage = stages.find((s) => s.id === entry.fromStageId);
  return {
    fromStageId: entry.fromStageId,
    fromStageTitle: sourceStage?.title ?? 'مقطع سابق',
    text: entry.text,
    tokens: buildTierMnemonicTokens(entry.text, 4, `cold-${stageOrder}`),
  };
}

export function evaluateMnemonicTierRun(params: {
  tier: MnemonicTier;
  totalBlankCount: number;
  mistakesCount: number;
  hintsUsedCount: number;
  coldRecallTotal?: number;
  coldRecallMistakes?: number;
  coldRecallHints?: number;
}): MnemonicTierEvaluation {
  const {
    tier,
    totalBlankCount,
    mistakesCount,
    hintsUsedCount,
    coldRecallTotal = 0,
    coldRecallMistakes = 0,
    coldRecallHints = 0,
  } = params;

  const combinedTotal = Math.max(1, totalBlankCount + coldRecallTotal);
  const combinedHints = Math.max(0, hintsUsedCount + coldRecallHints);
  const combinedMistakes = Math.max(0, mistakesCount + coldRecallMistakes);

  // Explicit accuracy deduction per hint and mistake
  const perHintPenalty = Math.max(4, Math.round(70 / combinedTotal));
  const perMistakePenalty = Math.max(3, Math.round(55 / combinedTotal));
  const hintDeductionPct = combinedHints * perHintPenalty;
  const mistakeDeductionPct = combinedMistakes * perMistakePenalty;

  const accuracyPct = Math.max(
    15,
    Math.min(100, 100 - hintDeductionPct - mistakeDeductionPct)
  );

  let coldRecallAccuracyPct: number | null = null;
  if (coldRecallTotal > 0) {
    const crHintPen = Math.max(7, Math.round(75 / coldRecallTotal));
    const crErrPen = Math.max(5, Math.round(60 / coldRecallTotal));
    coldRecallAccuracyPct = Math.max(
      15,
      Math.min(100, 100 - coldRecallHints * crHintPen - coldRecallMistakes * crErrPen)
    );
  }

  const maxCapPct = TIER_MAX_MASTERY[tier];
  let masteryAwardedPct = 0;
  let tier4CleanPassed = false;

  if (tier < 4) {
    masteryAwardedPct = Math.max(
      5,
      Math.min(maxCapPct, Math.round((maxCapPct * accuracyPct) / 100))
    );
  } else {
    // Hard Honesty Cap: Tier 4 only unlocks 90%–100% if passed cleanly (<= 2 hints & >= 88% accuracy)
    tier4CleanPassed = accuracyPct >= 88 && combinedHints <= 2;
    if (tier4CleanPassed) {
      masteryAwardedPct = Math.max(90, Math.min(100, accuracyPct));
    } else {
      masteryAwardedPct = Math.max(20, Math.min(85, Math.round(accuracyPct * 0.9)));
    }
  }

  return {
    tier,
    accuracyPct,
    coldRecallAccuracyPct,
    masteryAwardedPct,
    maxCapPct,
    tier4CleanPassed,
    hintDeductionPct,
    mistakeDeductionPct,
  };
}

export function getPassageScrollColorTier(
  passageMasteryPct: number,
  tier4CleanPassed: boolean
): ScrollMasteryColor {
  if (passageMasteryPct <= 0) return 'slate';
  if (passageMasteryPct <= 30) return 'cream';
  if (passageMasteryPct >= 90 && tier4CleanPassed) return 'gold';
  return 'amber';
}

export function getPassageObjectiveSummary(
  passageProgress: PassageTierProgress | undefined,
  hasLegacyCompletion = false
): {
  masteryPct: number;
  accuracyPct: number | null;
  maxTierPassed: 0 | 1 | 2 | 3 | 4;
  tier4CleanPassed: boolean;
  colorTier: ScrollMasteryColor;
  nextTier: MnemonicTier;
} {
  if (!passageProgress) {
    if (hasLegacyCompletion) {
      // Legacy quiz completions never grant false Tier 4 mastery (> 25%)
      return {
        masteryPct: 25,
        accuracyPct: null,
        maxTierPassed: 1,
        tier4CleanPassed: false,
        colorTier: 'cream',
        nextTier: 2,
      };
    }
    return {
      masteryPct: 0,
      accuracyPct: null,
      maxTierPassed: 0,
      tier4CleanPassed: false,
      colorTier: 'slate',
      nextTier: 1,
    };
  }

  const tierMasteryMap = passageProgress.tierMasteryByTier ?? {};
  const tierAccuracyMap = passageProgress.tierAccuracyByTier ?? {};
  const maxTierPassed = passageProgress.maxTierPassed ?? 0;
  const tier4CleanPassed = Boolean(passageProgress.tier4CleanPassed);

  const tierEntries = Object.entries(tierMasteryMap) as [
    string,
    number | undefined,
  ][];
  let bestMastery = 0;
  for (const [tierStr, val] of tierEntries) {
    if (typeof val !== 'number') continue;
    const t = Number(tierStr) as MnemonicTier;
    const cap = t === 4 && !tier4CleanPassed ? 85 : TIER_MAX_MASTERY[t];
    bestMastery = Math.max(bestMastery, Math.min(cap, val));
  }

  const accValues = Object.values(tierAccuracyMap).filter(
    (v): v is number => typeof v === 'number'
  );
  const latestTierAcc =
    tierAccuracyMap[maxTierPassed as MnemonicTier] ??
    (accValues.length > 0 ? Math.max(...accValues) : null);

  const colorTier = getPassageScrollColorTier(bestMastery, tier4CleanPassed);

  const nextTier = (
    tier4CleanPassed ? 4 : Math.min(4, maxTierPassed + 1)
  ) as MnemonicTier;

  return {
    masteryPct: bestMastery,
    accuracyPct: latestTierAcc,
    maxTierPassed,
    tier4CleanPassed,
    colorTier,
    nextTier,
  };
}
