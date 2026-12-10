import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_HADITH_TEXT, HADITH_STAGES } from '../data/hadithJibril';
import {
  CHAIN_BOSS_LINKS,
  HADITH_JIBRIL_FLASHCARDS,
  verifyChainBossCanonicalIntegrity,
  verifyFlashcardDeckCanonicalIntegrity,
} from '../data/hadithFlashcards';
import { WELCOME_HADITH } from '../data/welcomeHadith';
import {
  advanceLessonSession,
  advanceSimulatedDay,
  calculateLessonAccuracy,
  createLessonSession,
  deterministicShuffle,
  evaluateAnswer,
  evaluateWordOrderPartialCredit,
  formatHadithText,
  getAdaptiveExerciseView,
  getDueScheduledExercises,
  INITIAL_USER_PROGRESS,
  isStageUnlocked,
  normalizeArabicSpacing,
  recordChainBossCompletion,
  recordFlashcardRating,
  recordPassageTierCompletion,
  recordStageCompletion,
  reconstructHadithFromStages,
  stripArabicTashkeel,
  verifyCanonicalHadithIntegrity,
} from './lessonEngine';
import {
  buildDailyFlashcardQueue,
  classifySilentConfidence,
  computeNextFlashcardState,
  DAILY_NEW_CARDS_LIMIT,
  getCardAnchorWords,
  getCardFirstLetterCueLine,
  getInitialFlashcardCardStep,
  resolveEffectiveFSRSOutcome,
} from './flashcardEngine';
import {
  buildTierMnemonicTokens,
  CAPSTONE_MNEMONIC_TEXT,
  evaluateMnemonicTierRun,
  getArabicFirstLetterStub,
  getColdRecallSpec,
  getFlowingMnemonicStub,
  getPassageScrollColorTier,
  isTypedWordMatch,
  normalizeArabicForTyping,
} from './mnemonicEngine';
import {
  buildSpokenQuery,
  normalizeVoiceSource,
  VOICE_OPTIONS,
  VOICE_SOURCE_OPTIONS,
} from './speechPrompt';
import {
  AMBIENCE_DUCKED_GAIN,
  AMBIENCE_NORMAL_GAIN,
  computeAmbienceTarget,
} from './ambienceControl';
import { getHashForView, parseAppViewFromHash, parseInitialAppView } from './viewRouting';
import { classifyButtonHoverKind } from './hoverClassifier';
import {
  computeDustMotePixel,
  DUST_MOTES,
  LANTERN_ANCHOR,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SKY_STAR_MAX_Y,
  TWINKLE_STARS,
} from './pixelHeroScene';
import {
  alignTranscribedTimestamps,
  buildWeightedWordTimings,
  computeOralSliceCutoffWordCount,
  findActiveWordIndex,
  parseEdgeWordBoundaries,
  resolveWordIlluminationState,
  splitArabicWords,
  stripArabicDiacritics,
} from './wordTimestamps';
import { computeProgressGaugeMetrics } from './progressGauge';
import { getNawawiThematicVolumes, NAWAWI_FORTY_HADITHS } from '../data/nawawiForty';
import {
  buildLivingScrollPassages,
  buildManuscriptChapters,
  buildReinforcementDrillStage,
  buildWindingHadithNodes,
  computeChainBossEligibility,
  computeHadithMasteryMetrics,
  formatTopMasterySummary,
  getChapterCtaLabel,
  getStageOpeningExcerpt,
  MASTERY_UNLOCK_THRESHOLD,
  toArabicDigits,
} from './manuscriptMap';

test('canonical Hadith Jibril text reconstructs word-for-word without any error', () => {
  assert.equal(verifyCanonicalHadithIntegrity(), true);
  assert.equal(
    reconstructHadithFromStages(HADITH_STAGES),
    normalizeArabicSpacing(CANONICAL_HADITH_TEXT)
  );
});

test('all 7 stages follow the 4-step cognitive ramp, max 4 semantic chunks, zero decoy chips, and zero fabricated Hadith wording', () => {
  assert.equal(HADITH_STAGES.length, 7);

  const BANNED_FAKE_WORDS = [
    'طويل القامة',
    'طَوِيلُ الْقَامَةِ',
    'إِنْ قَدَرْتَ',
    'وَقَضَائِهِ',
    'تَخْشَاهُ',
    'يَسْمَعُكَ',
    'الضُّعَفَاءَ',
    'شَرِيعَتَكُمْ',
  ];

  const serializedStages = JSON.stringify(HADITH_STAGES);
  for (const banned of BANNED_FAKE_WORDS) {
    assert.equal(
      serializedStages.includes(banned),
      false,
      `Found banned fabricated distractor "${banned}" in HADITH_STAGES`
    );
  }

  for (const stage of HADITH_STAGES) {
    assert.equal(stage.exercises.length, 4, `${stage.id} must have 4 cognitive steps`);
    assert.equal(stage.exercises[0].cognitivePhase, 'encoding');
    assert.equal(stage.exercises[1].cognitivePhase, 'recall');
    assert.equal(stage.exercises[2].cognitivePhase, 'reconstruction');
    assert.equal(stage.exercises[3].cognitivePhase, 'synthesis');

    const wordOrderEx = stage.exercises[2];
    if (wordOrderEx.type !== 'word_order') {
      throw new Error(`Expected word_order at step 3 of ${stage.id}`);
    }
    assert.ok(
      wordOrderEx.correctTokens.length >= 3 && wordOrderEx.correctTokens.length <= 4,
      `${stage.id} word_order must use 3-4 semantic chunks (got ${wordOrderEx.correctTokens.length})`
    );
    assert.equal(wordOrderEx.extraDistractors, undefined);
    assert.equal(wordOrderEx.stepDownCloze.options.length, 2);
  }

  assert.equal(isStageUnlocked(HADITH_STAGES[0], []), true);
  assert.equal(isStageUnlocked(HADITH_STAGES[1], []), false);
  assert.equal(isStageUnlocked(HADITH_STAGES[1], ['stage-1']), true);
});

test('evaluateAnswer validates comprehension, fill_blank, word_order, and match_pairs', () => {
  const s1 = HADITH_STAGES[0];
  const compQ = s1.exercises[0];
  if (compQ.type !== 'comprehension') throw new Error('Expected comprehension');
  assert.equal(evaluateAnswer(compQ, compQ.correctAnswer), true);
  assert.equal(evaluateAnswer(compQ, compQ.options[1]), false);

  const fillQ = s1.exercises[1];
  if (fillQ.type !== 'fill_blank') throw new Error('Expected fill_blank');
  assert.equal(evaluateAnswer(fillQ, 'عند رسول الله'), true);
  assert.equal(evaluateAnswer(fillQ, 'جلس إلى النبي'), false);

  const wordQ = s1.exercises[2];
  if (wordQ.type !== 'word_order') throw new Error('Expected word_order');
  assert.equal(evaluateAnswer(wordQ, wordQ.correctTokens), true);
  assert.equal(evaluateAnswer(wordQ, [...wordQ.correctTokens].reverse()), false);

  const matchQ = s1.exercises[3];
  if (matchQ.type !== 'match_pairs') throw new Error('Expected match_pairs');
  assert.equal(
    evaluateAnswer(matchQ, { p1: 'p1', p2: 'p2', p3: 'p3', p4: 'p4' }),
    true
  );
  assert.equal(
    evaluateAnswer(matchQ, { p1: 'p2', p2: 'p1', p3: 'p3', p4: 'p4' }),
    false
  );
});

