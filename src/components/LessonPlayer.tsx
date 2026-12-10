import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Crown,
  Flame,
  Heart,
  Lightbulb,
  Loader2,
  Lock,
  Map,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sunrise,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import {
  Exercise,
  HadithStage,
  MatchPairsExercise,
  WordOrderExercise,
} from '../data/hadithJibril';
import {
  advanceLessonSession,
  calculateLessonAccuracy,
  createLessonSession,
  deterministicShuffle,
  evaluateAnswer,
  evaluateWordOrderPartialCredit,
  formatHadithText,
  getAdaptiveExerciseView,
  getCognitivePhaseLabel,
  LessonSessionState,
} from '../logic/lessonEngine';
import { VoiceId, VoiceSource } from '../logic/speechPrompt';
import {
  buildWeightedWordTimings,
  findActiveWordIndex,
  resolveWordIlluminationState,
  splitArabicWords,
  WordTiming,
} from '../logic/wordTimestamps';
import {
  computeProgressGaugeMetrics,
} from '../logic/progressGauge';
import { playSoundEffect } from '../utils/sound';
import {
  playArabicVoice,
  stopVoicePlayback,
  VoicePlaybackState,
} from '../utils/voicePlayer';
import { LearningCloudBackdrop } from './LearningCloudBackdrop';
import { MnemonicRecallExercise } from './MnemonicRecallExercise';
import { HadithMasteryMetrics, toArabicDigits } from '../logic/manuscriptMap';
import {
  getPassagePracticeText,
  MNEMONIC_TIERS,
  MnemonicTier,
  MnemonicTierEvaluation,
} from '../logic/mnemonicEngine';

interface LessonPlayerProps {
  stage: HadithStage;
  nextStage: HadithStage | null;
  mnemonicTier?: MnemonicTier;
  skipPreview?: boolean;
  scheduledExercises?: Exercise[];
  hadithMastery?: HadithMasteryMetrics;
  soundEnabled: boolean;
  autoReadVoice: boolean;
  fajrAmbienceEnabled: boolean;
  tashkeelEnabled: boolean;
  voiceName: VoiceId;
  voiceSource: VoiceSource;
  onToggleAutoRead: () => void;
  onToggleFajrAmbience: () => void;
  onToggleTashkeel: () => void;
  onSwitchToFreeVoice: () => void;
  onVoiceActivityChange?: (active: boolean) => void;
  onNextStage: () => void;
  onLaunchTier?: (tier: MnemonicTier) => void;
  onStartReinforcement?: () => void;
  onOpenStages: () => void;
  onOpenSettings: () => void;
  onOpenReader: () => void;
  onComplete: (session: LessonSessionState) => void;
  onCompleteTier?: (evaluation: MnemonicTierEvaluation) => void;
  onExit: () => void;
}

interface TokenChip {
  uid: string;
  text: string;
}

const KEY_TO_CHOICE_INDEX: Record<string, number> = {
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  '١': 0,
  '٢': 1,
  '٣': 2,
  '٤': 3,
};