test('evaluateWordOrderPartialCredit identifies locked exact slots and misplaced slots', () => {
  const wordQ = HADITH_STAGES[0].exercises[2];
  if (wordQ.type !== 'word_order') throw new Error('Expected word_order');
  const [c0, c1, c2, c3] = wordQ.correctTokens;

  const partial = evaluateWordOrderPartialCredit(wordQ.correctTokens, [c0, c2, c1, c3]);
  assert.equal(partial.isExact, false);
  assert.deepEqual(partial.lockedIndices, [0, 3]);
  assert.deepEqual(partial.misplacedIndices, [1, 2]);

  const exact = evaluateWordOrderPartialCredit(wordQ.correctTokens, [c0, c1, c2, c3]);
  assert.equal(exact.isExact, true);
  assert.deepEqual(exact.lockedIndices, [0, 1, 2, 3]);
  assert.deepEqual(exact.misplacedIndices, []);
});

test('adaptive scaffolding shows hint on 1st miss, steps down to 2-option cloze on 2nd miss, never locks out at 0 hearts, and schedules harder check for next stage', () => {
  const stage1 = HADITH_STAGES[0];
  let session = createLessonSession(stage1, true);
  assert.equal(session.phase, 'playing');
  assert.equal(session.queue.length, 4);

  session = advanceLessonSession(session, false);
  assert.equal(session.missCountByExerciseId[stage1.exercises[0].id], 1);
  assert.equal(session.hearts, 4);
  const viewAfter1Miss = getAdaptiveExerciseView(stage1.exercises[0], 1);
  assert.equal(viewAfter1Miss.showHint, true);
  assert.equal(viewAfter1Miss.isSteppedDown, false);

  const wordOrderEx = stage1.exercises[2];
  session = advanceLessonSession(session, true);
  session = advanceLessonSession(session, false);
  session = advanceLessonSession(session, true);
  session = advanceLessonSession(session, false);
  assert.equal(session.missCountByExerciseId[stage1.exercises[0].id], 2);
  assert.equal(session.deferredExerciseIds.includes(stage1.exercises[0].id), true);

  session = advanceLessonSession(session, false);
  assert.equal(session.missCountByExerciseId[wordOrderEx.id], 2);
  const steppedWordOrder = getAdaptiveExerciseView(wordOrderEx, 2);
  assert.equal(steppedWordOrder.isSteppedDown, true);
  assert.equal(steppedWordOrder.steppedDownKind, 'guided_cloze');
  assert.equal(steppedWordOrder.twoOptions.length, 2);
  if (wordOrderEx.type !== 'word_order') throw new Error('Expected word_order');
  assert.equal(
    evaluateAnswer(wordOrderEx, wordOrderEx.stepDownCloze.correctAnswer, 2),
    true
  );

  while (session.phase === 'playing') {
    session = advanceLessonSession(session, true);
  }
  assert.equal(session.phase, 'summary');
  assert.equal(session.completedUniqueIds.length, 4);

  const updated = recordStageCompletion(
    INITIAL_USER_PROGRESS,
    stage1,
    session,
    '2026-12-05'
  );
  assert.deepEqual(updated.completedStageIds, ['stage-1']);
  assert.ok(updated.scheduledReviews.some((r) => r.exerciseId === wordOrderEx.id && r.targetStageOrder === 2));

  const dueForStage2 = getDueScheduledExercises(updated, HADITH_STAGES[1]);
  assert.ok(dueForStage2.some((e) => e.id === wordOrderEx.id));
});

test('missed exercise is re-queued and accuracy + XP update properly', () => {
  const stage = HADITH_STAGES[0];
  let session = createLessonSession(stage, true);
  assert.equal(session.phase, 'playing');
  assert.equal(session.queue.length, stage.exercises.length);

  session = advanceLessonSession(session, false);
  assert.equal(session.mistakesCount, 1);
  assert.equal(session.combo, 0);
  assert.equal(session.queue.length, stage.exercises.length + 1);
  assert.equal(session.hearts, 4);

  while (session.phase === 'playing') {
    session = advanceLessonSession(session, true);
  }
  assert.equal(session.phase, 'summary');
  assert.equal(session.completedUniqueIds.length, stage.exercises.length);
  assert.equal(calculateLessonAccuracy(session), 80);

  const updated = recordStageCompletion(
    INITIAL_USER_PROGRESS,
    stage,
    session,
    '2026-12-05'
  );
  assert.deepEqual(updated.completedStageIds, ['stage-1']);
  assert.ok(updated.xp > stage.xpReward);
  assert.equal(updated.bestAccuracyByStage['stage-1'], 80);
});

test('deterministicShuffle preserves all elements', () => {
  const items = ['أ', 'ب', 'ج', 'د'];
  const shuffled = deterministicShuffle(items, 'seed-1');
  assert.equal(shuffled.length, 4);
  assert.deepEqual([...shuffled].sort(), [...items].sort());
});

test('buildSpokenQuery speaks only the question instruction during drills without reading Hadith text', () => {
  const s1 = HADITH_STAGES[0];
  const compQ = s1.exercises[0];
  if (compQ.type !== 'comprehension') throw new Error('Expected comprehension');
  const compSpoken = buildSpokenQuery(compQ);
  assert.equal(compSpoken.styleMode, 'prompt');
  assert.equal(compSpoken.text, compQ.instruction);

  const fillQ = s1.exercises[1];
  if (fillQ.type !== 'fill_blank') throw new Error('Expected fill_blank');
  const fillSpoken = buildSpokenQuery(fillQ);
  assert.equal(fillSpoken.styleMode, 'prompt');
  assert.equal(fillSpoken.text, fillQ.instruction);
  assert.equal(fillSpoken.text.includes(fillQ.beforeBlank), false);
  assert.equal(fillSpoken.text.includes(fillQ.correctAnswer), false);

  const wordQ = s1.exercises[2];
  if (wordQ.type !== 'word_order') throw new Error('Expected word_order');
  const wordSpoken = buildSpokenQuery(wordQ);
  assert.equal(wordSpoken.text, wordQ.instruction);
  assert.equal(wordSpoken.text.includes(wordQ.contextPrompt), false);

  const matchSpoken = buildSpokenQuery(s1.exercises[3]);
  assert.equal(matchSpoken.text, s1.exercises[3].instruction);

  assert.deepEqual(
    VOICE_OPTIONS.map((v) => v.id),
    ['Charon', 'Fenrir', 'Puck']
  );
});

test('computeAmbienceTarget handles mute, normal Fajr ambience, and automatic voice ducking', () => {
  assert.deepEqual(
    computeAmbienceTarget({
      soundEnabled: false,
      fajrAmbienceEnabled: true,
      isVoiceActive: false,
    }),
    { active: false, ducked: false, targetGain: 0 }
  );

  assert.deepEqual(
    computeAmbienceTarget({
      soundEnabled: true,
      fajrAmbienceEnabled: false,
      isVoiceActive: false,
    }),
    { active: false, ducked: false, targetGain: 0 }
  );

  assert.deepEqual(
    computeAmbienceTarget({
      soundEnabled: true,
      fajrAmbienceEnabled: true,
      isVoiceActive: false,
    }),
    { active: true, ducked: false, targetGain: AMBIENCE_NORMAL_GAIN }
  );

  assert.deepEqual(
    computeAmbienceTarget({
      soundEnabled: true,
      fajrAmbienceEnabled: true,
      isVoiceActive: true,
    }),
    { active: true, ducked: true, targetGain: AMBIENCE_DUCKED_GAIN }
  );
});

test('viewRouting maps between hero, stages, settings, and reader hashes', () => {
  assert.equal(parseAppViewFromHash(''), 'hero');
  assert.equal(parseAppViewFromHash('#/'), 'hero');
  assert.equal(parseAppViewFromHash('#/hero'), 'hero');
  assert.equal(parseAppViewFromHash('#/stages'), 'stages');
  assert.equal(parseAppViewFromHash('#stages'), 'stages');
  assert.equal(parseAppViewFromHash('#/settings'), 'settings');
  assert.equal(parseAppViewFromHash('#settings'), 'settings');
  assert.equal(parseAppViewFromHash('#/reader'), 'reader');
  assert.equal(getHashForView('hero'), '#/');
  assert.equal(getHashForView('stages'), '#/stages');
  assert.equal(getHashForView('settings'), '#/settings');
  assert.equal(getHashForView('reader'), '#/reader');
});

test('WELCOME_HADITH matches verified Sahih al-Bukhari #71 / Muslim #1037 wording', () => {
  assert.equal(
    WELCOME_HADITH.text,
    '«مَنْ يُرِدِ اللَّهُ بِهِ خَيْرًا يُفَقِّهْهُ فِي الدِّينِ»'
  );
  assert.equal(WELCOME_HADITH.text.includes('كان'), false);
});

test('classifyButtonHoverKind gives Start Now buttons an attracting hoverStart sound and regular buttons a subtle hover', () => {
  assert.equal(classifyButtonHoverKind('ابدأ التعلّم الآن'), 'hoverStart');
  assert.equal(classifyButtonHoverKind('واصل التعلّم الآن'), 'hoverStart');
  assert.equal(classifyButtonHoverKind('ابدأ الآن'), 'hoverStart');
  assert.equal(classifyButtonHoverKind('ابدأ الحفظ'), 'hoverStart');
  assert.equal(classifyButtonHoverKind('ابدأ الأسئلة'), 'hoverStart');
  assert.equal(classifyButtonHoverKind('أو انتقل مباشرة إلى التمرين السريع'), 'hoverStart');
  assert.equal(classifyButtonHoverKind('أي زر آخر', 'start'), 'hoverStart');

  assert.equal(classifyButtonHoverKind('الإعدادات'), 'hover');
  assert.equal(classifyButtonHoverKind('نص الحديث'), 'hover');
  assert.equal(classifyButtonHoverKind('تحقق'), 'hover');
  assert.equal(classifyButtonHoverKind('قراءة نص الحديث كاملاً'), 'hover');
});

test('voiceSource defaults to unlimited free neural Arabic speech and normalizes saved values', () => {
  assert.equal(INITIAL_USER_PROGRESS.voiceSource, 'neural');
  assert.equal(normalizeVoiceSource(undefined), 'neural');
  assert.equal(normalizeVoiceSource('browser'), 'neural');
  assert.equal(normalizeVoiceSource('unknown'), 'neural');
  assert.equal(normalizeVoiceSource('neural'), 'neural');
  assert.equal(normalizeVoiceSource('gemini'), 'gemini');
  assert.deepEqual(
    VOICE_SOURCE_OPTIONS.map((o) => o.id),
    ['neural', 'gemini']
  );
});

test('pixel-locked 344x192 overlay defines lantern flicker, 5 upper-sky stars, and 6 crisp 1px dust motes', () => {
  assert.equal(SCENE_WIDTH, 344);
  assert.equal(SCENE_HEIGHT, 192);
  assert.deepEqual(LANTERN_ANCHOR, { x: 122, y: 108 });

  assert.equal(TWINKLE_STARS.length, 5);
  for (const star of TWINKLE_STARS) {
    assert.ok(star.y < SKY_STAR_MAX_Y);
    assert.ok(star.x >= 0 && star.x < SCENE_WIDTH);
  }

  assert.equal(DUST_MOTES.length, 6);
  for (const mote of DUST_MOTES) {
    const pos = computeDustMotePixel(mote, 1.5);
    assert.ok(Number.isInteger(pos.x) && Number.isInteger(pos.y));
    assert.ok(pos.x >= 0 && pos.x < SCENE_WIDTH);
    assert.ok(pos.y >= 0 && pos.y < SCENE_HEIGHT);
  }
});

test('Tashkeel formatting helper toggles diacritics while preserving exact Sahih Muslim wording and word count', () => {
  assert.equal(INITIAL_USER_PROGRESS.tashkeelEnabled, true);

  const vocalized = HADITH_STAGES[0].text;
  assert.ok(/[\u064B-\u065F]/.test(vocalized));
  assert.equal(formatHadithText(vocalized, true), vocalized);

  const plain = formatHadithText(vocalized, false);
  assert.equal(/[\u064B-\u065F]/.test(plain), false);
  assert.equal(stripArabicTashkeel(vocalized), plain);
  assert.ok(plain.includes('عن عمر بن الخطاب رضي الله عنه قال:'));

  for (const stage of HADITH_STAGES) {
    assert.equal(
      splitArabicWords(stage.text).length,
      splitArabicWords(stripArabicTashkeel(stage.text)).length,
      `Word count must remain identical with or without Tashkeel in ${stage.id}`
    );
  }

  const fillQ = HADITH_STAGES[0].exercises[1];
  assert.equal(evaluateAnswer(fillQ, 'عِنْدَ رَسُولِ اللَّهِ'), true);
  assert.equal(evaluateAnswer(fillQ, 'عند رسول الله'), true);
});