export const LessonPlayer: React.FC<LessonPlayerProps> = ({
  stage,
  nextStage,
  mnemonicTier,
  skipPreview = false,
  scheduledExercises = [],
  hadithMastery,
  soundEnabled,
  autoReadVoice,
  fajrAmbienceEnabled,
  tashkeelEnabled,
  voiceName,
  voiceSource,
  onToggleAutoRead,
  onToggleFajrAmbience,
  onToggleTashkeel,
  onSwitchToFreeVoice,
  onVoiceActivityChange,
  onNextStage,
  onLaunchTier,
  onStartReinforcement,
  onOpenStages,
  onOpenSettings,
  onOpenReader,
  onComplete,
  onCompleteTier,
  onExit,
}) => {
  const [session, setSession] = useState<LessonSessionState>(() =>
    createLessonSession(
      stage,
      skipPreview || (mnemonicTier !== undefined && mnemonicTier > 1),
      scheduledExercises
    )
  );
  const [mnemonicStagePhase, setMnemonicStagePhase] = useState<
    'meaning' | 'mnemonic' | 'tier_summary'
  >(() => (mnemonicTier === 1 ? 'meaning' : 'mnemonic'));
  const [tierEvaluation, setTierEvaluation] = useState<MnemonicTierEvaluation | null>(null);
  const [gearMenuOpen, setGearMenuOpen] = useState(false);

  // Per-question interaction state
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [orderedSlots, setOrderedSlots] = useState<(TokenChip | null)[]>([]);
  const [lockedSlotMask, setLockedSlotMask] = useState<boolean[]>([]);
  const [misplacedSlotMask, setMisplacedSlotMask] = useState<boolean[]>([]);
  const [partialNudgeActive, setPartialNudgeActive] = useState(false);
  const [partialNudgeUsed, setPartialNudgeUsed] = useState(false);
  const [matchedPairIds, setMatchedPairIds] = useState<string[]>([]);
  const [selectedRightId, setSelectedRightId] = useState<string | null>(null);
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [mismatchPair, setMismatchPair] = useState<{ rightId: string; leftId: string } | null>(
    null
  );

  const [feedback, setFeedback] = useState<{
    status: 'correct' | 'wrong';
    explanation: string;
  } | null>(null);

  const [voiceState, setVoiceState] = useState<VoicePlaybackState>({
    status: 'idle',
    activeKey: null,
    errorMessage: null,
  });
  const [autoReadRatePaused, setAutoReadRatePaused] = useState(false);
  const [playbackTimeSec, setPlaybackTimeSec] = useState(0);
  const [playbackDurationSec, setPlaybackDurationSec] = useState(0);
  const [exactWordTimings, setExactWordTimings] = useState<WordTiming[] | null>(null);
  const [previewCompleted, setPreviewCompleted] = useState(false);
  const [maxReachedPreviewWordIdx, setMaxReachedPreviewWordIdx] = useState(-1);

  useEffect(() => {
    setAutoReadRatePaused(false);
    setExactWordTimings(null);
    setPlaybackTimeSec(0);
    setPlaybackDurationSec(0);
    setPreviewCompleted(false);
    setMaxReachedPreviewWordIdx(-1);
    setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
    setMnemonicStagePhase(mnemonicTier === 1 ? 'meaning' : 'mnemonic');
    setTierEvaluation(null);
  }, [voiceSource, stage.id, mnemonicTier]);

  useEffect(() => {
    if (voiceState.isRateLimit && voiceSource === 'gemini') {
      setAutoReadRatePaused(true);
    }
  }, [voiceState.isRateLimit, voiceSource]);

  useEffect(() => {
    if (voiceState.status !== 'playing' && voiceState.status !== 'loading') {
      setPlaybackTimeSec(0);
    }
  }, [voiceState.status]);

  useEffect(() => {
    onVoiceActivityChange?.(
      voiceState.status === 'loading' || voiceState.status === 'playing'
    );
  }, [voiceState.status, onVoiceActivityChange]);

  const [celebratingMilestoneIdx, setCelebratingMilestoneIdx] = useState<number | null>(
    null
  );
  const prevCompletedCountRef = useRef(session.completedUniqueIds.length);

  useEffect(() => {
    const prevCount = prevCompletedCountRef.current;
    const nextCount = session.completedUniqueIds.length;
    prevCompletedCountRef.current = nextCount;
    if (nextCount > prevCount && session.totalInitialCount > 0) {
      const ratio = nextCount / session.totalInitialCount;
      const reachedIdx = Math.min(4, Math.max(1, Math.round(ratio * 4)));
      setCelebratingMilestoneIdx(reachedIdx);
      const timerId = window.setTimeout(() => {
        setCelebratingMilestoneIdx(null);
      }, 720);
      return () => window.clearTimeout(timerId);
    }
    return undefined;
  }, [session.completedUniqueIds.length, session.totalInitialCount]);

  const currentExercise: Exercise | undefined = session.queue[session.currentIndex];
  const currentMissCount = currentExercise
    ? (session.missCountByExerciseId[currentExercise.id] ?? 0)
    : 0;
  const adaptiveView = useMemo(
    () => (currentExercise ? getAdaptiveExerciseView(currentExercise, currentMissCount) : null),
    [currentExercise, currentMissCount]
  );

  const progressRatio =
    session.totalInitialCount === 0
      ? 1
      : session.completedUniqueIds.length / session.totalInitialCount;

  const gaugeMetrics = useMemo(
    () =>
      computeProgressGaugeMetrics({
        completedCount: session.completedUniqueIds.length,
        totalCount: session.totalInitialCount,
        isPreview: session.phase === 'preview',
        celebratingMilestoneIdx,
      }),
    [
      session.completedUniqueIds.length,
      session.totalInitialCount,
      session.phase,
      celebratingMilestoneIdx,
    ]
  );

  const speakHadithPreview = useCallback(() => {
    if (session.phase !== 'preview') return;
    setPreviewCompleted(false);
    setMaxReachedPreviewWordIdx(-1);
    setPlaybackTimeSec(0);
    playArabicVoice({
      text: stage.text,
      voiceName,
      voiceSource,
      styleMode: 'hadith',
      keyId: `preview-${stage.id}`,
      requestTimestamps: true,
      onStateChange: setVoiceState,
      onTimeUpdate: (timeSec, durSec) => {
        setPlaybackTimeSec(timeSec);
        if (durSec > 0) {
          setPlaybackDurationSec(durSec);
        }
      },
      onTimestampsReady: (timings) => {
        setExactWordTimings(timings);
      },
      onEnded: () => {
        setPreviewCompleted(true);
      },
    });
  }, [session.phase, stage.id, stage.text, voiceName, voiceSource]);

  // Reset per-question states and trigger Hadith audio read ONLY on Hadith reading preview
  useEffect(() => {
    const slotCount =
      currentExercise?.type === 'word_order' ? currentExercise.correctTokens.length : 0;
    setSelectedOption(null);
    setOrderedSlots(Array(slotCount).fill(null));
    setLockedSlotMask(Array(slotCount).fill(false));
    setMisplacedSlotMask(Array(slotCount).fill(false));
    setPartialNudgeActive(false);
    setPartialNudgeUsed(false);
    setMatchedPairIds([]);
    setSelectedRightId(null);
    setSelectedLeftId(null);
    setMismatchPair(null);
    setFeedback(null);

    if (
      session.phase === 'preview' &&
      soundEnabled &&
      autoReadVoice &&
      !(voiceSource === 'gemini' && autoReadRatePaused)
    ) {
      speakHadithPreview();
    } else {
      stopVoicePlayback();
      setPlaybackTimeSec(0);
      setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
    }

    return () => {
      stopVoicePlayback();
    };
  }, [
    session.currentIndex,
    session.phase,
    stage.id,
    soundEnabled,
    autoReadVoice,
    voiceSource,
    autoReadRatePaused,
    speakHadithPreview,
    currentExercise,
  ]);

  // Shuffled options / tokens / pairs for current exercise (respecting adaptive step-down!)
  const shuffledChoices = useMemo(() => {
    if (!currentExercise || !adaptiveView) return [];
    if (adaptiveView.isSteppedDown) {
      return deterministicShuffle(
        adaptiveView.twoOptions,
        `${currentExercise.id}-${session.currentIndex}-stepdown`
      );
    }
    if (
      currentExercise.type === 'comprehension' ||
      currentExercise.type === 'fill_blank' ||
      currentExercise.type === 'complete_reply'
    ) {
      return deterministicShuffle(
        currentExercise.options,
        `${currentExercise.id}-${session.currentIndex}`
      );
    }
    return [];
  }, [currentExercise, adaptiveView, session.currentIndex]);

  const wordBankTokens = useMemo<TokenChip[]>(() => {
    if (!currentExercise || currentExercise.type !== 'word_order') return [];
    const ex: WordOrderExercise = currentExercise;
    const all = ex.correctTokens.map((text, idx) => ({
      uid: `${ex.id}-tok-${idx}`,
      text,
    }));
    return deterministicShuffle(all, `${ex.id}-${session.currentIndex}`);
  }, [currentExercise, session.currentIndex]);

  const matchColumns = useMemo(() => {
    if (!currentExercise || currentExercise.type !== 'match_pairs') {
      return { rightItems: [], leftItems: [] };
    }
    const ex: MatchPairsExercise = currentExercise;
    return {
      rightItems: deterministicShuffle(
        ex.pairs.map((p) => ({ id: p.id, text: p.rightText })),
        `${ex.id}-r-${session.currentIndex}`
      ),
      leftItems: deterministicShuffle(
        ex.pairs.map((p) => ({ id: p.id, text: p.leftText })),
        `${ex.id}-l-${session.currentIndex}`
      ),
    };
  }, [currentExercise, session.currentIndex]);

  const placedIdsSet = useMemo(
    () => new Set(orderedSlots.filter((t): t is TokenChip => t !== null).map((t) => t.uid)),
    [orderedSlots]
  );

  // Check if match_pairs just finished (standard mode)
  useEffect(() => {
    if (
      currentExercise?.type === 'match_pairs' &&
      !adaptiveView?.isSteppedDown &&
      !feedback &&
      matchedPairIds.length === currentExercise.pairs.length
    ) {
      stopVoicePlayback();
      playSoundEffect('correct', soundEnabled);
      setFeedback({
        status: 'correct',
        explanation: currentExercise.explanation,
      });
    }
  }, [currentExercise, adaptiveView, matchedPairIds, feedback, soundEnabled]);

  const handleToggleVoiceButton = () => {
    if (voiceState.status === 'playing' || voiceState.status === 'loading') {
      stopVoicePlayback();
      setPlaybackTimeSec(0);
      setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
      return;
    }
    setAutoReadRatePaused(false);
    speakHadithPreview();
  };

  const handlePairSelection = (side: 'right' | 'left', id: string) => {
    if (!currentExercise || currentExercise.type !== 'match_pairs' || feedback) return;
    if (matchedPairIds.includes(id)) return;

    playSoundEffect('tap', soundEnabled);
    setMismatchPair(null);

    const nextRight = side === 'right' ? id : selectedRightId;
    const nextLeft = side === 'left' ? id : selectedLeftId;

    if (side === 'right') setSelectedRightId(id === selectedRightId ? null : id);
    if (side === 'left') setSelectedLeftId(id === selectedLeftId ? null : id);

    if (nextRight && nextLeft) {
      if (nextRight === nextLeft) {
        playSoundEffect('match', soundEnabled);
        setMatchedPairIds((prev) => [...prev, nextRight]);
        setSelectedRightId(null);
        setSelectedLeftId(null);
      } else {
        playSoundEffect('wrong', soundEnabled);
        setMismatchPair({ rightId: nextRight, leftId: nextLeft });
        setSelectedRightId(null);
        setSelectedLeftId(null);
        setTimeout(() => {
          setMismatchPair(null);
        }, 650);
      }
    }
  };

  const handlePlaceBankToken = (tok: TokenChip) => {
    if (feedback || placedIdsSet.has(tok.uid)) return;
    const targetIdx = orderedSlots.findIndex((s) => s === null);
    if (targetIdx === -1) return;
    playSoundEffect('tap', soundEnabled);
    setOrderedSlots((prev) => prev.map((item, idx) => (idx === targetIdx ? tok : item)));
    setMisplacedSlotMask((prev) => prev.map((flag, idx) => (idx === targetIdx ? false : flag)));
  };

  const handleRemoveSlotToken = (slotIdx: number) => {
    if (feedback || lockedSlotMask[slotIdx] || !orderedSlots[slotIdx]) return;
    playSoundEffect('tap', soundEnabled);
    setOrderedSlots((prev) => prev.map((item, idx) => (idx === slotIdx ? null : item)));
    setMisplacedSlotMask((prev) => prev.map((flag, idx) => (idx === slotIdx ? false : flag)));
  };

  const handleClearMisplacedSlots = () => {
    if (feedback) return;
    playSoundEffect('tap', soundEnabled);
    setOrderedSlots((prev) =>
      prev.map((item, idx) => (lockedSlotMask[idx] ? item : null))
    );
    setMisplacedSlotMask((prev) => prev.map(() => false));
  };

  const canCheck = useMemo(() => {
    if (!currentExercise || feedback) return false;
    if (adaptiveView?.isSteppedDown) {
      return selectedOption !== null;
    }
    switch (currentExercise.type) {
      case 'comprehension':
      case 'fill_blank':
      case 'complete_reply':
        return selectedOption !== null;
      case 'word_order':
        return orderedSlots.some((t) => t !== null);
      case 'match_pairs':
        return matchedPairIds.length === currentExercise.pairs.length;
    }
  }, [
    currentExercise,
    adaptiveView,
    feedback,
    selectedOption,
    orderedSlots,
    matchedPairIds,
  ]);

  const handleCheck = useCallback(() => {
    if (!currentExercise || feedback || !canCheck) return;

    stopVoicePlayback();

    if (adaptiveView?.isSteppedDown) {
      const isCorrect = evaluateAnswer(
        currentExercise,
        selectedOption ?? '',
        currentMissCount
      );
      playSoundEffect(isCorrect ? 'correct' : 'wrong', soundEnabled);
      setFeedback({
        status: isCorrect ? 'correct' : 'wrong',
        explanation: currentExercise.explanation,
      });
      return;
    }

    if (currentExercise.type === 'word_order') {
      const slotTexts = orderedSlots.map((t) => (t ? t.text : null));
      const partial = evaluateWordOrderPartialCredit(
        currentExercise.correctTokens,
        slotTexts
      );
      if (partial.isExact) {
        playSoundEffect('correct', soundEnabled);
        setFeedback({
          status: 'correct',
          explanation: currentExercise.explanation,
        });
        return;
      }

      if (!partialNudgeUsed && partial.lockedIndices.length > 0) {
        const nextLocked = currentExercise.correctTokens.map((_, i) =>
          partial.lockedIndices.includes(i)
        );
        const nextMisplaced = currentExercise.correctTokens.map((_, i) =>
          partial.misplacedIndices.includes(i)
        );
        setLockedSlotMask(nextLocked);
        setMisplacedSlotMask(nextMisplaced);
        setPartialNudgeActive(true);
        setPartialNudgeUsed(true);
        playSoundEffect('tap', soundEnabled);
        return;
      }

      playSoundEffect('wrong', soundEnabled);
      setFeedback({
        status: 'wrong',
        explanation: currentExercise.explanation,
      });
      return;
    }

    let isCorrect = false;
    if (
      currentExercise.type === 'comprehension' ||
      currentExercise.type === 'fill_blank' ||
      currentExercise.type === 'complete_reply'
    ) {
      isCorrect = evaluateAnswer(currentExercise, selectedOption ?? '');
    } else if (currentExercise.type === 'match_pairs') {
      const mapping: Record<string, string> = {};
      for (const id of matchedPairIds) mapping[id] = id;
      isCorrect = evaluateAnswer(currentExercise, mapping);
    }

    playSoundEffect(isCorrect ? 'correct' : 'wrong', soundEnabled);
    setFeedback({
      status: isCorrect ? 'correct' : 'wrong',
      explanation: currentExercise.explanation,
    });
  }, [
    currentExercise,
    adaptiveView,
    currentMissCount,
    feedback,
    canCheck,
    selectedOption,
    orderedSlots,
    partialNudgeUsed,
    matchedPairIds,
    soundEnabled,
  ]);

  const handleContinue = useCallback(() => {
    if (!feedback) return;
    stopVoicePlayback();
    // In Tier 1 Ladder mode: passing the meaning check transitions cleanly into Part B (Type-to-Illuminate)
    if (
      mnemonicTier === 1 &&
      mnemonicStagePhase === 'meaning' &&
      feedback.status === 'correct'
    ) {
      setFeedback(null);
      setSelectedOption(null);
      setMnemonicStagePhase('mnemonic');
      return;
    }

    const nextSession = advanceLessonSession(session, feedback.status === 'correct');
    const nextEx = nextSession.queue[nextSession.currentIndex];
    const nextSlots = nextEx?.type === 'word_order' ? nextEx.correctTokens.length : 0;
    setSelectedOption(null);
    setOrderedSlots(Array(nextSlots).fill(null));
    setLockedSlotMask(Array(nextSlots).fill(false));
    setMisplacedSlotMask(Array(nextSlots).fill(false));
    setPartialNudgeActive(false);
    setPartialNudgeUsed(false);
    setMatchedPairIds([]);
    setSelectedRightId(null);
    setSelectedLeftId(null);
    setMismatchPair(null);
    setFeedback(null);
    if (nextSession.phase === 'summary') {
      playSoundEffect('complete', soundEnabled);
      onComplete(nextSession);
    }
    setSession(nextSession);
  }, [feedback, mnemonicTier, mnemonicStagePhase, session, soundEnabled, onComplete]);

  const handleRestartStage = () => {
    stopVoicePlayback();
    setTierEvaluation(null);
    setMnemonicStagePhase(mnemonicTier === 1 ? 'meaning' : 'mnemonic');
    setSession(
      createLessonSession(
        stage,
        true,
        scheduledExercises
      )
    );
  };

  // Global keyboard shortcuts inside learning mode: 1-4 selects choice, Enter starts/checks/continues
  useEffect(() => {
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (gearMenuOpen || session.phase === 'summary') return;
      if (
        mnemonicTier !== undefined &&
        session.phase === 'playing' &&
        (mnemonicStagePhase === 'mnemonic' || mnemonicStagePhase === 'tier_summary')
      ) {
        return;
      }

      if (e.key === 'Escape') return;

      const choiceIdx = KEY_TO_CHOICE_INDEX[e.key];
      if (
        choiceIdx !== undefined &&
        session.phase === 'playing' &&
        !feedback &&
        (adaptiveView?.isSteppedDown ||
          currentExercise?.type === 'comprehension' ||
          currentExercise?.type === 'fill_blank' ||
          currentExercise?.type === 'complete_reply')
      ) {
        const chosen = shuffledChoices[choiceIdx];
        if (chosen) {
          e.preventDefault();
          playSoundEffect('tap', soundEnabled);
          setSelectedOption(chosen);
        }
        return;
      }

      if (e.key === 'Enter') {
        const targetEl = e.target as HTMLElement | null;
        if (
          targetEl?.closest('header') ||
          targetEl?.closest('[data-no-enter-hijack="true"]')
        ) {
          return;
        }
        if (session.phase === 'preview') {
          e.preventDefault();
          setSession((prev) => ({ ...prev, phase: 'playing' }));
        } else if (feedback) {
          e.preventDefault();
          handleContinue();
        } else if (canCheck) {
          e.preventDefault();
          handleCheck();
        }
      }
    };

    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [
    gearMenuOpen,
    session.phase,
    feedback,
    adaptiveView,
    currentExercise,
    shuffledChoices,
    soundEnabled,
    canCheck,
    handleCheck,
    handleContinue,
  ]);

  const formatText = (txt: string) => formatHadithText(txt, tashkeelEnabled);
  const previewWords = useMemo(
    () => splitArabicWords(formatHadithText(stage.text, tashkeelEnabled)),
    [stage.text, tashkeelEnabled]
  );
  const effectivePreviewTimings = useMemo(() => {
    if (exactWordTimings && exactWordTimings.length === previewWords.length) {
      return exactWordTimings;
    }
    if (playbackDurationSec > 0) {
      return buildWeightedWordTimings(previewWords, playbackDurationSec);
    }
    return [];
  }, [exactWordTimings, previewWords, playbackDurationSec]);

  const activePreviewWordIdx =
    session.phase === 'preview' && voiceState.status === 'playing'
      ? findActiveWordIndex(effectivePreviewTimings, playbackTimeSec)
      : -1;

  useEffect(() => {
    if (
      session.phase === 'preview' &&
      voiceState.status === 'playing' &&
      activePreviewWordIdx >= 0
    ) {
      setMaxReachedPreviewWordIdx((prev) =>
        activePreviewWordIdx > prev ? activePreviewWordIdx : prev
      );
    }
  }, [session.phase, voiceState.status, activePreviewWordIdx]);

  const isVoiceBusy = voiceState.status === 'loading' || voiceState.status === 'playing';

  const renderCardAudioPill = () => (
    <button
      type="button"
      data-testid="card-audio-pill"
      data-no-enter-hijack="true"
      onClick={handleToggleVoiceButton}
      aria-label={
        isVoiceBusy
          ? 'إيقاف الصوت'
          : previewCompleted
          ? 'إعادة الاستماع'
          : 'استمع للمقطع'
      }
      className={`px-3 py-1.5 rounded-full text-xs font-semibold border backdrop-blur-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
        isVoiceBusy
          ? 'bg-[#22253f]/90 border-[#f2b857]/45 text-[#faeccb]'
          : 'bg-[#22253f]/75 border-[#f2b857]/20 text-[#faeccb]/90 hover:border-[#f2b857]/55 hover:bg-[#22253f]'
      }`}
    >
      {voiceState.status === 'loading' ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f2b857]" />
      ) : voiceState.status === 'playing' ? (
        <>
          <Volume2 className="w-3.5 h-3.5 text-[#f2b857] animate-pulse" />
          <Square className="w-2.5 h-2.5 fill-current text-[#f2b857]/85" />
        </>
      ) : previewCompleted ? (
        <RotateCcw className="w-3.5 h-3.5 text-[#f2b857]" />
      ) : (
        <Volume2 className="w-3.5 h-3.5 text-[#f2b857]" />
      )}
      <span>
        {voiceState.status === 'loading'
          ? 'جارٍ التحضير...'
          : voiceState.status === 'playing'
          ? 'إيقاف الصوت'
          : previewCompleted
          ? 'إعادة الاستماع'
          : 'استمع للمقطع'}
      </span>
    </button>
  );

  // Honest Tier Summary View (for 4-Tier Escalating Mnemonic Ladder)
  if (mnemonicTier !== undefined && mnemonicStagePhase === 'tier_summary' && tierEvaluation) {
    const tierInfo =
      MNEMONIC_TIERS.find((t) => t.tier === tierEvaluation.tier) ?? MNEMONIC_TIERS[0];
    const nextTierMeta =
      tierEvaluation.tier < 4
        ? MNEMONIC_TIERS.find((t) => t.tier === tierEvaluation.tier + 1) ?? null
        : null;
    const isCleanBlindPass = tierEvaluation.tier === 4 && tierEvaluation.tier4CleanPassed;
    const practiceTextFormatted = formatText(getPassagePracticeText(stage));

    return (
      <main
        data-testid="tier-complete-summary"
        data-tier={tierEvaluation.tier}
        data-tier4-clean={isCleanBlindPass ? 'true' : 'false'}
        className="relative min-h-[100dvh] bg-[#14172b] text-[#faeccb] flex items-center justify-center p-4 sm:p-6 overflow-x-hidden"
      >
        <LearningCloudBackdrop />
        <div className="relative z-10 max-w-lg w-full bg-[#181b30]/94 backdrop-blur-md border border-[#f2b857]/40 rounded-3xl p-6 sm:p-9 text-center space-y-5 shadow-[inset_0_0_32px_rgba(242,184,87,0.09),0_18px_48px_rgba(7,9,20,0.65)]">
          <div className="relative w-20 h-20 mx-auto rounded-2xl flex items-center justify-center border bg-[#f2b857]/16 border-[#f2b857]/50 text-[#ffe496] shadow-[0_0_24px_rgba(242,184,87,0.28)]">
            {isCleanBlindPass ? <Crown className="w-9 h-9" /> : <Trophy className="w-9 h-9" />}
          </div>

          <div className="space-y-1.5">
            <p className="text-xs sm:text-sm font-semibold text-[#f2b857]">
              المقطع {toArabicDigits(stage.order)} · {tierInfo.shortLabel}: {tierInfo.title}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#faeccb]">
              {isCleanBlindPass
                ? 'إتقان التسميع الحر الكامل!'
                : tierEvaluation.tier === 4
                ? 'أتممت التسميع الحر مع تلميحات'
                : `أتممت ${tierInfo.shortLabel} بنجاح`}
            </h1>
            <p
              data-testid="tier-honesty-note"
              className="text-xs sm:text-sm text-[#b4bad6] leading-relaxed"
            >
              {isCleanBlindPass
                ? 'أُضيء هذا المقطع بالذهب الخالص وتجاوز حد ٩٠٪ للإتقان.'
                : tierEvaluation.tier === 4
                ? 'الصدق المعرفي: كثرة التلميحات أبقت إتقان هذا المقطع دون ٩٠٪ — أعد المستوى ٤ بدون تلميحات.'
                : `سقف هذا المستوى ${toArabicDigits(tierEvaluation.maxCapPct)}٪ — ارتقِ إلى المستوى التالي للاقتراب من ٩٠٪.`}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 py-4 border-y border-[#f2b857]/15">
            <div>
              <div
                data-testid="tier-summary-accuracy"
                className="text-2xl font-bold text-[#faeccb] tabular-nums"
              >
                {toArabicDigits(tierEvaluation.accuracyPct)}٪
              </div>
              <div className="text-xs text-[#989ec2] mt-1">الدقة الحقيقية</div>
            </div>
            <div className="border-x border-[#f2b857]/15">
              <div
                data-testid="tier-summary-mastery"
                className="text-2xl font-bold text-[#ffe496] tabular-nums"
              >
                {toArabicDigits(tierEvaluation.masteryAwardedPct)}٪
              </div>
              <div className="text-xs text-[#989ec2] mt-1">إتقان المقطع</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-amber-300 tabular-nums">
                {tierEvaluation.coldRecallAccuracyPct !== null
                  ? `${toArabicDigits(tierEvaluation.coldRecallAccuracyPct)}٪`
                  : `${toArabicDigits(tierEvaluation.maxCapPct)}٪`}
              </div>
              <div className="text-xs text-[#989ec2] mt-1">
                {tierEvaluation.coldRecallAccuracyPct !== null
                  ? 'رسوخ السابق'
                  : 'سقف المستوى'}
              </div>
            </div>
          </div>

          <div className="bg-[#22253f]/90 border border-[#f2b857]/25 rounded-2xl p-4 text-right max-h-40 overflow-y-auto manuscript-scroll">
            <p className="hadith-justified text-sm sm:text-base leading-[2] text-[#ffe496]">
              {practiceTextFormatted}
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            {nextTierMeta ? (
              <button
                type="button"
                data-testid="advance-next-tier-cta"
                data-hover-sound="start"
                onClick={() => onLaunchTier?.(nextTierMeta.tier)}
                className="tactile-gold w-full font-bold text-base py-3.5 px-6 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>
                  انتقل إلى {nextTierMeta.shortLabel}: {nextTierMeta.title} ←
                </span>
              </button>
            ) : !isCleanBlindPass ? (
              <button
                type="button"
                data-testid="retry-tier4-clean-cta"
                data-hover-sound="start"
                onClick={() => onLaunchTier?.(4)}
                className="tactile-gold w-full font-bold text-base py-3.5 px-6 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>أعد التسميع الحر (المستوى ٤) لتجاوز ٩٠٪</span>
              </button>
            ) : nextStage ? (
              <button
                type="button"
                data-testid="next-stage-cta"
                data-hover-sound="start"
                onClick={onNextStage}
                className="tactile-gold w-full font-bold text-base py-3.5 px-6 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>المقطع التالي: {nextStage.title} ←</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="grand-complete-reader-cta"
                data-hover-sound="start"
                onClick={onOpenReader}
                className="tactile-gold w-full font-bold text-base py-3.5 px-6 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <BookOpen className="w-4 h-4" />
                <span>قراءة الحديث كاملاً متّصلاً</span>
              </button>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                data-testid="view-stages-path-btn"
                onClick={onOpenStages}
                className="flex-1 bg-[#22253f]/80 border border-[#f2b857]/25 hover:border-[#f2b857]/60 text-[#faeccb] text-sm font-semibold py-3 px-4 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Map className="w-4 h-4 text-[#f2b857]" />
                <span>مخطوطة الحفظ الحية</span>
              </button>
              <button
                type="button"
                onClick={handleRestartStage}
                className="bg-[#1b1e35]/80 border border-[#989ec2]/20 hover:border-[#f2b857]/45 text-[#b4bad6] hover:text-[#faeccb] text-sm font-semibold py-3 px-4 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-[#f2b857]" />
                <span>إعادة هذا المستوى</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // Summary Phase — Stage Cleared, 90% Reinforcement Gate, or Grand Unlocked Celebration
  if (session.phase === 'summary') {
    const accuracy = calculateLessonAccuracy(session);
    const totalXp = session.earnedXp + stage.xpReward;
    const isReinforcement = stage.id.startsWith('reinforcement-');
    const isEndOfHadith = !nextStage || Boolean(stage.isMasterReview) || isReinforcement;
    const needsNinetyGate = Boolean(isEndOfHadith && hadithMastery?.isNeedsReinforcement);
    const isGrandCompletion = isEndOfHadith && !needsNinetyGate;
    const celebratorySparks = [
      { top: '-10px', left: '-12px', delay: '0s' },
      { top: '-14px', right: '-10px', delay: '0.35s' },
      { bottom: '-8px', left: '-16px', delay: '0.7s' },
      { bottom: '-12px', right: '-14px', delay: '1.05s' },
      { top: '6px', left: '-24px', delay: '0.55s' },
      { top: '8px', right: '-24px', delay: '0.85s' },
    ];

    return (
      <main
        data-testid={
          isGrandCompletion
            ? 'grand-completion-celebration'
            : needsNinetyGate
            ? 'ninety-gate-summary'
            : 'stage-complete-celebration'
        }
        className="relative min-h-[100dvh] bg-[#14172b] text-[#faeccb] flex items-center justify-center p-4 sm:p-6 overflow-x-hidden"
      >
        <LearningCloudBackdrop />
        <div className="relative z-10 max-w-lg w-full bg-[#181b30]/94 backdrop-blur-md border border-[#f2b857]/40 rounded-3xl p-7 sm:p-10 text-center space-y-6 shadow-[inset_0_0_32px_rgba(242,184,87,0.09),0_18px_48px_rgba(7,9,20,0.65)]">
          {/* Celebratory Golden Emblem with Twinkling Pixel Sparks */}
          <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
            <div
              aria-hidden="true"
              className="lantern-node-pulse absolute inset-0 rounded-full bg-[#f2b857]/18 blur-md"
            />
            {celebratorySparks.map((sp, idx) => (
              <span
                key={idx}
                aria-hidden="true"
                style={{
                  top: sp.top,
                  bottom: sp.bottom,
                  left: sp.left,
                  right: sp.right,
                  animationDelay: sp.delay,
                }}
                className="stage-spark-twinkle absolute w-2 h-2 rounded-xs bg-[#ffe496] shadow-[0_0_8px_rgba(255,228,150,0.95)]"
              />
            ))}
            <div
              className={`relative w-20 h-20 rounded-3xl flex items-center justify-center border ${
                isGrandCompletion
                  ? 'bg-gradient-to-b from-[#ffe496] to-[#d88928] text-[#151018] border-[#fff4c4] shadow-[0_0_28px_rgba(242,184,87,0.55)]'
                  : 'bg-[#f2b857]/18 border-[#f2b857]/45 text-[#ffe496] shadow-[0_0_22px_rgba(242,184,87,0.28)]'
              }`}
            >
              {isGrandCompletion ? (
                <Crown className="w-10 h-10" />
              ) : (
                <Trophy className="w-10 h-10" />
              )}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-[#f2b857]">
              {isGrandCompletion
                ? `مبارك! بلغت ${toArabicDigits(hadithMastery?.masteryPct ?? 100)}٪ إتقاناً وفُتح المسار التالي`
                : needsNinetyGate
                ? `أنهيت التمرين بدقة ${toArabicDigits(accuracy)}٪ — اقتربت من هدف ٩٠٪!`
                : `أحسنت! أتممت المرحلة ${toArabicDigits(stage.order)} بإتقان`}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#faeccb]">
              {isGrandCompletion
                ? 'إتقان حديث جبريل عليه السلام الكامل'
                : needsNinetyGate
                ? `الإتقان الحالي ${toArabicDigits(hadithMastery?.masteryPct ?? 0)}٪ من ٩٠٪`
                : stage.title}
            </h1>
            {(isGrandCompletion || needsNinetyGate) && (
              <p className="text-xs sm:text-sm text-[#b4bad6]">
                {needsNinetyGate
                  ? 'أتمم تدريب التثبيت للمقاطع الأقل رسوخاً للوصول إلى ٩٠٪ وفتح الحديث التالي.'
                  : 'ثبّتّ الأركان والمعاني والألفاظ النبوية الشريفة من البداية إلى الختام.'}
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 py-5 border-y border-[#f2b857]/15">
            <div>
              <div className="text-2xl font-bold text-[#f2b857] tabular-nums" dir="ltr">
                +{toArabicDigits(totalXp)}
              </div>
              <div className="text-xs text-[#989ec2] mt-1">نقاط الخبرة</div>
            </div>
            <div className="border-x border-[#f2b857]/15">
              <div className="text-2xl font-bold text-[#faeccb] tabular-nums" dir="ltr">
                {toArabicDigits(accuracy)}%
              </div>
              <div className="text-xs text-[#989ec2] mt-1">دقة التمرين</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-amber-300 tabular-nums">
                {toArabicDigits(session.maxCombo)}
              </div>
              <div className="text-xs text-[#989ec2] mt-1">أطول سلسلة</div>
            </div>
          </div>

          <div className="bg-[#22253f]/90 border border-[#f2b857]/25 rounded-2xl p-4 sm:p-5">
            <p className="text-xs font-semibold text-[#989ec2] mb-2">
              {isEndOfHadith ? 'خلاصة الحديث المحفوظ' : 'نص المقطع المحفوظ'}
            </p>
            <p className="hadith-justified text-base sm:text-lg leading-[2.2] text-[#f2b857]">
              {isEndOfHadith
                ? formatText(
                    '«فَإِنَّهُ جِبْرِيلُ، أَتَاكُمْ يُعَلِّمُكُمْ دِينَكُمْ»'
                  )
                : formatText(stage.text)}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {needsNinetyGate ? (
              <button
                type="button"
                data-testid="reinforcement-summary-cta"
                data-hover-sound="start"
                onClick={onStartReinforcement ?? onOpenStages}
                className="tactile-gold w-full font-bold text-base py-3.5 px-6 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>تدريب التثبيت للوصول إلى ٩٠٪</span>
              </button>
            ) : nextStage && !isReinforcement ? (
              <button
                type="button"
                data-testid="next-stage-cta"
                data-hover-sound="start"
                onClick={onNextStage}
                className="tactile-gold w-full font-bold text-base py-3.5 px-6 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>المرحلة التالية ←</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="grand-complete-reader-cta"
                data-hover-sound="start"
                onClick={onOpenReader}
                className="tactile-gold w-full font-bold text-base py-3.5 px-6 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <BookOpen className="w-4 h-4" />
                <span>قراءة الحديث كاملاً متّصلاً</span>
              </button>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                data-testid="view-stages-path-btn"
                onClick={onOpenStages}
                className="flex-1 bg-[#22253f]/80 border border-[#f2b857]/25 hover:border-[#f2b857]/60 text-[#faeccb] text-sm font-semibold py-3 px-4 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Map className="w-4 h-4 text-[#f2b857]" />
                <span>مكتبة الأربعين النووية</span>
              </button>
              <button
                type="button"
                onClick={handleRestartStage}
                className="bg-[#1b1e35]/80 border border-[#989ec2]/20 hover:border-[#f2b857]/45 text-[#b4bad6] hover:text-[#faeccb] text-sm font-semibold py-3 px-4 rounded-xl cursor-pointer inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-[#f2b857]" />
                <span>إعادة التمرين</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const gaugeGlowStyle: React.CSSProperties =
    gaugeMetrics.glowLevel === 4
      ? { boxShadow: '0 0 22px rgba(255, 226, 138, 0.72), inset 0 2px 4px rgba(6, 8, 18, 0.85)' }
      : gaugeMetrics.glowLevel === 3
      ? { boxShadow: '0 0 16px rgba(242, 184, 87, 0.45), inset 0 2px 4px rgba(6, 8, 18, 0.85)' }
      : gaugeMetrics.glowLevel === 2
      ? { boxShadow: '0 0 11px rgba(242, 184, 87, 0.28), inset 0 2px 4px rgba(6, 8, 18, 0.85)' }
      : gaugeMetrics.glowLevel === 1
      ? { boxShadow: '0 0 7px rgba(242, 184, 87, 0.16), inset 0 2px 4px rgba(6, 8, 18, 0.85)' }
      : { boxShadow: 'inset 0 2px 4px rgba(6, 8, 18, 0.85)' };

  const sparkVectors = [
    { tx: '-14px', ty: '-16px' },
    { tx: '14px', ty: '-15px' },
    { tx: '-10px', ty: '14px' },
    { tx: '11px', ty: '15px' },
    { tx: '0px', ty: '-18px' },
  ];

  return (
    <div className="relative min-h-[100dvh] w-full bg-[#14172b] text-[#faeccb] flex flex-col overflow-x-hidden">
      <LearningCloudBackdrop />

      {/* Top Lesson Progress Header */}
      <header className="relative z-20 border-b border-[#f2b857]/20 bg-[#181b30]/88 backdrop-blur-md sticky top-0">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={onExit}
            aria-label="إغلاق الدرس"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl hover:bg-[#22253f] text-[#989ec2] hover:text-[#faeccb] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Escalating Golden Light Gauge */}
          <div className="flex-1 flex items-center gap-2.5 sm:gap-3">
            <div
              role="progressbar"
              data-testid="lesson-progress-gauge"
              data-glow-level={gaugeMetrics.glowLevel}
              aria-label="تقدم الدرس"
              aria-valuenow={Math.round(progressRatio * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              style={gaugeGlowStyle}
              className={`relative w-full h-3.5 bg-[#0f1222] border border-[#f2b857]/30 rounded-full overflow-visible transition-shadow duration-500 ${
                gaugeMetrics.isComplete ? 'progress-triumph-pulse' : ''
              }`}
            >
              {/* Clipped molten-gold gradient fill bar */}
              <div className="absolute inset-0 rounded-full overflow-hidden">
                <div
                  data-testid="lesson-progress-fill"
                  className="relative h-full molten-gold-fill rounded-full transition-all duration-700 ease-[cubic-bezier(0.22,1.2,0.36,1)]"
                  style={{ width: `${gaugeMetrics.fillPercent}%` }}
                >
                  {/* Glowing ember spark at leading edge (end-0 works in RTL & LTR) */}
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 end-0 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#fff8dc] shadow-[0_0_10px_3px_rgba(255,226,138,0.95)]"
                  />
                </div>
              </div>

              {/* 4 glowing diamond milestone notches + celebratory pixel spark bursts */}
              {gaugeMetrics.milestones.map((m) => {
                const posPercent = m.percent === 100 ? 98.5 : m.percent;
                return (
                  <div
                    key={m.index}
                    data-testid={`progress-milestone-${m.index}`}
                    data-reached={m.reached ? 'true' : 'false'}
                    style={{ insetInlineStart: `${posPercent}%` }}
                    className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-10"
                  >
                    <span
                      className={`block w-2.5 h-2.5 rotate-45 border transition-all duration-500 ${
                        m.reached
                          ? 'bg-[#ffe28a] border-[#fff7d1] shadow-[0_0_9px_rgba(255,226,138,0.95)] scale-110'
                          : 'bg-[#1b1f36] border-[#f2b857]/35 scale-90'
                      }`}
                    />
                    {m.justReached &&
                      sparkVectors.map((vec, sIdx) => (
                        <span
                          key={sIdx}
                          aria-hidden="true"
                          style={
                            {
                              '--tx': vec.tx,
                              '--ty': vec.ty,
                            } as React.CSSProperties
                          }
                          className="pixel-spark-dot absolute top-1/2 left-1/2 w-1.5 h-1.5 bg-[#ffe28a] shadow-[0_0_6px_rgba(255,226,138,0.95)]"
                        />
                      ))}
                  </div>
                );
              })}
            </div>
            <span className="text-xs font-semibold text-[#f2b857] tabular-nums shrink-0">
              {toArabicDigits(session.completedUniqueIds.length)}/{toArabicDigits(session.totalInitialCount)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {session.combo >= 2 && (
              <span className="text-xs font-bold text-[#f2b857] inline-flex items-center gap-1 tabular-nums">
                <Flame className="w-4 h-4" />
                {toArabicDigits(session.combo)}
              </span>
            )}

            <div
              data-testid="bonus-streak-badge"
              aria-label={`رصيد الإتقان الإضافي ${session.hearts}`}
              title="رصيد الإتقان الإضافي — لا يوقف تقدّمك أبداً"
              className={`inline-flex items-center gap-1 text-sm font-bold tabular-nums ${
                session.hearts > 0 ? 'text-[#e59d95]' : 'text-[#989ec2]'
              }`}
            >
              <Heart
                className={`w-4 h-4 ${
                  session.hearts > 0 ? 'fill-[#c96a63] text-[#c96a63]' : 'text-[#989ec2]'
                }`}
              />
              <span>{toArabicDigits(session.hearts)}</span>
            </div>

            {session.phase === 'preview' && (
              <button
                type="button"
                onClick={onToggleAutoRead}
                aria-label={autoReadVoice ? 'إيقاف القراءة التلقائية' : 'تفعيل القراءة التلقائية'}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  autoReadVoice
                    ? 'bg-[#f2b857]/15 border-[#f2b857]/45 text-[#faeccb]'
                    : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2]'
                }`}
              >
                {autoReadVoice ? 'قراءة تلقائية' : 'قراءة يدوية'}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleFajrAmbience}
              aria-label={
                fajrAmbienceEnabled ? 'إيقاف أجواء الفجر' : 'تشغيل أجواء الفجر'
              }
              title="أجواء الفجر وحلقة العلم"
              className={`w-9 h-9 rounded-lg border hidden sm:flex items-center justify-center cursor-pointer transition-colors ${
                fajrAmbienceEnabled && soundEnabled
                  ? 'bg-[#f2b857]/15 border-[#f2b857]/45 text-[#f2b857]'
                  : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2] hover:text-[#faeccb]'
              }`}
            >
              <Sunrise className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-testid="lesson-gear-btn"
              aria-label="الإعدادات والقائمة"
              aria-expanded={gearMenuOpen}
              onClick={() => setGearMenuOpen(true)}
              className="w-9 h-9 rounded-lg border border-[#f2b857]/25 bg-[#22253f] hover:border-[#f2b857] text-[#faeccb] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Settings className="w-4 h-4 text-[#f2b857]" />
            </button>
          </div>
        </div>
      </header>

      {gearMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="قائمة التعلّم والإعدادات"
          className="fixed inset-0 z-50 bg-[#0d0f1d]/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setGearMenuOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-[#181b30] border border-[#f2b857]/30 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#f2b857]/15 pb-3">
              <h2 className="text-base font-bold text-[#faeccb]">
                القائمة والإعدادات
              </h2>
              <button
                type="button"
                aria-label="إغلاق القائمة"
                onClick={() => setGearMenuOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-[#22253f] text-[#989ec2] hover:text-[#faeccb] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onToggleTashkeel}
                className="tactile-twilight w-full bg-[#22253f] border border-[#f2b857]/25 hover:border-[#f2b857] text-[#faeccb] font-semibold text-sm py-3 px-4 rounded-xl flex items-center justify-between gap-3 cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <BookOpen className="w-4 h-4 text-[#f2b857] shrink-0" />
                  <span>التشكيل الكامل للحديث</span>
                </span>
                <span className="text-xs px-2 py-0.5 rounded-md bg-[#181b30] border border-[#f2b857]/30 text-[#f2b857]">
                  {tashkeelEnabled ? 'مفعّل' : 'مخفي'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setGearMenuOpen(false);
                  onOpenStages();
                }}
                className="tactile-twilight w-full bg-[#22253f] border border-[#f2b857]/25 hover:border-[#f2b857] text-[#faeccb] font-semibold text-sm py-3 px-4 rounded-xl flex items-center gap-3 cursor-pointer"
              >
                <Map className="w-4 h-4 text-[#f2b857] shrink-0" />
                <span>مراحل حفظ الحديث (٧ مراحل)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setGearMenuOpen(false);
                  onOpenReader();
                }}
                className="tactile-twilight w-full bg-[#22253f] border border-[#f2b857]/25 hover:border-[#f2b857] text-[#faeccb] font-semibold text-sm py-3 px-4 rounded-xl flex items-center gap-3 cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-[#f2b857] shrink-0" />
                <span>قراءة نص الحديث كاملاً</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setGearMenuOpen(false);
                  onOpenSettings();
                }}
                className="tactile-twilight w-full bg-[#22253f] border border-[#f2b857]/25 hover:border-[#f2b857] text-[#faeccb] font-semibold text-sm py-3 px-4 rounded-xl flex items-center gap-3 cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#f2b857] shrink-0" />
                <span>إعدادات الصوت وأجواء الفجر</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setGearMenuOpen(false);
                  onOpenStages();
                }}
                className="w-full bg-[#14172b] border border-[#989ec2]/20 hover:border-[#f2b857]/50 text-[#989ec2] hover:text-[#faeccb] font-semibold text-sm py-3 px-4 rounded-xl flex items-center gap-3 cursor-pointer"
              >
                <Map className="w-4 h-4 shrink-0" />
                <span>العودة إلى مسار المراحل</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Exercise Workspace */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-5 sm:py-7">
        {session.phase === 'preview' ? (
          <div className="max-w-2xl w-full space-y-5">
            <div className="text-center space-y-1.5">
              <p className="text-xs font-semibold text-[#f2b857]">
                المرحلة {toArabicDigits(stage.order)} · {stage.title}
              </p>
              <h1 className="text-xl sm:text-2xl font-bold text-[#faeccb]">
                اقرأ المقطع بتركيز قبل بدء الأسئلة
              </h1>
            </div>

            {voiceState.status === 'error' && voiceState.errorMessage && (
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-medium text-[#f5d5ce] bg-[#2d1a22]/90 border border-[#c96a63]/55 rounded-xl px-4 py-2.5">
                <span>{voiceState.errorMessage}</span>
                {voiceState.isRateLimit && voiceSource === 'gemini' && (
                  <button
                    type="button"
                    onClick={onSwitchToFreeVoice}
                    className="px-3 py-1.5 rounded-lg bg-[#f2b857] text-[#151018] font-semibold hover:bg-[#f7c774] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    استخدم الصوت المجاني (بدون حدود)
                  </button>
                )}
              </div>
            )}

            <article className="bg-[#181b30]/92 backdrop-blur-md border border-[#f2b857]/35 rounded-2xl shadow-[inset_0_0_28px_rgba(242,184,87,0.07),0_14px_40px_rgba(7,9,20,0.55)] overflow-hidden">
              <div className="border-b border-[#f2b857]/15 px-5 sm:px-7 py-3 flex items-center justify-between gap-3 bg-[#1d2038]/70">
                <span className="text-xs font-semibold text-[#b4bad6]">
                  متن المقطع · حديث جبريل عليه السلام
                </span>
                {renderCardAudioPill()}
              </div>
              <div className="p-5 sm:p-8">
                <p
                  data-testid="stage-preview-text"
                  data-reading-completed={previewCompleted ? 'true' : 'false'}
                  className="hadith-justified text-[clamp(1.3rem,2.4vw,1.7rem)] leading-[2.2]"
                >
                  {previewWords.map((word, idx) => {
                    const illumination = resolveWordIlluminationState({
                      wordIndex: idx,
                      isPlaying: voiceState.status === 'playing',
                      activeWordIndex: activePreviewWordIdx,
                      maxReachedWordIndex: maxReachedPreviewWordIdx,
                      isCompleted: previewCompleted,
                    });
                    return (
                      <React.Fragment key={idx}>
                        {idx > 0 ? ' ' : ''}
                        <span
                          data-word-idx={idx}
                          data-illumination={illumination}
                          className={`hadith-word hadith-word-${illumination}`}
                        >
                          {word}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </p>
              </div>
            </article>

            <p className="text-sm text-[#b4bad6] text-center">
              {mnemonicTier === 1
                ? 'تأمّل الألفاظ والترتيب بدقة، ثم أكّد المعنى واكتب الكلمات بالحرف الأول لإضاءة المقطع.'
                : `تأمّل الألفاظ والترتيب بدقة، ثم انتقل لاختبار حفظك عبر ${toArabicDigits(stage.exercises.length)} تمارين تفاعلية.`}
            </p>
          </div>
        ) : mnemonicTier !== undefined && mnemonicStagePhase === 'mnemonic' ? (
          <MnemonicRecallExercise
            stage={stage}
            tier={mnemonicTier}
            tashkeelEnabled={tashkeelEnabled}
            soundEnabled={soundEnabled}
            onFinishTier={(evalRes) => {
              setTierEvaluation(evalRes);
              setMnemonicStagePhase('tier_summary');
              onCompleteTier?.(evalRes);
            }}
          />
        ) : currentExercise ? (
          <div className="max-w-2xl w-full space-y-5">
            <div className="text-center space-y-2">
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[#b4bad6]">
                <span>{stage.title}</span>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="cognitive-phase-label"
                  className="text-[#f2b857]/90 font-semibold"
                >
                  {getCognitivePhaseLabel(currentExercise.cognitivePhase)}
                </span>
                {session.scheduledSourceIds.includes(currentExercise.id) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#ffe28a] font-semibold">
                      تثبيت مجدول من مرحلة سابقة
                    </span>
                  </>
                )}
                {session.currentIndex >= session.totalInitialCount && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#f2b857] font-semibold">
                      مراجعة الأخطاء السابقة
                    </span>
                  </>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#faeccb]">
                {currentExercise.instruction}
              </h1>

              {/* Adaptive 1st-miss coaching hint banner */}
              {adaptiveView?.showHint && !adaptiveView.isSteppedDown && (
                <div
                  data-testid="adaptive-hint-banner"
                  className="max-w-xl mx-auto mt-2 px-4 py-2.5 rounded-xl bg-[#f2b857]/10 border border-[#f2b857]/35 text-xs sm:text-sm text-[#faeccb] flex items-center justify-center gap-2"
                >
                  <Lightbulb className="w-4 h-4 text-[#f2b857] shrink-0" />
                  <span>{formatText(currentExercise.hint)}</span>
                </div>
              )}

              {/* Adaptive 2nd-miss gentle step-down badge */}
              {adaptiveView?.isSteppedDown && (
                <div
                  data-testid="adaptive-stepdown-badge"
                  className="max-w-xl mx-auto mt-2 px-4 py-2.5 rounded-xl bg-[#22253f]/95 border border-[#f2b857]/40 text-xs sm:text-sm text-[#faeccb] flex items-center justify-center gap-2"
                >
                  <Lightbulb className="w-4 h-4 text-[#f2b857] shrink-0" />
                  <span>
                    تبسيط ذكي للمساعدة: اختر من خيارين فقط، وسيُعاد تثبيت هذا المقطع في مرحلة لاحقة.
                  </span>
                </div>
              )}
            </div>

            {/* Stepped-Down Guided Cloze (for word_order missed twice) */}
            {adaptiveView?.isSteppedDown &&
            adaptiveView.steppedDownKind === 'guided_cloze' &&
            adaptiveView.guidedCloze ? (
              <div className="space-y-5" data-testid="stepdown-guided-cloze">
                <article className="bg-[#181b30]/92 backdrop-blur-md border border-[#f2b857]/35 rounded-2xl shadow-[inset_0_0_28px_rgba(242,184,87,0.07),0_14px_40px_rgba(7,9,20,0.55)] overflow-hidden">
                  <div className="border-b border-[#f2b857]/15 px-5 sm:px-7 py-3 flex items-center justify-between gap-3 bg-[#1d2038]/70">
                    <span className="text-xs font-semibold text-[#b4bad6]">
                      إكمال موجّه من خيارين
                    </span>
                  </div>
                  <div className="p-5 sm:p-7">
                    <p className="hadith-justified text-[clamp(1.25rem,2.3vw,1.6rem)] leading-[2.2] text-[#faeccb]">
                      {formatText(adaptiveView.guidedCloze.beforeBlank)}{' '}
                      <span
                        data-testid="inline-hadith-blank"
                        className={`inline align-baseline px-2 pb-0.5 mx-1 border-b-2 transition-colors duration-150 ${
                          feedback
                            ? feedback.status === 'correct'
                              ? 'border-emerald-400 text-emerald-300 bg-emerald-400/10 rounded-t-md font-bold'
                              : 'border-[#c96a63] text-[#f5d5ce] bg-[#2d1a22]/80 rounded-t-md font-bold'
                            : selectedOption
                            ? 'border-[#f2b857] text-[#f2b857] bg-[#f2b857]/12 rounded-t-md font-bold'
                            : 'border-[#f2b857]/80 text-[#f2b857]/75'
                        }`}
                      >
                        {selectedOption
                          ? formatText(selectedOption)
                          : '\u00A0\u00A0\u00A0........\u00A0\u00A0\u00A0'}
                      </span>{' '}
                      {formatText(adaptiveView.guidedCloze.afterBlank)}
                    </p>
                  </div>
                </article>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {shuffledChoices.map((option, idx) => {
                    const isSelected = selectedOption === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => {
                          playSoundEffect('tap', soundEnabled);
                          setSelectedOption(option);
                        }}
                        className={`tactile-twilight text-right p-4 rounded-2xl border-2 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb]'
                            : 'bg-[#22253f]/90 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55'
                        }`}
                      >
                        <span className="font-hadith text-lg sm:text-xl leading-relaxed font-normal">
                          {formatText(option)}
                        </span>
                        <span className="w-7 h-7 rounded-lg bg-[#181b30] border border-[#f2b857]/25 text-[#f2b857] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {toArabicDigits(idx + 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : adaptiveView?.isSteppedDown &&
              currentExercise.type === 'match_pairs' &&
              adaptiveView.pairStepDownPrompt ? (
              <div className="space-y-5" data-testid="stepdown-pair-choice">
                <article className="bg-[#181b30]/92 backdrop-blur-md border border-[#f2b857]/35 rounded-2xl shadow-[inset_0_0_28px_rgba(242,184,87,0.07),0_14px_40px_rgba(7,9,20,0.55)] overflow-hidden">
                  <div className="border-b border-[#f2b857]/15 px-5 sm:px-7 py-3 flex items-center justify-between gap-3 bg-[#1d2038]/70">
                    <span className="text-xs font-semibold text-[#b4bad6]">
                      ربط موجّه من خيارين
                    </span>
                  </div>
                  <div className="p-5 sm:p-7">
                    <p className="font-hadith text-[clamp(1.25rem,2.3vw,1.6rem)] leading-[2.2] text-[#faeccb]">
                      {formatText(adaptiveView.pairStepDownPrompt.rightText)}
                    </p>
                  </div>
                </article>

                <div className="space-y-3">
                  {shuffledChoices.map((option, idx) => {
                    const isSelected = selectedOption === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => {
                          playSoundEffect('tap', soundEnabled);
                          setSelectedOption(option);
                        }}
                        className={`tactile-twilight w-full text-right p-4 sm:p-5 rounded-2xl border-2 transition-colors cursor-pointer flex items-center justify-between gap-4 ${
                          isSelected
                            ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb]'
                            : 'bg-[#22253f]/90 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55'
                        }`}
                      >
                        <span className="font-hadith text-lg sm:text-xl leading-relaxed">
                          {formatText(option)}
                        </span>
                        <span className="w-7 h-7 rounded-lg bg-[#181b30] border border-[#f2b857]/25 text-[#f2b857] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {toArabicDigits(idx + 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : currentExercise.type === 'comprehension' ? (
              /* Exercise 1 / 4: Big-Picture Comprehension & Synthesis (clean single-question layout, no duplicate instruction box) */
              <div className="space-y-4">
                {currentExercise.promptText.trim().length > 0 && (
                  <article className="bg-[#181b30]/92 backdrop-blur-md border border-[#f2b857]/35 rounded-2xl shadow-[inset_0_0_28px_rgba(242,184,87,0.07),0_14px_40px_rgba(7,9,20,0.55)] overflow-hidden">
                    <div className="p-5 sm:p-6">
                      <p className="font-hadith text-[clamp(1.15rem,2vw,1.4rem)] leading-[2] text-[#faeccb]/95">
                        {formatText(currentExercise.promptText)}
                      </p>
                    </div>
                  </article>
                )}

                <div className="space-y-3" data-testid="comprehension-options">
                  {shuffledChoices.map((option, idx) => {
                    const isSelected = selectedOption === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => {
                          playSoundEffect('tap', soundEnabled);
                          setSelectedOption(option);
                        }}
                        className={`tactile-twilight w-full text-right p-4 sm:p-5 rounded-2xl border-2 transition-colors cursor-pointer flex items-center justify-between gap-4 ${
                          isSelected
                            ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb]'
                            : 'bg-[#22253f]/90 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55'
                        }`}
                      >
                        <span className="text-base sm:text-lg leading-relaxed font-medium">
                          {formatText(option)}
                        </span>
                        <span className="w-7 h-7 rounded-lg bg-[#181b30] border border-[#f2b857]/25 text-[#f2b857] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {toArabicDigits(idx + 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : currentExercise.type === 'fill_blank' ? (
              /* Exercise 2: Fill in the Blank */
              <div className="space-y-5">
                <article className="bg-[#181b30]/92 backdrop-blur-md border border-[#f2b857]/35 rounded-2xl shadow-[inset_0_0_28px_rgba(242,184,87,0.07),0_14px_40px_rgba(7,9,20,0.55)] overflow-hidden">
                  <div className="border-b border-[#f2b857]/15 px-5 sm:px-7 py-3 flex items-center justify-between gap-3 bg-[#1d2038]/70">
                    <span className="text-xs font-semibold text-[#b4bad6]">
                      أكمل الفراغ في الحديث
                    </span>
                  </div>
                  <div className="p-5 sm:p-7">
                    <p className="hadith-justified text-[clamp(1.25rem,2.3vw,1.6rem)] leading-[2.2] text-[#faeccb]">
                      {formatText(currentExercise.beforeBlank)}{' '}
                      <span
                        data-testid="inline-hadith-blank"
                        className={`inline align-baseline px-2 pb-0.5 mx-1 border-b-2 transition-colors duration-150 ${
                          feedback
                            ? feedback.status === 'correct'
                              ? 'border-emerald-400 text-emerald-300 bg-emerald-400/10 rounded-t-md font-bold'
                              : 'border-[#c96a63] text-[#f5d5ce] bg-[#2d1a22]/80 rounded-t-md font-bold'
                            : selectedOption
                            ? 'border-[#f2b857] text-[#f2b857] bg-[#f2b857]/12 rounded-t-md font-bold'
                            : 'border-[#f2b857]/80 text-[#f2b857]/75'
                        }`}
                      >
                        {selectedOption
                          ? formatText(selectedOption)
                          : '\u00A0\u00A0\u00A0........\u00A0\u00A0\u00A0'}
                      </span>{' '}
                      {formatText(currentExercise.afterBlank)}
                    </p>
                  </div>
                </article>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {shuffledChoices.map((option, idx) => {
                    const isSelected = selectedOption === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => {
                          playSoundEffect('tap', soundEnabled);
                          setSelectedOption(option);
                        }}
                        className={`tactile-twilight text-right p-4 rounded-2xl border-2 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb]'
                            : 'bg-[#22253f]/90 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55'
                        }`}
                      >
                        <span className="font-hadith text-lg sm:text-xl leading-relaxed font-normal">
                          {formatText(option)}
                        </span>
                        <span className="w-7 h-7 rounded-lg bg-[#181b30] border border-[#f2b857]/25 text-[#f2b857] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {toArabicDigits(idx + 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : currentExercise.type === 'complete_reply' ? (
              /* Complete Reply */
              <div className="space-y-5">
                <article className="bg-[#181b30]/92 backdrop-blur-md border border-[#f2b857]/35 rounded-2xl shadow-[inset_0_0_28px_rgba(242,184,87,0.07),0_14px_40px_rgba(7,9,20,0.55)] overflow-hidden">
                  <div className="border-b border-[#f2b857]/15 px-5 sm:px-7 py-3 flex items-center justify-between gap-3 bg-[#1d2038]/70">
                    <span className="text-xs font-semibold text-[#b4bad6]">
                      استحضر التتمة الصحيحة
                    </span>
                  </div>
                  <div className="p-5 sm:p-7">
                    <p className="hadith-justified text-[clamp(1.25rem,2.3vw,1.6rem)] leading-[2.2] text-[#faeccb]">
                      {formatText(currentExercise.promptText)}
                    </p>
                  </div>
                </article>

                <div className="space-y-3">
                  {shuffledChoices.map((option, idx) => {
                    const isSelected = selectedOption === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => {
                          playSoundEffect('tap', soundEnabled);
                          setSelectedOption(option);
                        }}
                        className={`tactile-twilight w-full text-right p-4 sm:p-5 rounded-2xl border-2 transition-colors cursor-pointer flex items-center justify-between gap-4 ${
                          isSelected
                            ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb]'
                            : 'bg-[#22253f]/90 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55'
                        }`}
                      >
                        <span className="font-hadith text-lg sm:text-xl leading-relaxed">
                          {formatText(option)}
                        </span>
                        <span className="w-7 h-7 rounded-lg bg-[#181b30] border border-[#f2b857]/25 text-[#f2b857] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {toArabicDigits(idx + 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : currentExercise.type === 'word_order' ? (
              /* Exercise 3: Chunked Word Order Assembly with Partial-Credit Locking */
              <div className="space-y-4">
                <article className="bg-[#181b30]/92 backdrop-blur-md border border-[#f2b857]/35 rounded-2xl shadow-[inset_0_0_28px_rgba(242,184,87,0.07),0_14px_40px_rgba(7,9,20,0.55)] overflow-hidden">
                  <div className="border-b border-[#f2b857]/15 px-5 sm:px-7 py-3 flex items-center justify-between gap-3 bg-[#1d2038]/70">
                    <span className="text-xs font-semibold text-[#b4bad6]">
                      السياق النبوي
                    </span>
                  </div>
                  <div className="p-5 sm:p-6">
                    <p className="font-hadith text-xl sm:text-2xl leading-[2.2] text-[#faeccb]">
                      {formatText(currentExercise.contextPrompt)}
                    </p>
                  </div>
                </article>

                {/* Fixed-Slot Answer Assembly Tray */}
                <div
                  aria-label="منطقة ترتيب المقاطع"
                  data-testid="word-order-tray"
                  className="bg-[#181b30]/90 backdrop-blur-md border-2 border-[#f2b857]/30 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    {orderedSlots.map((tok, slotIdx) => {
                      const isLocked = Boolean(lockedSlotMask[slotIdx]);
                      const isMisplaced = Boolean(misplacedSlotMask[slotIdx]);

                      if (!tok) {
                        return (
                          <div
                            key={`empty-${slotIdx}`}
                            data-testid={`word-slot-${slotIdx}`}
                            className="min-w-[7.5rem] h-11 px-3 rounded-xl border border-dashed border-[#989ec2]/30 bg-[#121526]/70 inline-flex items-center justify-center text-xs text-[#989ec2]/75"
                          >
                            الموضع {toArabicDigits(slotIdx + 1)}
                          </div>
                        );
                      }

                      return (
                        <button
                          key={tok.uid}
                          type="button"
                          data-testid={`word-slot-${slotIdx}`}
                          data-slot-state={
                            isLocked ? 'locked' : isMisplaced ? 'misplaced' : 'placed'
                          }
                          disabled={Boolean(feedback) || isLocked}
                          onClick={() => handleRemoveSlotToken(slotIdx)}
                          className={`font-hadith text-lg sm:text-xl px-3.5 py-2 rounded-xl border inline-flex items-center gap-2 transition-colors ${
                            isLocked
                              ? 'bg-[#f2b857]/20 border-[#f2b857] text-[#ffe28a] cursor-default shadow-[0_0_12px_rgba(242,184,87,0.2)]'
                              : isMisplaced
                              ? 'tactile-twilight bg-[#2d1a22] border-[#c96a63] text-[#f5d5ce] cursor-pointer hover:bg-[#3a222c]'
                              : 'tactile-twilight bg-[#f2b857]/15 border-[#f2b857]/60 text-[#faeccb] cursor-pointer hover:bg-[#f2b857]/25'
                          }`}
                        >
                          {isLocked && (
                            <Lock className="w-3.5 h-3.5 text-[#f2b857] shrink-0" />
                          )}
                          <span>{formatText(tok.text)}</span>
                        </button>
                      );
                    })}
                  </div>

                  {partialNudgeActive && !feedback && (
                    <div
                      data-testid="partial-credit-hint"
                      className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f2b857]/15 text-xs sm:text-sm"
                    >
                      <span className="text-[#f2b857] inline-flex items-center gap-1.5">
                        <Lightbulb className="w-4 h-4 shrink-0" />
                        <span>{formatText(currentExercise.hint)}</span>
                      </span>
                      {misplacedSlotMask.some(Boolean) && (
                        <button
                          type="button"
                          onClick={handleClearMisplacedSlots}
                          className="text-xs font-semibold text-[#f5d5ce] bg-[#2d1a22] border border-[#c96a63]/55 px-3 py-1 rounded-lg hover:bg-[#3a222c] cursor-pointer"
                        >
                          إعادة المواضع غير الصحيحة
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Shuffled Semantic Chunk Bank (Zero decoy chips) */}
                <div
                  aria-label="بنك المقاطع"
                  className="flex flex-wrap items-center justify-center gap-2.5 pt-1"
                >
                  {wordBankTokens.map((tok) => {
                    const isUsed = placedIdsSet.has(tok.uid);
                    return (
                      <button
                        key={tok.uid}
                        type="button"
                        disabled={isUsed || Boolean(feedback)}
                        onClick={() => handlePlaceBankToken(tok)}
                        className={`font-hadith text-lg sm:text-xl px-3.5 py-2 rounded-xl border ${
                          isUsed
                            ? 'bg-[#181b30]/60 border-dashed border-[#989ec2]/20 cursor-default'
                            : 'tactile-twilight bg-[#22253f]/90 border-[#f2b857]/25 text-[#faeccb] hover:border-[#f2b857] cursor-pointer'
                        }`}
                      >
                        <span className={isUsed ? 'invisible' : ''}>{formatText(tok.text)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : currentExercise.type === 'match_pairs' ? (
              /* Exercise 4: Match Pairs */
              <div className="space-y-4">
                <article className="bg-[#181b30]/92 backdrop-blur-md border border-[#f2b857]/35 rounded-2xl shadow-[inset_0_0_28px_rgba(242,184,87,0.07),0_14px_40px_rgba(7,9,20,0.55)] overflow-hidden">
                  <div className="border-b border-[#f2b857]/15 px-5 sm:px-7 py-3 flex items-center justify-between gap-3 bg-[#1d2038]/70">
                    <span className="text-xs font-semibold text-[#b4bad6]">
                      الربط بين العبارات ودلالتها
                    </span>
                  </div>

                  <div className="p-4 sm:p-6">
                    <div className="grid grid-cols-2 gap-3.5 sm:gap-5">
                      {/* Right column (Beginnings in RTL) */}
                      <div className="space-y-2.5">
                        <p className="text-xs font-semibold text-[#b4bad6] text-center">
                          العبارة
                        </p>
                        {matchColumns.rightItems.map((item) => {
                          const isMatched = matchedPairIds.includes(item.id);
                          const isSelected = selectedRightId === item.id;
                          const isMismatch = mismatchPair?.rightId === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              disabled={isMatched || Boolean(feedback)}
                              onClick={() => handlePairSelection('right', item.id)}
                              className={`tactile-twilight w-full p-3 sm:p-4 rounded-2xl border-2 font-hadith text-base sm:text-lg leading-relaxed text-center transition-colors ${
                                isMatched
                                  ? 'bg-emerald-950/50 border-emerald-400/50 text-emerald-200 cursor-default'
                                  : isMismatch
                                  ? 'bg-[#2d1a22] border-[#c96a63] text-[#f5d5ce] cursor-pointer'
                                  : isSelected
                                  ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb] cursor-pointer'
                                  : 'bg-[#22253f]/90 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55 cursor-pointer'
                              }`}
                            >
                              <span className="inline-flex items-center justify-center gap-1.5">
                                {isMatched && (
                                  <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                                )}
                                <span>{formatText(item.text)}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Left column (Continuations in RTL) */}
                      <div className="space-y-2.5">
                        <p className="text-xs font-semibold text-[#b4bad6] text-center">
                          التتمة أو المعنى
                        </p>
                        {matchColumns.leftItems.map((item) => {
                          const isMatched = matchedPairIds.includes(item.id);
                          const isSelected = selectedLeftId === item.id;
                          const isMismatch = mismatchPair?.leftId === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              disabled={isMatched || Boolean(feedback)}
                              onClick={() => handlePairSelection('left', item.id)}
                              className={`tactile-twilight w-full p-3 sm:p-4 rounded-2xl border-2 font-hadith text-base sm:text-lg leading-relaxed text-center transition-colors ${
                                isMatched
                                  ? 'bg-emerald-950/50 border-emerald-400/50 text-emerald-200 cursor-default'
                                  : isMismatch
                                  ? 'bg-[#2d1a22] border-[#c96a63] text-[#f5d5ce] cursor-pointer'
                                  : isSelected
                                  ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb] cursor-pointer'
                                  : 'bg-[#22253f]/90 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55 cursor-pointer'
                              }`}
                            >
                              <span className="inline-flex items-center justify-center gap-1.5">
                                {isMatched && (
                                  <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                                )}
                                <span>{formatText(item.text)}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </article>

                {mismatchPair && (
                  <p className="text-center text-sm font-semibold text-[#e59d95]">
                    غير متطابق — حاول الربط بين العبارة وتتمتها الصحيحة
                  </p>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </main>

      {/* Cohesive Bottom Action & Calm Coaching Footer (hidden during Type-to-Illuminate recall since typing dock handles check) */}
      {!(mnemonicTier !== undefined && session.phase === 'playing' && mnemonicStagePhase === 'mnemonic') && (
      <footer
        data-testid="lesson-footer"
        className={`relative z-20 border-t backdrop-blur-md transition-colors ${
          feedback
            ? feedback.status === 'correct'
              ? 'bg-[#172826]/95 border-emerald-400/35'
              : 'bg-[#2d1a22]/95 border-[#c96a63]'
            : 'bg-[#181b30]/88 border-[#f2b857]/20'
        }`}
      >
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-4 sm:py-5">
          {session.phase === 'preview' ? (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-5 text-center">
              <p className="text-sm font-medium text-[#b4bad6]">
                جاهز لاختبار حفظك لهذا المقطع؟
              </p>
              <button
                type="button"
                data-hover-sound="start"
                onClick={() => setSession((prev) => ({ ...prev, phase: 'playing' }))}
                className="tactile-gold font-bold px-8 py-3 rounded-xl cursor-pointer whitespace-nowrap"
              >
                ابدأ الأسئلة
              </button>
            </div>
          ) : feedback ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                {feedback.status === 'correct' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Lightbulb className="w-6 h-6 text-[#e59d95] shrink-0 mt-0.5" />
                )}
                <div>
                  <div
                    className={`font-bold text-base flex items-center gap-2 ${
                      feedback.status === 'correct' ? 'text-emerald-200' : 'text-[#f5d5ce]'
                    }`}
                  >
                    <span>
                      {feedback.status === 'correct'
                        ? session.combo >= 2
                          ? `أحسنت! سلسلة ${toArabicDigits(session.combo + 1)} إجابات`
                          : 'إجابة صحيحة!'
                        : 'لنتثبّت من الصواب — ستُعاد بتلميح للمساعدة'}
                    </span>
                    {feedback.status === 'correct' && (
                      <span
                        className="inline-flex items-center gap-0.5 text-xs text-[#f2b857] font-semibold tabular-nums"
                        dir="ltr"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        +{toArabicDigits(session.combo >= 2 ? 15 : 10)}
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-sm mt-0.5 leading-relaxed ${
                      feedback.status === 'correct' ? 'text-emerald-100/85' : 'text-[#ebd0cb]/90'
                    }`}
                  >
                    {formatText(feedback.explanation)}
                  </p>
                </div>
              </div>

              <button
                key="continue-btn"
                type="button"
                onClick={handleContinue}
                className={`font-bold px-8 py-3 rounded-xl cursor-pointer whitespace-nowrap shrink-0 ${
                  feedback.status === 'correct'
                    ? 'tactile-gold'
                    : 'bg-[#c96a63] hover:bg-[#d67b74] text-[#1a0f14] shadow-[0_4px_0_0_#7f3d38] active:translate-y-[3px]'
                }`}
              >
                متابعة
              </button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-5 text-center">
              <p className="text-xs sm:text-sm font-medium text-[#b4bad6]">
                {adaptiveView?.isSteppedDown
                  ? 'اختر الإجابة (١–٢) ثم اضغط تحقق أو Enter'
                  : currentExercise?.type === 'word_order'
                  ? 'رتّب المقاطع المطلوبة في مواضعها ثم اضغط تحقق'
                  : currentExercise?.type === 'match_pairs'
                  ? `طابق الأزواج الأربعة (${toArabicDigits(matchedPairIds.length)}/${toArabicDigits(
                      currentExercise.pairs.length
                    )})`
                  : 'اختر الإجابة (١–٤) ثم اضغط تحقق أو Enter'}
              </p>

              <button
                key="check-btn"
                type="button"
                disabled={!canCheck}
                onClick={handleCheck}
                className={`font-bold px-8 py-3 rounded-xl whitespace-nowrap shrink-0 transition-all ${
                  canCheck
                    ? 'tactile-gold cursor-pointer'
                    : 'bg-[#22253f] text-[#b4bad6]/55 border border-[#989ec2]/20 cursor-not-allowed'
                }`}
              >
                تحقق
              </button>
            </div>
          )}
        </div>
      </footer>
      )}
    </div>
  );
};