test('wordTimestamps splits whole Arabic words, builds weighted fallbacks, aligns skipped words monotonically, and finds active index', () => {
  const sample = 'بَيْنَمَا نَحْنُ عِنْدَ رَسُولِ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ';
  const words = splitArabicWords(sample);
  assert.equal(words.length, 9);
  assert.equal(words[0], 'بَيْنَمَا');
  assert.equal(words[8], 'وَسَلَّمَ');

  const weighted = buildWeightedWordTimings(words, 9.0);
  assert.equal(weighted.length, words.length);
  for (let i = 1; i < weighted.length; i++) {
    assert.ok(weighted[i].startSec >= weighted[i - 1].startSec);
    assert.ok(weighted[i].endSec > weighted[i].startSec);
  }

  // Simulated Gemini transcription where word #2 ("عند") was merged or missed
  const aligned = alignTranscribedTimestamps(
    words,
    [
      { word: 'بينما', startSec: 0.1, endSec: 0.6 },
      { word: 'نحن', startSec: 0.65, endSec: 0.95 },
      { word: 'رسول', startSec: 1.45, endSec: 1.9 },
      { word: 'الله', startSec: 1.95, endSec: 2.4 },
      { word: 'صلى', startSec: 2.45, endSec: 2.85 },
      { word: 'الله', startSec: 2.9, endSec: 3.3 },
      { word: 'عليه', startSec: 3.35, endSec: 3.75 },
      { word: 'وسلم', startSec: 3.8, endSec: 4.35 },
    ],
    4.5
  );
  assert.equal(aligned.length, words.length);
  assert.ok(aligned[2].startSec >= aligned[1].endSec);
  assert.ok(aligned[2].endSec <= aligned[3].startSec + 0.001);

  assert.equal(findActiveWordIndex(aligned, 0.02), -1);
  assert.equal(findActiveWordIndex(aligned, 0.2), 0);
  assert.equal(findActiveWordIndex(aligned, 1.1), 2);
  assert.equal(findActiveWordIndex(aligned, 4.0), 8);

  const rawChunks = [
    '{"Metadata":[{"Type":"WordBoundary","Data":{"Offset":1000000,"Duration":5125000,"text":{"Text":"بَيْنَمَا","Length":9,"BoundaryType":"WordBoundary"}}}]}',
    '{"Metadata":[{"Type":"WordBoundary","Data":{"Offset":6250000,"Duration":3125000,"text":{"Text":"نَحْنُ","Length":6,"BoundaryType":"WordBoundary"}}}]}',
  ];
  const parsed = parseEdgeWordBoundaries(rawChunks);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].word, 'بَيْنَمَا');
  assert.equal(parsed[0].startSec, 0.1);
  assert.equal(parsed[0].endSec, 0.6125);
  assert.equal(parsed[1].word, 'نَحْنُ');
  assert.equal(parsed[1].startSec, 0.625);
  assert.equal(parsed[1].endSec, 0.9375);

  // Diacritics stripped in weights -> vocalized & stripped yield exact same fallback timings
  assert.equal(stripArabicDiacritics('قَالَ:'), 'قال:');
  const vocalWeights = buildWeightedWordTimings(['قَالَ:', 'نَحْنُ'], 5.0);
  const plainWeights = buildWeightedWordTimings(['قال:', 'نحن'], 5.0);
  assert.equal(vocalWeights[0].endSec.toFixed(4), plainWeights[0].endSec.toFixed(4));
  assert.equal(vocalWeights[1].endSec, 5.0);
});

test('computeProgressGaugeMetrics tracks 4 diamond milestones, escalating glow levels, and 4/4 triumph state', () => {
  const preview = computeProgressGaugeMetrics({
    completedCount: 0,
    totalCount: 4,
    isPreview: true,
    celebratingMilestoneIdx: null,
  });
  assert.equal(preview.fillPercent, 5);
  assert.equal(preview.glowLevel, 0);
  assert.equal(preview.isComplete, false);
  assert.equal(preview.milestones.filter((m) => m.reached).length, 0);

  const step2 = computeProgressGaugeMetrics({
    completedCount: 2,
    totalCount: 4,
    isPreview: false,
    celebratingMilestoneIdx: 2,
  });
  assert.equal(step2.fillPercent, 50);
  assert.equal(step2.glowLevel, 2);
  assert.equal(step2.milestones[0].reached, true);
  assert.equal(step2.milestones[1].reached, true);
  assert.equal(step2.milestones[1].justReached, true);
  assert.equal(step2.milestones[2].reached, false);

  const step4 = computeProgressGaugeMetrics({
    completedCount: 4,
    totalCount: 4,
    isPreview: false,
    celebratingMilestoneIdx: 4,
  });
  assert.equal(step4.fillPercent, 100);
  assert.equal(step4.glowLevel, 4);
  assert.equal(step4.isComplete, true);
  assert.equal(step4.milestones.every((m) => m.reached), true);
});

test('resolveWordIlluminationState starts unread words dimmed, keeps passed words gold, and stays golden after audio finishes until replay', () => {
  // Initial idle/waiting state: every word stays calm dimmed (never white flash)
  for (let i = 0; i < 5; i++) {
    assert.equal(
      resolveWordIlluminationState({
        wordIndex: i,
        isPlaying: false,
        activeWordIndex: -1,
        maxReachedWordIndex: -1,
        isCompleted: false,
      }),
      'unread'
    );
  }

  // Mid-playback at word 2: 0..1 read, 2 active, 3..4 unread
  assert.equal(
    resolveWordIlluminationState({
      wordIndex: 0,
      isPlaying: true,
      activeWordIndex: 2,
      maxReachedWordIndex: 2,
      isCompleted: false,
    }),
    'read'
  );
  assert.equal(
    resolveWordIlluminationState({
      wordIndex: 2,
      isPlaying: true,
      activeWordIndex: 2,
      maxReachedWordIndex: 2,
      isCompleted: false,
    }),
    'active'
  );
  assert.equal(
    resolveWordIlluminationState({
      wordIndex: 3,
      isPlaying: true,
      activeWordIndex: 2,
      maxReachedWordIndex: 2,
      isCompleted: false,
    }),
    'unread'
  );

  // Completed playback: ALL words stay persistently golden ('read') even when isPlaying becomes false
  for (let i = 0; i < 5; i++) {
    assert.equal(
      resolveWordIlluminationState({
        wordIndex: i,
        isPlaying: false,
        activeWordIndex: -1,
        maxReachedWordIndex: 4,
        isCompleted: true,
      }),
      'read'
    );
  }
});

test('parseInitialAppView resolves /stages pathname and hash routes cleanly', () => {
  assert.equal(parseInitialAppView('', '/stages'), 'stages');
  assert.equal(parseInitialAppView('#/', '/stages'), 'stages');
  assert.equal(parseInitialAppView('#/stages', '/'), 'stages');
  assert.equal(parseInitialAppView('', '/settings'), 'settings');
  assert.equal(parseInitialAppView('', '/reader'), 'reader');
  assert.equal(parseInitialAppView('', '/'), 'hero');
});

test('manuscriptMap computes 40-Hadith thematic volumes, honest <90% caps until Tier 4 Blind Recall, and Living Scroll colors', () => {
  assert.equal(NAWAWI_FORTY_HADITHS.length, 40);
  assert.deepEqual(
    NAWAWI_FORTY_HADITHS.map((h) => h.order),
    Array.from({ length: 40 }, (_, i) => i + 1)
  );
  const volumes = getNawawiThematicVolumes();
  assert.equal(volumes.length, 4);
  for (const vol of volumes) {
    assert.equal(vol.hadiths.length, 10, `Volume ${vol.volume} must contain 10 Hadiths`);
  }
  const availableHadiths = NAWAWI_FORTY_HADITHS.filter((h) => h.isAvailableNow);
  assert.equal(availableHadiths.length, 1);
  assert.equal(availableHadiths[0].title, 'حديث جبريل عليه السلام');
  assert.equal(MASTERY_UNLOCK_THRESHOLD, 90);

  assert.equal(getChapterCtaLabel('mastered', true), 'مراجعة الفصل');
  assert.equal(getChapterCtaLabel('active', false), 'ابدأ المرحلة');
  assert.equal(getChapterCtaLabel('active', true), 'واصل الحفظ');

  // 0/7 fresh state
  const freshMetrics = computeHadithMasteryMetrics(INITIAL_USER_PROGRESS, HADITH_STAGES);
  assert.equal(freshMetrics.accuracyPct, 0);
  assert.equal(freshMetrics.retentionPct, 0);
  assert.equal(freshMetrics.masteryPct, 0);
  assert.equal(freshMetrics.currentPassageOrder, 1);
  assert.equal(freshMetrics.ctaLabel, 'ابدأ جلسة اليوم');
  assert.equal(freshMetrics.isNeedsReinforcement, false);
  assert.equal(freshMetrics.isUnlockedNextHadith, false);

  // Mid-progress (3/7 legacy stages completed -> honestly capped to <= 25% cream tier, never inflated)
  const sampleProgress = {
    ...INITIAL_USER_PROGRESS,
    xp: 230,
    completedStageIds: ['stage-1', 'stage-2', 'stage-3'],
    bestAccuracyByStage: { 'stage-1': 100, 'stage-2': 92, 'stage-3': 100 },
  };
  const midMetrics = computeHadithMasteryMetrics(sampleProgress, HADITH_STAGES);
  assert.equal(midMetrics.completedCount, 3);
  assert.equal(midMetrics.blindClearedCount, 0);
  assert.equal(midMetrics.currentPassageOrder, 4);
  assert.ok(midMetrics.masteryPct < 90);

  const mastery = formatTopMasterySummary(sampleProgress, HADITH_STAGES.length);
  assert.equal(mastery.masteryPercent, midMetrics.masteryPct);
  assert.equal(mastery.blindClearedCount, 0);
  assert.ok(mastery.fullText.includes('٠/٧'));

  // Hard Honesty Cap: Even if all 7 stages complete Tier 1–3 cleanly, overall mastery stays < 90% until Tier 4 Blind Recall passes!
  let progressWithTiers1To3 = { ...INITIAL_USER_PROGRESS };
  for (const stage of HADITH_STAGES) {
    const eval3 = evaluateMnemonicTierRun({
      tier: 3,
      totalBlankCount: 20,
      mistakesCount: 0,
      hintsUsedCount: 0,
    });
    assert.equal(eval3.masteryAwardedPct, 75);
    progressWithTiers1To3 = recordPassageTierCompletion(
      progressWithTiers1To3,
      stage,
      eval3,
      '2026-12-09'
    );
  }
  const tier3LockedMetrics = computeHadithMasteryMetrics(progressWithTiers1To3, HADITH_STAGES);
  assert.equal(tier3LockedMetrics.isAllStagesCompleted, true);
  assert.equal(tier3LockedMetrics.isAllBlindRecallPassed, false);
  assert.ok(tier3LockedMetrics.masteryPct < 90);
  assert.equal(tier3LockedMetrics.isUnlockedNextHadith, false);

  const scrollDuringTier3 = buildLivingScrollPassages(progressWithTiers1To3, HADITH_STAGES);
  assert.equal(scrollDuringTier3.length, 7);
  assert.equal(scrollDuringTier3[0].colorTier, 'amber');

  // Passing Tier 4 Zero-Cue Blind Recall cleanly across all 7 passages unlocks >= 90% & gold calligraphy!
  let blindMasteredProgress = { ...progressWithTiers1To3 };
  for (const stage of HADITH_STAGES) {
    const eval4 = evaluateMnemonicTierRun({
      tier: 4,
      totalBlankCount: 24,
      mistakesCount: 0,
      hintsUsedCount: 0,
      coldRecallTotal: stage.order > 1 ? 6 : 0,
      coldRecallMistakes: 0,
      coldRecallHints: 0,
    });
    assert.equal(eval4.tier4CleanPassed, true);
    assert.equal(eval4.masteryAwardedPct, 100);
    blindMasteredProgress = recordPassageTierCompletion(
      blindMasteredProgress,
      stage,
      eval4,
      '2026-12-09'
    );
  }
  const unlockedGate = computeHadithMasteryMetrics(blindMasteredProgress, HADITH_STAGES);
  assert.equal(unlockedGate.isAllBlindRecallPassed, true);
  assert.ok(unlockedGate.masteryPct >= 90);
  assert.equal(unlockedGate.isNeedsReinforcement, false);
  assert.equal(unlockedGate.isUnlockedNextHadith, true);

  const scrollAfterTier4 = buildLivingScrollPassages(blindMasteredProgress, HADITH_STAGES);
  assert.equal(scrollAfterTier4.every((p) => p.colorTier === 'gold'), true);

  // Reinforcement drill helper still works cleanly when weak accuracy exists
  const weakCompletedProgress = {
    ...INITIAL_USER_PROGRESS,
    completedStageIds: HADITH_STAGES.map((s) => s.id),
    bestAccuracyByStage: {
      'stage-1': 70,
      'stage-2': 75,
      'stage-3': 80,
      'stage-4': 65,
      'stage-5': 80,
      'stage-6': 75,
      'stage-7': 75,
    },
    scheduledReviews: [
      { exerciseId: 's4-q2', fromStageId: 'stage-4', targetStageOrder: 7 },
    ],
  };
  const drillStage = buildReinforcementDrillStage(weakCompletedProgress, HADITH_STAGES);
  assert.ok(drillStage.id.startsWith('reinforcement-'));
  assert.equal(drillStage.exercises.length, 4);
  assert.equal(drillStage.exercises[0].id, 's4-q2');

  const chapters = buildManuscriptChapters(
    HADITH_STAGES,
    sampleProgress,
    HADITH_STAGES[3]
  );
  assert.equal(chapters.length, 7);

  const excerpt = getStageOpeningExcerpt(HADITH_STAGES[0].text, true, 90);
  assert.ok(excerpt.endsWith('...'));
  assert.equal(toArabicDigits(43), '٤٣');
});

test('mnemonicEngine normalizes Arabic input, generates Tiers 1-4 accurately, deducts hints, and enforces Hard Honesty Cap', () => {
  // Zero-Tashkeel, punctuation stripping, Alef normalization (أ/إ/آ -> ا), ى/ي and ة/ه tolerance
  assert.equal(normalizeArabicForTyping('«الْإِسْلَامُ»'), 'الاسلام');
  assert.equal(normalizeArabicForTyping('صَلَّى،'), 'صلي');
  assert.equal(isTypedWordMatch('الاسلام', '«الْإِسْلَامُ'), true);
  assert.equal(isTypedWordMatch('صلي', 'صَلَّى'), true);
  assert.equal(isTypedWordMatch('الصلاه', 'الصَّلَاةَ،'), true);
  assert.equal(isTypedWordMatch('عمر', 'عُمَرَ'), true);
  assert.equal(isTypedWordMatch('كلمه_خاطئه', 'عُمَرَ'), false);

  // First-letter mnemonic stubs & progressive hint reveals
  assert.equal(getArabicFirstLetterStub('بَيَاضِ', true, 1), 'بَـ...');
  assert.equal(getArabicFirstLetterStub('رَجُلٌ', true, 1), 'رَ...');
  assert.equal(getArabicFirstLetterStub('تَشْهَدَ', false, 1), 'تـ...');
  assert.equal(getArabicFirstLetterStub('تَشْهَدَ', false, 2), 'تشـ...');
  assert.equal(getArabicFirstLetterStub('بَيَاضِ', true, 0), '');

  const stage2Text = HADITH_STAGES[1].text;

  // Tier 1: ~35% blanks with first_letter cues
  const tier1Tokens = buildTierMnemonicTokens(stage2Text, 1, 't1');
  const tier1Blanks = tier1Tokens.filter((t) => t.isBlank);
  const tier1Ratio = tier1Blanks.length / tier1Tokens.length;
  assert.ok(tier1Ratio >= 0.3 && tier1Ratio <= 0.42, `Tier 1 ratio ${tier1Ratio} should be ~35%`);
  assert.equal(tier1Blanks.every((t) => t.cueType === 'first_letter'), true);

  // Tier 2: 80%-100% first_letter stubs
  const tier2Tokens = buildTierMnemonicTokens(stage2Text, 2, 't2');
  const tier2Stubs = tier2Tokens.filter((t) => t.cueType === 'first_letter');
  const tier2Ratio = tier2Stubs.length / tier2Tokens.length;
  assert.ok(tier2Ratio >= 0.85 && tier2Ratio <= 1.0, `Tier 2 ratio ${tier2Ratio} must be 80-100%`);

  // Tier 3: ONLY clause-opening words have first_letter; words in between are empty blanks
  const tier3Tokens = buildTierMnemonicTokens(stage2Text, 3, 't3');
  assert.equal(tier3Tokens.every((t) => t.isBlank), true);
  for (const tok of tier3Tokens) {
    assert.equal(tok.cueType, tok.isClauseStart ? 'first_letter' : 'empty');
  }
  assert.ok(tier3Tokens.some((t) => t.cueType === 'empty'));

  // Tier 4: Zero cues, zero mnemonics (100% empty) + Cold Recall in Stages 2–7
  const tier4Tokens = buildTierMnemonicTokens(stage2Text, 4, 't4');
  assert.equal(tier4Tokens.every((t) => t.isBlank && t.cueType === 'empty'), true);
  assert.equal(getColdRecallSpec(1, HADITH_STAGES), null);
  const cold2 = getColdRecallSpec(2, HADITH_STAGES);
  assert.ok(cold2 && cold2.tokens.every((t) => t.isBlank && t.cueType === 'empty'));

  // Capstone mnemonic text uses authentic Sahih Muslim phrasing
  assert.ok(CAPSTONE_MNEMONIC_TEXT.includes('دِينَكُمْ'));

  // Hint penalty explicitly deducts accuracy and caps heavy-hint Tier 4 below 90%
  const cleanTier4 = evaluateMnemonicTierRun({
    tier: 4,
    totalBlankCount: 20,
    mistakesCount: 0,
    hintsUsedCount: 0,
  });
  assert.equal(cleanTier4.accuracyPct, 100);
  assert.equal(cleanTier4.masteryAwardedPct, 100);
  assert.equal(cleanTier4.tier4CleanPassed, true);

  const hintHeavyTier4 = evaluateMnemonicTierRun({
    tier: 4,
    totalBlankCount: 20,
    mistakesCount: 1,
    hintsUsedCount: 4,
  });
  assert.ok(hintHeavyTier4.accuracyPct < 88);
  assert.ok(hintHeavyTier4.masteryAwardedPct < 90);
  assert.equal(hintHeavyTier4.tier4CleanPassed, false);

  // Scroll color tier mapping check
  assert.equal(getPassageScrollColorTier(0, false), 'slate');
  assert.equal(getPassageScrollColorTier(25, false), 'cream');
  assert.equal(getPassageScrollColorTier(55, false), 'amber');
  assert.equal(getPassageScrollColorTier(75, false), 'amber');
  assert.equal(getPassageScrollColorTier(85, false), 'amber');
  assert.equal(getPassageScrollColorTier(92, true), 'gold');
});

test('all comprehension questions are short natural Arabic without duplicate promptText or overly long choices', () => {
  const STIFF_TERMS = ['استئثار', 'الباطنة', 'المقامان', 'العلاقة التربوية', 'الفارق الجوهري'];
  for (const stage of HADITH_STAGES) {
    for (const ex of stage.exercises) {
      if (ex.type === 'comprehension') {
        assert.equal(ex.promptText, '', `${ex.id} must have empty promptText to avoid double instructions`);
        for (const term of STIFF_TERMS) {
          assert.equal(ex.instruction.includes(term), false, `Stiff term "${term}" in ${ex.id}`);
        }
        assert.ok(ex.instruction.split(/\s+/).length <= 9, `${ex.id} instruction too long`);
        for (const opt of ex.options) {
          const wordCount = opt.trim().split(/\s+/).length;
          assert.ok(wordCount >= 2 && wordCount <= 7, `${ex.id} option "${opt}" has ${wordCount} words`);
        }
      }
    }
  }
});

test('flashcard deck reconstructs canonical Sahih Muslim Hadith Jibril word-for-word', () => {
  assert.equal(HADITH_JIBRIL_FLASHCARDS.length, 9);
  assert.equal(verifyFlashcardDeckCanonicalIntegrity(), true);

  const firstCard = HADITH_JIBRIL_FLASHCARDS[0];
  const anchor = getCardAnchorWords(firstCard, (t) => formatHadithText(t, true));
  assert.equal(anchor, 'عَنْ عُمَرَ');

  const cueLine = getCardFirstLetterCueLine(firstCard, true);
  assert.ok(cueLine.length > 5);
  assert.ok(cueLine[0].startsWith('عَ'));
});

test('FSRS flashcard engine paces 3 new cards per day, promotes tiers/intervals, and unlocks Tier 2+ on simulated +1 day', () => {
  assert.equal(INITIAL_USER_PROGRESS.typingChallengeEnabled, false);
  assert.equal(INITIAL_USER_PROGRESS.currentDay, 1);

  // Day 1 queue starts with 3 calm new cards, 0 due reviews
  const day1Queue = buildDailyFlashcardQueue({
    flashcardStates: INITIAL_USER_PROGRESS.flashcardStates,
    currentDay: 1,
    newCardsIntroducedDay: 1,
    newCardsIntroducedCount: 0,
  });
  assert.equal(day1Queue.newCount, DAILY_NEW_CARDS_LIMIT);
  assert.equal(day1Queue.dueCount, 0);
  assert.equal(day1Queue.items.length, 3);
  assert.equal(day1Queue.items[0].tier, 1);

  // Lapse ('again') keeps card due today and increments lapses
  const afterAgain = computeNextFlashcardState(undefined, 'jibril-c1', 'again', 1);
  assert.equal(afterAgain.dueDay, 1);
  assert.equal(afterAgain.lapses, 1);
  assert.equal(afterAgain.intervalDays, 0);

  // Rating 'good' promotes Day 1 (+1 day -> due Day 2, Tier 2) -> Day 2 (+3 days -> due Day 5, Tier 3) -> Day 5 (+7+ days)
  const g1 = computeNextFlashcardState(undefined, 'jibril-c1', 'good', 1);
  assert.equal(g1.intervalDays, 1);
  assert.equal(g1.dueDay, 2);
  assert.equal(g1.tier, 2);

  const g2 = computeNextFlashcardState(g1, 'jibril-c1', 'good', 2);
  assert.equal(g2.intervalDays, 3);
  assert.equal(g2.dueDay, 5);
  assert.equal(g2.tier, 3);

  const g3 = computeNextFlashcardState(g2, 'jibril-c1', 'good', 5);
  assert.ok(g3.intervalDays >= 7);
  assert.equal(g3.tier, 3);

  // Complete Day 1's 3 cards via recordFlashcardRating
  let p = { ...INITIAL_USER_PROGRESS };
  p = recordFlashcardRating(p, 'jibril-c1', 'good', '2026-12-09');
  p = recordFlashcardRating(p, 'jibril-c2', 'hard', '2026-12-09');
  p = recordFlashcardRating(p, 'jibril-c3', 'easy', '2026-12-09');
  assert.equal(p.newCardsIntroducedCount, 3);

  // Remaining Day 1 queue should now be empty (all 3 done!)
  const afterDay1Done = buildDailyFlashcardQueue({
    flashcardStates: p.flashcardStates,
    currentDay: p.currentDay,
    newCardsIntroducedDay: p.newCardsIntroducedDay,
    newCardsIntroducedCount: p.newCardsIntroducedCount,
  });
  assert.equal(afterDay1Done.items.length, 0);

  // Simulate +1 day: c1 (good, +1d -> due Day 2, Tier 2) and c2 (hard, +1d -> due Day 2, Tier 1) become due, plus 3 new cards!
  p = advanceSimulatedDay(p, 1);
  assert.equal(p.currentDay, 2);
  const day2Queue = buildDailyFlashcardQueue({
    flashcardStates: p.flashcardStates,
    currentDay: p.currentDay,
    newCardsIntroducedDay: p.newCardsIntroducedDay,
    newCardsIntroducedCount: p.newCardsIntroducedCount,
  });
  assert.equal(day2Queue.dueCount, 2);
  assert.equal(day2Queue.newCount, 3);
  const dueC1 = day2Queue.items.find((it) => it.card.id === 'jibril-c1');
  assert.ok(dueC1 && dueC1.isDueReview && dueC1.tier === 2);

  // Winding path starts with Hadith Jibril active and scales ring/glow honestly
  const nodesMid = buildWindingHadithNodes(p);
  assert.equal(nodesMid[0].hadith.order, 2);
  assert.equal(nodesMid[0].status, 'active');
  assert.ok(nodesMid[0].masteryPct > 0 && nodesMid[0].masteryPct < 90);
  assert.equal(nodesMid[1].status, 'locked');

  // Tier 3 across all 9 cards unlocks the Chain Boss (>=70% per passage), while overall Mastery stays < 90 until Chain Boss passes
  let beforeChainBoss = { ...INITIAL_USER_PROGRESS };
  for (const card of HADITH_JIBRIL_FLASHCARDS) {
    beforeChainBoss = recordFlashcardRating(beforeChainBoss, card.id, 'easy', '2026-12-09');
    beforeChainBoss = recordFlashcardRating(beforeChainBoss, card.id, 'easy', '2026-12-12');
  }
  const eligibilityReady = computeChainBossEligibility(beforeChainBoss);
  assert.equal(eligibilityReady.unlocked, true);
  assert.equal(eligibilityReady.readyCount, 7);
  const nodesBeforeBoss = buildWindingHadithNodes(beforeChainBoss);
  assert.ok(nodesBeforeBoss[0].masteryPct < 90);
  assert.equal(nodesBeforeBoss[1].status, 'locked');

  // Passing the Chain Boss pushes overall Mastery >= 90% and unlocks Node 2
  const afterChainBoss = recordChainBossCompletion(beforeChainBoss, 96, '2026-12-12');
  const nodesFull = buildWindingHadithNodes(afterChainBoss);
  assert.ok(nodesFull[0].masteryPct >= 90);
  assert.equal(nodesFull[0].colorTier, 'gold');
  assert.equal(nodesFull[0].status, 'mastered');
  assert.equal(nodesFull[1].status, 'next_unlocked');
});

test('hoverClassifier recognizes new title and daily session CTA buttons as hoverStart', () => {
  assert.equal(classifyButtonHoverKind('ابدأ الرحلة'), 'hoverStart');
  assert.equal(classifyButtonHoverKind('واصل الحفظ'), 'hoverStart');
  assert.equal(classifyButtonHoverKind('ابدأ جلسة اليوم'), 'hoverStart');
});

test('all 9 flashcards include authentic Easy-to-Hard warm-up exercises and flowing Arabic mnemonic cues', () => {
  const BANNED_FAKE_WORDS = ['طويل القامة', 'طَوِيلُ الْقَامَةِ', 'إِنْ قَدَرْتَ', 'وَقَضَائِهِ'];
  const serialized = JSON.stringify(HADITH_JIBRIL_FLASHCARDS);
  for (const banned of BANNED_FAKE_WORDS) {
    assert.equal(serialized.includes(banned), false, `Found banned fake phrase: ${banned}`);
  }

  for (const card of HADITH_JIBRIL_FLASHCARDS) {
    // Ex 1: Short 2-5 word comprehension choices
    assert.ok(card.comprehension.instruction.split(/\s+/).length <= 9);
    assert.equal(card.comprehension.options.length, 4);
    assert.ok(card.comprehension.options.includes(card.comprehension.correctAnswer));
    for (const opt of card.comprehension.options) {
      const wc = opt.trim().split(/\s+/).length;
      assert.ok(wc >= 2 && wc <= 5, `${card.id} ex1 option "${opt}" has ${wc} words (expected 2-5)`);
    }

    // Ex 2: Exact authentic sentence fill-in-the-blank
    assert.equal(card.fillBlank.options.length, 4);
    assert.ok(card.fillBlank.options.includes(card.fillBlank.correctAnswer));
    const reconstructedSentence = normalizeArabicSpacing(
      `${card.fillBlank.beforeBlank} ${card.fillBlank.correctAnswer} ${card.fillBlank.afterBlank}`
    );
    assert.ok(
      normalizeArabicSpacing(card.text).includes(reconstructedSentence),
      `${card.id} fillBlank must match canonical card wording`
    );

    // Ex 3: Guided 3-4 chunk word order
    assert.ok(
      card.wordOrder.correctTokens.length >= 3 && card.wordOrder.correctTokens.length <= 4,
      `${card.id} wordOrder must have 3-4 chunks`
    );
    const joinedOrder = normalizeArabicSpacing(card.wordOrder.correctTokens.join(' '));
    assert.ok(
      normalizeArabicSpacing(card.text).includes(joinedOrder),
      `${card.id} wordOrder chunks must reconstruct canonical phrase`
    );
    // Ex 4: Tarteel-style Spot-Bridge ("What Comes Next?") with authentic wording
    assert.equal(card.spotBridge.options.length, 4);
    assert.ok(card.spotBridge.options.includes(card.spotBridge.correctAnswer));
    assert.ok(
      normalizeArabicSpacing(card.text).includes(
        normalizeArabicSpacing(card.spotBridge.correctAnswer)
      ),
      `${card.id} spotBridge correctAnswer must come verbatim from the card`
    );
    const cleanAnchor = card.spotBridge.anchorClause.replace(/\.\.\./g, '').trim();
    const bridgeJoined = normalizeArabicSpacing(`${cleanAnchor} ${card.spotBridge.correctAnswer}`);
    assert.ok(
      normalizeArabicSpacing(card.text).includes(bridgeJoined),
      `${card.id} spotBridge anchor + continuation must form exact contiguous Hadith text`
    );
  }

  // Flowing RTL mnemonic cues preserve definite-article "ال" + root letter + punctuation
  assert.equal(getFlowingMnemonicStub('عَنْ', true), 'عَـ...');
  assert.equal(getFlowingMnemonicStub('عُمَرَ', true), 'عُـ...');
  assert.equal(getFlowingMnemonicStub('بْنِ', true), 'بْـ...');
  assert.equal(getFlowingMnemonicStub('الْخَطَّابِ', true), 'الْخَـ...');
  assert.equal(getFlowingMnemonicStub('قَالَ:', true), 'قَـ...:');

  const firstCue = getCardFirstLetterCueLine(HADITH_JIBRIL_FLASHCARDS[0], true);
  assert.equal(firstCue[0], 'عَـ...');
  assert.equal(firstCue[1], 'عُـ...');
  assert.equal(firstCue[2], 'بْـ...');
  assert.equal(firstCue[3], 'الْخَـ...');

  // Session progression flow: New Card starts at 'listen', re-queued Tier 1 starts at 'ex5_mnemonic', Day 2+ skips straight to Tier 2/3
  const c1 = HADITH_JIBRIL_FLASHCARDS[0];
  assert.equal(
    getInitialFlashcardCardStep({
      card: c1,
      tier: 1,
      isNew: true,
      isDueReview: false,
      progressSnapshot: null,
    }),
    'listen'
  );
  assert.equal(
    getInitialFlashcardCardStep({
      card: c1,
      tier: 1,
      isNew: false,
      isDueReview: false,
      progressSnapshot: null,
    }),
    'ex5_mnemonic'
  );
  assert.equal(
    getInitialFlashcardCardStep({
      card: c1,
      tier: 2,
      isNew: false,
      isDueReview: true,
      progressSnapshot: null,
    }),
    'tier2_anchor'
  );
  assert.equal(
    getInitialFlashcardCardStep({
      card: c1,
      tier: 3,
      isNew: false,
      isDueReview: true,
      progressSnapshot: null,
    }),
    'tier3_blind'
  );
});

test('silent confidence tracking rewards fast clean recall and honestly caps hesitant recall without trapping', () => {
  // Fast confident recall (< 5000ms, 0 hints, 0 mistakes) promotes tier and adds stability bonus
  assert.equal(
    classifySilentConfidence({ responseTimeMs: 3200, hintsUsed: 0, mistakesCount: 0 }),
    'confident'
  );
  const confidentState = computeNextFlashcardState(undefined, 'jibril-c1', 'good', 1, {
    responseTimeMs: 3200,
    hintsUsed: 0,
    mistakesCount: 0,
  });
  assert.equal(confidentState.lastConfidence, 'confident');
  assert.equal(confidentState.tier, 2);
  assert.ok(confidentState.stabilityDays > 1.9);

  // Hesitant recall (> 14000ms or hints used) lets user advance smoothly, but caps rating to 'hard' (no tier jump, earlier dueDay)
  assert.equal(
    classifySilentConfidence({ responseTimeMs: 16500, hintsUsed: 0, mistakesCount: 0 }),
    'hesitant'
  );
  assert.equal(
    classifySilentConfidence({ responseTimeMs: 4000, hintsUsed: 1, mistakesCount: 0 }),
    'hesitant'
  );
  const downgraded = resolveEffectiveFSRSOutcome('easy', {
    responseTimeMs: 18000,
    hintsUsed: 1,
    mistakesCount: 0,
  });
  assert.equal(downgraded.effectiveRating, 'hard');
  assert.equal(downgraded.wasDowngraded, true);

  const hesitantState = computeNextFlashcardState(undefined, 'jibril-c1', 'easy', 1, {
    responseTimeMs: 18000,
    hintsUsed: 1,
    mistakesCount: 0,
  });
  assert.equal(hesitantState.lastConfidence, 'hesitant');
  assert.equal(hesitantState.lastRating, 'hard');
  assert.equal(hesitantState.tier, 1);
  assert.equal(hesitantState.intervalDays, 1);
  assert.equal(hesitantState.dueDay, 2);
});

test('oral pause-and-complete cutoff slices ~38% of opening words and 7-link Chain Boss reconstructs canonical Hadith Jibril', () => {
  assert.equal(CHAIN_BOSS_LINKS.length, 7);
  assert.equal(verifyChainBossCanonicalIntegrity(), true);

  // Word cutoff keeps opening ~35-40% cue words while hiding majority to recall
  assert.equal(computeOralSliceCutoffWordCount(20, 0.38), 8);
  assert.equal(computeOralSliceCutoffWordCount(10, 0.38), 4);

  // Tier 2 across all 9 cards brings every passage >= 70% to unlock Chain Boss
  let tier2All = { ...INITIAL_USER_PROGRESS };
  for (const card of HADITH_JIBRIL_FLASHCARDS) {
    tier2All = recordFlashcardRating(tier2All, card.id, 'good', '2026-12-09');
  }
  const elig = computeChainBossEligibility(tier2All);
  assert.equal(elig.unlocked, true);
  assert.equal(elig.readyCount, 7);
  const metrics = computeHadithMasteryMetrics(tier2All, HADITH_STAGES);
  assert.equal(metrics.isChainBossUnlocked, true);
  assert.equal(metrics.isChainBossPassed, false);
  assert.ok(metrics.masteryPct < 90);
});



