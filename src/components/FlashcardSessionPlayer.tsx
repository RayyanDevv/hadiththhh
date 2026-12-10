import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Flame,
  Keyboard,
  Lightbulb,
  Loader2,
  Lock,
  Mic,
  PauseCircle,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { HADITH_STAGES } from '../data/hadithJibril';
import {
  computeNextFlashcardState,
  DailySessionItem,
  FlashcardCardStep,
  FlashcardRating,
  formatIntervalLabelAr,
  getCardAnchorWords,
  getCardFirstLetterCueLine,
  getFlashcardTierTitle,
  getInitialFlashcardCardStep,
  type SilentConfidenceTelemetry,
} from '../logic/flashcardEngine';
import {
  deterministicShuffle,
  evaluateWordOrderPartialCredit,
  formatHadithText,
  UserProgress,
} from '../logic/lessonEngine';
import { computeHadithMasteryMetrics, toArabicDigits } from '../logic/manuscriptMap';
import { normalizeArabicForTyping } from '../logic/mnemonicEngine';
import {
  buildWeightedWordTimings,
  computeOralSliceCutoffWordCount,
  findActiveWordIndex,
  resolveWordIlluminationState,
  splitArabicWords,
  WordTiming,
} from '../logic/wordTimestamps';
import { playSoundEffect } from '../utils/sound';
import {
  playArabicVoice,
  resumeVoicePlayback,
  stopVoicePlayback,
  VoicePlaybackState,
} from '../utils/voicePlayer';
import { LearningCloudBackdrop } from './LearningCloudBackdrop';

interface FlashcardSessionPlayerProps {
  progress: UserProgress;
  initialItems: DailySessionItem[];
  isExtraPractice?: boolean;
  onRateCard: (
    cardId: string,
    rating: FlashcardRating,
    telemetry?: SilentConfidenceTelemetry
  ) => void;
  onVoiceActivityChange?: (active: boolean) => void;
  onSwitchToFreeVoice: () => void;
  onOpenTypingChallenge?: () => void;
  onExit: () => void;
}

interface TokenChip {
  uid: string;
  text: string;
}

interface WarmupFeedback {
  status: 'correct' | 'wrong';
  explanation: string;
  correctDisplay?: string;
}

const KEY_TO_RATING: Record<string, FlashcardRating> = {
  '1': 'again',
  '2': 'hard',
  '3': 'good',
  '4': 'easy',
  '١': 'again',
  '٢': 'hard',
  '٣': 'good',
  '٤': 'easy',
};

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

const NEW_CARD_STEP_LABELS: { id: FlashcardCardStep; label: string }[] = [
  { id: 'listen', label: 'الاستماع' },
  { id: 'ex1_meaning', label: 'المعنى' },
  { id: 'ex2_fill_blank', label: 'الفراغ' },
  { id: 'ex3_word_order', label: 'الترتيب' },
  { id: 'ex4_spot_bridge', label: 'الربط' },
  { id: 'ex5_mnemonic', label: 'التسميع' },
];

export const FlashcardSessionPlayer: React.FC<FlashcardSessionPlayerProps> = ({
  progress,
  initialItems,
  isExtraPractice = false,
  onRateCard,
  onVoiceActivityChange,
  onSwitchToFreeVoice,
  onOpenTypingChallenge,
  onExit,
}) => {
  const [queue, setQueue] = useState<DailySessionItem[]>(() => initialItems);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [completedUniqueIds, setCompletedUniqueIds] = useState<string[]>([]);
  const [lapsesCount, setLapsesCount] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);
  const [phase, setPhase] = useState<'active' | 'summary'>(() =>
    initialItems.length === 0 ? 'summary' : 'active'
  );

  const currentItem = queue[currentIndex] ?? null;
  const currentDay = Math.max(1, progress.currentDay ?? 1);

  // Per-card progression step (Screen 1 Listen -> Ex1 -> Ex2 -> Ex3 -> Ex4; or Tier 2/3 on Day 2+)
  const [cardStep, setCardStep] = useState<FlashcardCardStep>(() =>
    initialItems[0] ? getInitialFlashcardCardStep(initialItems[0]) : 'listen'
  );
  const [revealed, setRevealed] = useState(false);

  // Warm-up exercise state (Exercises 1–3)
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [orderedSlots, setOrderedSlots] = useState<(TokenChip | null)[]>([]);
  const [lockedSlotMask, setLockedSlotMask] = useState<boolean[]>([]);
  const [misplacedSlotMask, setMisplacedSlotMask] = useState<boolean[]>([]);
  const [partialNudgeActive, setPartialNudgeActive] = useState(false);
  const [partialNudgeUsed, setPartialNudgeUsed] = useState(false);
  const [warmupFeedback, setWarmupFeedback] = useState<WarmupFeedback | null>(null);

  // Voice playback state (used on Listen, Oral Pause-and-Complete & Revealed Check)
  const [voiceState, setVoiceState] = useState<VoicePlaybackState>({
    status: 'idle',
    activeKey: null,
    errorMessage: null,
  });
  const [playbackTimeSec, setPlaybackTimeSec] = useState(0);
  const [playbackDurationSec, setPlaybackDurationSec] = useState(0);
  const [exactWordTimings, setExactWordTimings] = useState<WordTiming[] | null>(null);
  const [maxReachedWordIndex, setMaxReachedWordIndex] = useState(-1);
  const [audioHasFinished, setAudioHasFinished] = useState(false);

  // Oral "Pause-and-Complete" Bridge state
  const [oralBridgeEnabled, setOralBridgeEnabled] = useState(false);
  const [oralPauseTriggered, setOralPauseTriggered] = useState(false);
  const [oralTextRevealed, setOralTextRevealed] = useState(false);

  // Duolingo-style silent confidence & hesitation tracking (zero visible timer)
  const stepStartMsRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : Date.now()
  );
  const hintsUsedRef = useRef<number>(0);
  const mistakesCountRef = useRef<number>(0);
  const recallElapsedMsRef = useRef<number>(0);

  const formatCardText = useCallback(
    (raw: string) => formatHadithText(raw, progress.tashkeelEnabled),
    [progress.tashkeelEnabled]
  );

  const formattedCurrentText = useMemo(
    () => (currentItem ? formatCardText(currentItem.card.text) : ''),
    [currentItem, formatCardText]
  );

  const cardWords = useMemo(
    () => splitArabicWords(formattedCurrentText),
    [formattedCurrentText]
  );
  const cardWordsLengthRef = useRef(cardWords.length);
  cardWordsLengthRef.current = cardWords.length;

  const effectiveWordTimings: WordTiming[] = useMemo(() => {
    if (exactWordTimings && exactWordTimings.length === cardWords.length) {
      return exactWordTimings;
    }
    if (cardWords.length > 0 && playbackDurationSec > 0) {
      return buildWeightedWordTimings(cardWords, playbackDurationSec);
    }
    return [];
  }, [exactWordTimings, cardWords, playbackDurationSec]);

  const activeWordIdx = useMemo(() => {
    if (voiceState.status !== 'playing') return -1;
    return findActiveWordIndex(effectiveWordTimings, playbackTimeSec);
  }, [voiceState.status, effectiveWordTimings, playbackTimeSec]);

  useEffect(() => {
    if (voiceState.status === 'playing' && activeWordIdx > maxReachedWordIndex) {
      setMaxReachedWordIndex(activeWordIdx);
    }
  }, [voiceState.status, activeWordIdx, maxReachedWordIndex]);

  const oralCutoffWordCount = useMemo(
    () => computeOralSliceCutoffWordCount(cardWords.length, 0.38),
    [cardWords.length]
  );

  const stopCardAudio = useCallback(() => {
    stopVoicePlayback();
    setPlaybackTimeSec(0);
    setOralPauseTriggered(false);
    setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
    onVoiceActivityChange?.(false);
  }, [onVoiceActivityChange]);

  const playCardVoice = useCallback(
    async (withOralPause = false) => {
      if (!currentItem || !progress.soundEnabled) return;
      setAudioHasFinished(false);
      setOralPauseTriggered(false);
      setMaxReachedWordIndex(-1);
      setPlaybackTimeSec(0);
      setPlaybackDurationSec(0);
      setExactWordTimings(null);

      await playArabicVoice({
        text: currentItem.card.text,
        keyId: `fc-${currentItem.card.id}`,
        styleMode: 'hadith',
        voiceName: progress.voiceName,
        voiceSource: progress.voiceSource,
        requestTimestamps: true,
        pauseAtRatio: withOralPause ? 0.38 : undefined,
        onPausedAtSlice: () => {
          setOralPauseTriggered(true);
          onVoiceActivityChange?.(false);
        },
        onStateChange: (next) => {
          setVoiceState(next);
          onVoiceActivityChange?.(next.status === 'playing' || next.status === 'loading');
        },
        onTimeUpdate: (curr: number, dur: number) => {
          setPlaybackTimeSec(curr);
          if (dur > 0) setPlaybackDurationSec(dur);
        },
        onTimestampsReady: (timings) => {
          setExactWordTimings(timings);
        },
        onEnded: () => {
          setAudioHasFinished(true);
          setOralPauseTriggered(false);
          setMaxReachedWordIndex(Math.max(0, cardWordsLengthRef.current - 1));
        },
      });
    },
    [
      currentItem,
      progress.soundEnabled,
      progress.voiceName,
      progress.voiceSource,
      onVoiceActivityChange,
    ]
  );

  const playCardVoiceRef = useRef(playCardVoice);
  playCardVoiceRef.current = playCardVoice;

  const clearWarmupInteractions = useCallback((wordOrderSlotCount = 0) => {
    setSelectedOption(null);
    setOrderedSlots(Array(wordOrderSlotCount).fill(null));
    setLockedSlotMask(Array(wordOrderSlotCount).fill(false));
    setMisplacedSlotMask(Array(wordOrderSlotCount).fill(false));
    setPartialNudgeActive(false);
    setPartialNudgeUsed(false);
    setWarmupFeedback(null);
  }, []);

  const resetSilentStepTimer = useCallback(() => {
    stepStartMsRef.current =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
  }, []);

  // Reset per-card state ONLY when switching to a different card index/session phase
  const lastAutoReadKeyRef = useRef<string | null>(null);
  useEffect(() => {
    stopCardAudio();
    setRevealed(false);
    setAudioHasFinished(false);
    setOralTextRevealed(false);
    setOralPauseTriggered(false);
    setMaxReachedWordIndex(-1);
    setPlaybackTimeSec(0);
    setPlaybackDurationSec(0);
    setExactWordTimings(null);

    hintsUsedRef.current = 0;
    mistakesCountRef.current = 0;
    recallElapsedMsRef.current = 0;
    resetSilentStepTimer();

    if (!currentItem || phase !== 'active') {
      clearWarmupInteractions(0);
      setOralBridgeEnabled(false);
      return;
    }

    const initialStep = getInitialFlashcardCardStep(currentItem);
    setCardStep(initialStep);
    setOralBridgeEnabled(initialStep === 'tier2_anchor' && progress.soundEnabled);
    clearWarmupInteractions(currentItem.card.wordOrder.correctTokens.length);

    if (initialStep === 'listen') {
      const autoKey = `${currentIndex}-${currentItem.card.id}`;
      if (
        progress.autoReadVoice &&
        progress.soundEnabled &&
        lastAutoReadKeyRef.current !== autoKey
      ) {
        lastAutoReadKeyRef.current = autoKey;
        const timer = window.setTimeout(() => {
          void playCardVoiceRef.current(false);
        }, 180);
        return () => window.clearTimeout(timer);
      }
    }
    return undefined;
  }, [
    currentIndex,
    currentItem?.card.id,
    phase,
    progress.autoReadVoice,
    progress.soundEnabled,
    stopCardAudio,
    clearWarmupInteractions,
    resetSilentStepTimer,
  ]);

  useEffect(() => {
    return () => {
      stopVoicePlayback();
      onVoiceActivityChange?.(false);
    };
  }, [onVoiceActivityChange]);

  // Shuffled choices for Ex1, Ex2 & Ex4 (Spot-Bridge)
  const ex1Options = useMemo(() => {
    if (!currentItem) return [];
    return deterministicShuffle(
      currentItem.card.comprehension.options,
      `${currentItem.card.id}-ex1-${currentIndex}`
    );
  }, [currentItem, currentIndex]);

  const ex2Options = useMemo(() => {
    if (!currentItem) return [];
    return deterministicShuffle(
      currentItem.card.fillBlank.options,
      `${currentItem.card.id}-ex2-${currentIndex}`
    );
  }, [currentItem, currentIndex]);

  const ex4SpotBridgeOptions = useMemo(() => {
    if (!currentItem) return [];
    return deterministicShuffle(
      currentItem.card.spotBridge.options,
      `${currentItem.card.id}-ex4-${currentIndex}`
    );
  }, [currentItem, currentIndex]);

  const wordBankTokens = useMemo<TokenChip[]>(() => {
    if (!currentItem) return [];
    const tokens = currentItem.card.wordOrder.correctTokens.map((text, idx) => ({
      uid: `${currentItem.card.id}-tok-${idx}`,
      text,
    }));
    return deterministicShuffle(tokens, `${currentItem.card.id}-ex3-${currentIndex}`);
  }, [currentItem, currentIndex]);

  const placedIdsSet = useMemo(
    () => new Set(orderedSlots.filter((t): t is TokenChip => t !== null).map((t) => t.uid)),
    [orderedSlots]
  );

  // Navigation between Easy -> Hard steps inside a new card
  const handleStartPracticeFromListen = useCallback(() => {
    stopCardAudio();
    playSoundEffect('tap', progress.soundEnabled);
    clearWarmupInteractions(currentItem?.card.wordOrder.correctTokens.length ?? 0);
    setCardStep('ex1_meaning');
    resetSilentStepTimer();
  }, [
    stopCardAudio,
    progress.soundEnabled,
    clearWarmupInteractions,
    currentItem,
    resetSilentStepTimer,
  ]);

  const handlePlaceBankToken = (tok: TokenChip) => {
    if (warmupFeedback || placedIdsSet.has(tok.uid)) return;
    const targetIdx = orderedSlots.findIndex((s) => s === null);
    if (targetIdx === -1) return;
    playSoundEffect('tap', progress.soundEnabled);
    setOrderedSlots((prev) => prev.map((item, idx) => (idx === targetIdx ? tok : item)));
    setMisplacedSlotMask((prev) => prev.map((flag, idx) => (idx === targetIdx ? false : flag)));
  };

  const handleRemoveSlotToken = (slotIdx: number) => {
    if (warmupFeedback || lockedSlotMask[slotIdx] || !orderedSlots[slotIdx]) return;
    playSoundEffect('tap', progress.soundEnabled);
    setOrderedSlots((prev) => prev.map((item, idx) => (idx === slotIdx ? null : item)));
    setMisplacedSlotMask((prev) => prev.map((flag, idx) => (idx === slotIdx ? false : flag)));
  };

  const handleClearMisplacedSlots = () => {
    if (warmupFeedback) return;
    playSoundEffect('tap', progress.soundEnabled);
    setOrderedSlots((prev) =>
      prev.map((item, idx) => (lockedSlotMask[idx] ? item : null))
    );
    setMisplacedSlotMask((prev) => prev.map(() => false));
  };

  const canCheckWarmup = useMemo(() => {
    if (!currentItem || warmupFeedback) return false;
    if (
      cardStep === 'ex1_meaning' ||
      cardStep === 'ex2_fill_blank' ||
      cardStep === 'ex4_spot_bridge'
    ) {
      return selectedOption !== null;
    }
    if (cardStep === 'ex3_word_order') {
      return orderedSlots.length > 0 && orderedSlots.every((slot) => slot !== null);
    }
    return false;
  }, [currentItem, warmupFeedback, cardStep, selectedOption, orderedSlots]);

  const handleCheckWarmup = useCallback(() => {
    if (!currentItem || !canCheckWarmup) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const stepElapsedMs = Math.max(0, Math.round(now - stepStartMsRef.current));
    if (stepElapsedMs > 14000) {
      recallElapsedMsRef.current = Math.max(recallElapsedMsRef.current, stepElapsedMs);
    }

    if (cardStep === 'ex1_meaning') {
      const comp = currentItem.card.comprehension;
      const isCorrect = selectedOption === comp.correctAnswer;
      if (!isCorrect) mistakesCountRef.current += 1;
      playSoundEffect(isCorrect ? 'correct' : 'wrong', progress.soundEnabled);
      setWarmupFeedback({
        status: isCorrect ? 'correct' : 'wrong',
        explanation: comp.explanation,
        correctDisplay: isCorrect ? undefined : comp.correctAnswer,
      });
      return;
    }

    if (cardStep === 'ex2_fill_blank') {
      const fb = currentItem.card.fillBlank;
      const isCorrect =
        normalizeArabicForTyping(selectedOption ?? '') ===
        normalizeArabicForTyping(fb.correctAnswer);
      if (!isCorrect) mistakesCountRef.current += 1;
      playSoundEffect(isCorrect ? 'correct' : 'wrong', progress.soundEnabled);
      setWarmupFeedback({
        status: isCorrect ? 'correct' : 'wrong',
        explanation: fb.explanation,
        correctDisplay: isCorrect ? undefined : formatCardText(fb.correctAnswer),
      });
      return;
    }

    if (cardStep === 'ex3_word_order') {
      const wo = currentItem.card.wordOrder;
      const slotTexts = orderedSlots.map((t) => (t ? t.text : null));
      const partial = evaluateWordOrderPartialCredit(wo.correctTokens, slotTexts);
      if (partial.isExact) {
        playSoundEffect('correct', progress.soundEnabled);
        setWarmupFeedback({
          status: 'correct',
          explanation: wo.explanation,
        });
        return;
      }

      if (!partialNudgeUsed && partial.lockedIndices.length > 0) {
        hintsUsedRef.current += 1;
        setLockedSlotMask(
          wo.correctTokens.map((_, i) => partial.lockedIndices.includes(i))
        );
        setMisplacedSlotMask(
          wo.correctTokens.map((_, i) => partial.misplacedIndices.includes(i))
        );
        setPartialNudgeActive(true);
        setPartialNudgeUsed(true);
        playSoundEffect('tap', progress.soundEnabled);
        return;
      }

      mistakesCountRef.current += 1;
      playSoundEffect('wrong', progress.soundEnabled);
      setWarmupFeedback({
        status: 'wrong',
        explanation: wo.explanation,
        correctDisplay: formatCardText(wo.correctTokens.join(' ')),
      });
      return;
    }

    if (cardStep === 'ex4_spot_bridge') {
      const sb = currentItem.card.spotBridge;
      const isCorrect =
        normalizeArabicForTyping(selectedOption ?? '') ===
        normalizeArabicForTyping(sb.correctAnswer);
      if (!isCorrect) mistakesCountRef.current += 1;
      playSoundEffect(isCorrect ? 'correct' : 'wrong', progress.soundEnabled);
      setWarmupFeedback({
        status: isCorrect ? 'correct' : 'wrong',
        explanation: sb.explanation,
        correctDisplay: isCorrect ? undefined : formatCardText(sb.correctAnswer),
      });
    }
  }, [
    currentItem,
    canCheckWarmup,
    cardStep,
    selectedOption,
    orderedSlots,
    partialNudgeUsed,
    progress.soundEnabled,
    formatCardText,
  ]);

  const handleAdvanceWarmupStep = useCallback(() => {
    if (!currentItem || !warmupFeedback) return;
    playSoundEffect('tap', progress.soundEnabled);
    clearWarmupInteractions(currentItem.card.wordOrder.correctTokens.length);
    if (warmupFeedback.status === 'correct') {
      setEarnedXp((prev) => prev + 4);
    }

    if (cardStep === 'ex1_meaning') {
      setCardStep('ex2_fill_blank');
    } else if (cardStep === 'ex2_fill_blank') {
      setCardStep('ex3_word_order');
    } else if (cardStep === 'ex3_word_order') {
      setCardStep('ex4_spot_bridge');
    } else if (cardStep === 'ex4_spot_bridge') {
      setCardStep('ex5_mnemonic');
    }
    resetSilentStepTimer();
  }, [
    currentItem,
    warmupFeedback,
    progress.soundEnabled,
    clearWarmupInteractions,
    cardStep,
    resetSilentStepTimer,
  ]);

  const handleRevealCard = useCallback(() => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const frontElapsed = Math.max(0, Math.round(now - stepStartMsRef.current));
    recallElapsedMsRef.current = Math.max(recallElapsedMsRef.current, frontElapsed);
    stopCardAudio();
    setRevealed(true);
    playSoundEffect('tap', progress.soundEnabled);
  }, [stopCardAudio, progress.soundEnabled]);

  const handleOralRevealAndResume = useCallback(async () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const frontElapsed = Math.max(0, Math.round(now - stepStartMsRef.current));
    recallElapsedMsRef.current = Math.max(recallElapsedMsRef.current, frontElapsed);
    playSoundEffect('tap', progress.soundEnabled);
    setOralTextRevealed(true);
    setOralPauseTriggered(false);

    if (cardStep === 'tier2_anchor') {
      setRevealed(true);
    }

    const resumed = await resumeVoicePlayback();
    if (!resumed && progress.soundEnabled) {
      await playCardVoice(false);
    }
  }, [cardStep, playCardVoice, progress.soundEnabled]);

  const currentTelemetry = useMemo<SilentConfidenceTelemetry | undefined>(() => {
    if (!revealed) return undefined;
    return {
      responseTimeMs: recallElapsedMsRef.current,
      hintsUsed: hintsUsedRef.current,
      mistakesCount: mistakesCountRef.current,
    };
  }, [revealed]);

  const handleRate = useCallback(
    (rating: FlashcardRating) => {
      if (!currentItem || !revealed) return;
      stopCardAudio();

      const telemetrySnapshot: SilentConfidenceTelemetry = {
        responseTimeMs: recallElapsedMsRef.current,
        hintsUsed: hintsUsedRef.current,
        mistakesCount: mistakesCountRef.current,
      };

      const xpMap: Record<FlashcardRating, number> = {
        again: 2,
        hard: 8,
        good: 12,
        easy: 18,
      };
      setEarnedXp((prev) => prev + xpMap[rating]);
      onRateCard(currentItem.card.id, rating, telemetrySnapshot);

      if (rating === 'again') {
        setLapsesCount((prev) => prev + 1);
        playSoundEffect('wrong', progress.soundEnabled);

        const nextTier = Math.max(1, currentItem.tier - 1) as 1 | 2 | 3;
        const requeuedItem: DailySessionItem = {
          ...currentItem,
          tier: nextTier,
          isNew: false,
          isDueReview: false,
        };

        setQueue((prevQueue) => {
          const copy = [...prevQueue];
          const insertAt = Math.min(copy.length, currentIndex + 3);
          copy.splice(insertAt, 0, requeuedItem);
          return copy;
        });
        setCurrentIndex((prev) => prev + 1);
        return;
      }

      playSoundEffect(rating === 'hard' ? 'tap' : 'correct', progress.soundEnabled);
      setCompletedUniqueIds((prev) =>
        prev.includes(currentItem.card.id) ? prev : [...prev, currentItem.card.id]
      );

      if (currentIndex + 1 >= queue.length) {
        setPhase('summary');
      } else {
        setCurrentIndex((prev) => prev + 1);
      }
    },
    [
      currentItem,
      revealed,
      stopCardAudio,
      onRateCard,
      progress.soundEnabled,
      currentIndex,
      queue.length,
    ]
  );

  // Keyboard shortcuts: 1-4 selects choice or rates card; Enter checks/advances; Space reveals flashcard
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase !== 'active' || !currentItem) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const isWarmupMcq =
        cardStep === 'ex1_meaning' ||
        cardStep === 'ex2_fill_blank' ||
        cardStep === 'ex4_spot_bridge';
      const isFlashcardStep =
        cardStep === 'ex5_mnemonic' ||
        cardStep === 'tier2_anchor' ||
        cardStep === 'tier3_blind';

      if (isWarmupMcq && !warmupFeedback) {
        const choiceIdx = KEY_TO_CHOICE_INDEX[e.key];
        if (choiceIdx !== undefined) {
          const list =
            cardStep === 'ex1_meaning'
              ? ex1Options
              : cardStep === 'ex2_fill_blank'
              ? ex2Options
              : ex4SpotBridgeOptions;
          const chosen = list[choiceIdx];
          if (chosen) {
            e.preventDefault();
            playSoundEffect('tap', progress.soundEnabled);
            setSelectedOption(chosen);
          }
          return;
        }
      }

      if (e.key === 'Enter') {
        if (target?.closest('button[type="button"]')) return;
        if (cardStep === 'listen') {
          e.preventDefault();
          handleStartPracticeFromListen();
        } else if (warmupFeedback) {
          e.preventDefault();
          handleAdvanceWarmupStep();
        } else if (canCheckWarmup) {
          e.preventDefault();
          handleCheckWarmup();
        } else if (isFlashcardStep && !revealed) {
          e.preventDefault();
          handleRevealCard();
        }
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        if (cardStep === 'listen') {
          e.preventDefault();
          handleStartPracticeFromListen();
          return;
        }
        if (isFlashcardStep && !revealed) {
          e.preventDefault();
          handleRevealCard();
          return;
        }
      }

      if (isFlashcardStep && revealed) {
        const mapped = KEY_TO_RATING[e.key];
        if (mapped) {
          e.preventDefault();
          handleRate(mapped);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    currentItem,
    cardStep,
    warmupFeedback,
    ex1Options,
    ex2Options,
    ex4SpotBridgeOptions,
    canCheckWarmup,
    revealed,
    progress.soundEnabled,
    handleStartPracticeFromListen,
    handleCheckWarmup,
    handleAdvanceWarmupStep,
    handleRevealCard,
    handleRate,
  ]);

  const masteryAfter = useMemo(
    () => computeHadithMasteryMetrics(progress, HADITH_STAGES),
    [progress]
  );

  const currentSnapshot = currentItem
    ? progress.flashcardStates?.[currentItem.card.id] ?? currentItem.progressSnapshot ?? undefined
    : undefined;

  const ratingPreviews = useMemo(() => {
    if (!currentItem) return null;
    const ratings: FlashcardRating[] = ['again', 'hard', 'good', 'easy'];
    return ratings.map((r) => {
      const simulated = computeNextFlashcardState(
        currentSnapshot,
        currentItem.card.id,
        r,
        currentDay,
        currentTelemetry
      );
      return {
        rating: r,
        intervalLabel: formatIntervalLabelAr(simulated.intervalDays, r),
      };
    });
  }, [currentItem, currentSnapshot, currentDay, currentTelemetry]);

  const totalUniqueCards = useMemo(() => {
    const ids = new Set(queue.map((q) => q.card.id));
    return Math.max(1, ids.size);
  }, [queue]);

  const progressRatio = Math.min(
    100,
    Math.round((completedUniqueIds.length / totalUniqueCards) * 100)
  );

  if (phase === 'summary') {
    return (
      <div className="relative min-h-[100dvh] bg-[#14172b] text-[#faeccb] flex flex-col">
        <LearningCloudBackdrop />
        <main
          data-testid="flashcard-session-summary"
          className="relative z-10 flex-1 flex items-center justify-center px-4 py-8"
        >
          <div className="max-w-lg w-full rounded-2xl border border-[#f2b857]/45 bg-[#171a30]/95 p-6 sm:p-8 text-center space-y-6 shadow-[0_24px_70px_rgba(6,8,18,0.85),inset_0_0_40px_rgba(242,184,87,0.08)]">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-b from-[#ffe496] to-[#d88928] text-[#151018] flex items-center justify-center shadow-[0_0_26px_rgba(242,184,87,0.45)]">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#f2b857]">
                حديث جبريل عليه السلام · اليوم {toArabicDigits(currentDay)}
              </p>
              <h1 className="font-hadith text-2xl sm:text-3xl font-bold text-[#faeccb]">
                {initialItems.length === 0
                  ? 'لا توجد بطاقات مستحقة الآن'
                  : isExtraPractice
                  ? 'اكتملت المراجعة الإضافية'
                  : 'اكتملت جلسة الحفظ اليومية!'}
              </h1>
              <p className="text-xs sm:text-sm text-[#b4bad6] leading-relaxed">
                أنجزت{' '}
                <span className="text-[#ffe496] font-bold tabular-nums">
                  {toArabicDigits(completedUniqueIds.length)}
                </span>{' '}
                مقاطع بتدرّج متكامل من الاستماع إلى التسميع، واكتسبت{' '}
                <span className="text-[#ffe496] font-bold tabular-nums">
                  +{toArabicDigits(earnedXp)}
                </span>{' '}
                نقطة.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 py-3.5 px-3 rounded-xl border border-[#f2b857]/20 bg-[#121528]/85 tabular-nums">
              <div>
                <div className="text-[11px] text-[#989ec2]">الدقة</div>
                <div className="text-base sm:text-lg font-bold text-[#faeccb]">
                  {toArabicDigits(masteryAfter.accuracyPct)}٪
                </div>
              </div>
              <div className="border-x border-[#f2b857]/15">
                <div className="text-[11px] text-[#989ec2]">الرسوخ</div>
                <div className="text-base sm:text-lg font-bold text-[#faeccb]">
                  {toArabicDigits(masteryAfter.retentionPct)}٪
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#f2b857] font-semibold">الإتقان</div>
                <div className="text-base sm:text-lg font-bold text-[#ffe496]">
                  {toArabicDigits(masteryAfter.masteryPct)}٪
                </div>
              </div>
            </div>

            {lapsesCount > 0 && (
              <p className="text-xs text-[#b4bad6] tabular-nums">
                تم تثبيت {toArabicDigits(lapsesCount)} إعادة مراجعة داخل الجلسة بنجاح.
              </p>
            )}

            <button
              type="button"
              data-testid="flashcard-summary-back-btn"
              onClick={onExit}
              className="tactile-gold w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer"
            >
              العودة لمسار الأحاديث
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (!currentItem) return null;

  const tierInfo = getFlashcardTierTitle(currentItem.tier);
  const cueWords = getCardFirstLetterCueLine(currentItem.card, progress.tashkeelEnabled);
  const anchorText = getCardAnchorWords(currentItem.card, formatCardText);
  const isVoiceLoading = voiceState.status === 'loading';
  const isVoicePlaying = voiceState.status === 'playing';
  const isVoicePaused = voiceState.status === 'paused' || oralPauseTriggered;
  const showNewCardStepper =
    cardStep === 'listen' ||
    cardStep === 'ex1_meaning' ||
    cardStep === 'ex2_fill_blank' ||
    cardStep === 'ex3_word_order' ||
    cardStep === 'ex4_spot_bridge' ||
    cardStep === 'ex5_mnemonic';
  const activeStepIdx = NEW_CARD_STEP_LABELS.findIndex((s) => s.id === cardStep);

  return (
    <div
      data-testid="flashcard-session-view"
      className="relative min-h-[100dvh] bg-[#14172b] text-[#faeccb] flex flex-col"
    >
      <LearningCloudBackdrop />

      {/* Minimal Calm Session Header */}
      <header className="relative z-20 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-4 pb-2 flex items-center justify-between gap-4">
        <button
          type="button"
          data-testid="flashcard-exit-btn"
          aria-label="إغلاق الجلسة والعودة إلى المسار"
          onClick={() => {
            stopCardAudio();
            onExit();
          }}
          className="w-9 h-9 rounded-xl border border-[#f2b857]/20 hover:border-[#f2b857]/60 bg-[#181b30]/90 text-[#b4bad6] hover:text-[#faeccb] flex items-center justify-center cursor-pointer transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Quiet Progress Bar */}
        <div className="flex-1 max-w-md">
          <div
            role="progressbar"
            aria-valuenow={progressRatio}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 rounded-full bg-[#121528] border border-[#f2b857]/20 overflow-hidden"
          >
            <div
              className="h-full bg-gradient-to-l from-[#ffe496] to-[#d88928] transition-all duration-300"
              style={{ width: `${progressRatio}%` }}
            />
          </div>
        </div>

        <div className="text-xs font-semibold text-[#b4bad6] tabular-nums whitespace-nowrap shrink-0 flex items-center gap-2">
          <Flame className="w-3.5 h-3.5 text-[#f2b857]" />
          <span>
            مقطع {toArabicDigits(Math.min(completedUniqueIds.length + 1, totalUniqueCards))} /{' '}
            {toArabicDigits(totalUniqueCards)}
          </span>
        </div>
      </header>

      {/* Main Session Stage */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-4">
        <div className="max-w-2xl w-full space-y-5">
          <article
            data-testid="flashcard-card"
            data-card-id={currentItem.card.id}
            data-card-tier={currentItem.tier}
            data-card-step={cardStep}
            data-card-revealed={revealed ? 'true' : 'false'}
            className="rounded-2xl border border-[#f2b857]/35 bg-gradient-to-b from-[#181c34]/96 to-[#14172b]/96 p-5 sm:p-8 shadow-[0_24px_64px_rgba(6,8,18,0.82),inset_0_0_36px_rgba(242,184,87,0.06)] space-y-5"
          >
            {/* Card Metadata Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#f2b857]/15">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#f2b857]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span data-testid="flashcard-tier-badge">
                  {currentItem.isDueReview && currentItem.tier >= 2
                    ? tierInfo.badge
                    : currentItem.isNew
                    ? `مقطع ${toArabicDigits(currentItem.card.order)} · ${currentItem.card.topicCue}`
                    : tierInfo.badge}
                </span>
              </div>

              <span className="text-xs text-[#989ec2] tabular-nums">
                مقطع {toArabicDigits(currentItem.card.order)} · اليوم{' '}
                {toArabicDigits(currentDay)}
              </span>
            </div>

            {/* Subtle 5-Step Warm-up Trail for Tier 1 New Cards */}
            {showNewCardStepper && activeStepIdx >= 0 && (
              <div
                data-testid="new-card-step-trail"
                className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs"
              >
                {NEW_CARD_STEP_LABELS.map((stepMeta, idx) => {
                  const isDone = idx < activeStepIdx || (idx === activeStepIdx && revealed);
                  const isCurrent = idx === activeStepIdx && !revealed;
                  return (
                    <div
                      key={stepMeta.id}
                      className={`flex-1 flex flex-col items-center gap-1 ${
                        isCurrent
                          ? 'text-[#ffe496] font-bold'
                          : isDone
                          ? 'text-[#f2b857]'
                          : 'text-[#8990b5]'
                      }`}
                    >
                      <div
                        className={`w-full h-1 rounded-full transition-colors ${
                          isDone
                            ? 'bg-[#f2b857]'
                            : isCurrent
                            ? 'bg-[#ffe496] shadow-[0_0_8px_rgba(255,228,150,0.65)]'
                            : 'bg-[#252a48]'
                        }`}
                      />
                      <span>{stepMeta.label}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ==================== SCREEN 1: LISTEN & GOLDEN READ FIRST (PLUS OPTIONAL ORAL BRIDGE) ==================== */}
            {cardStep === 'listen' && !revealed && (
              <div data-testid="flashcard-step-listen" className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-[#faeccb]">
                      {oralBridgeEnabled ? 'تحدي التسميع الصوتي: أكمل بصوتك' : 'استمع واقرأ المقطع بتركيز'}
                    </h2>
                    <p className="text-xs text-[#b4bad6]">
                      {oralBridgeEnabled
                        ? 'يُتلى أول المقطع ويُضاء، ثم يتوقف الصوت لتكمل الباقي غيباً من الذاكرة.'
                        : 'تُضاء كل كلمة بالذهب الخالص مع تلاوتها قبل بدء التمارين.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {progress.soundEnabled && (
                      <button
                        type="button"
                        data-testid="toggle-oral-bridge-btn"
                        onClick={() => {
                          stopCardAudio();
                          const next = !oralBridgeEnabled;
                          setOralBridgeEnabled(next);
                          setOralTextRevealed(false);
                          setAudioHasFinished(false);
                          setMaxReachedWordIndex(-1);
                          if (next) {
                            void playCardVoice(true);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          oralBridgeEnabled
                            ? 'bg-[#f2b857]/18 border-[#ffe496]/65 text-[#ffe496]'
                            : 'bg-[#171b33] border-[#f2b857]/25 text-[#b4bad6] hover:text-[#faeccb]'
                        }`}
                      >
                        <Mic className="w-3.5 h-3.5" />
                        <span>أكمل بصوتك</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="flashcard-audio-btn"
                      disabled={isVoiceLoading || !progress.soundEnabled}
                      onClick={() => {
                        if (isVoicePlaying) {
                          stopCardAudio();
                        } else {
                          setOralTextRevealed(false);
                          void playCardVoice(oralBridgeEnabled);
                        }
                      }}
                      className={`px-3.5 py-2 rounded-full text-xs font-semibold border inline-flex items-center gap-2 cursor-pointer transition-colors shrink-0 ${
                        isVoicePlaying
                          ? 'bg-[#212543] border-[#f2b857]/55 text-[#ffe496]'
                          : 'bg-[#1a1e38] border-[#f2b857]/30 text-[#faeccb] hover:border-[#f2b857]/70'
                      }`}
                    >
                      {isVoiceLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f2b857]" />
                      ) : isVoicePlaying ? (
                        <Square className="w-3 h-3 fill-current text-[#ffe496]" />
                      ) : audioHasFinished ? (
                        <RotateCcw className="w-3.5 h-3.5 text-[#f2b857]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#f2b857]" />
                      )}
                      <span>
                        {isVoiceLoading
                          ? 'جاري التحميل...'
                          : isVoicePlaying
                          ? 'إيقاف الصوت'
                          : audioHasFinished
                          ? 'أعد الاستماع'
                          : oralBridgeEnabled
                          ? 'استمع لبداية المقطع'
                          : 'استمع للمقطع'}
                      </span>
                    </button>
                  </div>
                </div>

                {voiceState.errorMessage && (
                  <div className="text-xs text-[#f2c8b8] bg-[#2d1a22] border border-[#c96a63]/50 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span>{voiceState.errorMessage}</span>
                    {progress.voiceSource === 'gemini' && (
                      <button
                        type="button"
                        onClick={onSwitchToFreeVoice}
                        className="underline font-bold text-[#ffe496] cursor-pointer"
                      >
                        استخدم الصوت المجاني
                      </button>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-[#f2b857]/24 bg-[#121528]/90 p-5 sm:p-7 space-y-4">
                  <p
                    data-testid="tier1-hadith-prose"
                    data-reading-completed={audioHasFinished ? 'true' : 'false'}
                    className="font-hadith text-2xl sm:text-[1.7rem] leading-[2.3] text-right"
                  >
                    {cardWords.map((word, idx) => {
                      const isConcealedInOral =
                        oralBridgeEnabled && !oralTextRevealed && idx >= oralCutoffWordCount;
                      const state = resolveWordIlluminationState({
                        wordIndex: idx,
                        isPlaying: isVoicePlaying,
                        activeWordIndex: activeWordIdx,
                        maxReachedWordIndex,
                        isCompleted: audioHasFinished,
                      });
                      const cls =
                        state === 'active'
                          ? 'hadith-word-active'
                          : state === 'read'
                          ? 'hadith-word-read'
                          : 'hadith-word-unread';
                      return (
                        <React.Fragment key={`${idx}-${word}`}>
                          {idx > 0 ? ' ' : ''}
                          <span
                            data-word-idx={idx}
                            data-illumination={isConcealedInOral ? 'masked' : state}
                            className={`hadith-word ${
                              isConcealedInOral
                                ? 'text-[#989ec2]/25 blur-[4px] select-none transition-all duration-300'
                                : cls
                            }`}
                          >
                            {word}
                          </span>
                        </React.Fragment>
                      );
                    })}
                  </p>

                  {oralBridgeEnabled && !oralTextRevealed && (
                    <div
                      data-testid="oral-pause-prompt"
                      className="rounded-xl border border-[#f2b857]/40 bg-[#1a1d36]/95 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#ffe496] font-semibold">
                        <PauseCircle className="w-5 h-5 text-[#f2b857] shrink-0" />
                        <span>
                          {isVoicePaused
                            ? 'دورك الآن: أكمل المقطع بصوتك من الذاكرة'
                            : 'استمع لمطلع المقطع ثم أكمل الباقي بصوتك'}
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid="oral-reveal-resume-btn"
                        onClick={() => void handleOralRevealAndResume()}
                        className="tactile-gold px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer shrink-0"
                      >
                        أظهر وأكمل التلاوة
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="tier1-start-practice-btn"
                  data-hover-sound="start"
                  onClick={handleStartPracticeFromListen}
                  className="tactile-gold w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <span>ابدأ التدرّب ←</span>
                </button>
              </div>
            )}

            {/* ==================== EXERCISE 1: VERY EASY MEANING WARM-UP ==================== */}
            {cardStep === 'ex1_meaning' && (
              <div data-testid="flashcard-step-ex1" className="space-y-5">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-[#f2b857]">
                    التمرين ١ · فهم المعنى العام
                  </span>
                  <h2 className="text-lg sm:text-xl font-bold text-[#faeccb]">
                    {currentItem.card.comprehension.instruction}
                  </h2>
                </div>

                <div className="space-y-2.5" data-testid="ex1-comprehension-options">
                  {ex1Options.map((option, idx) => {
                    const isSelected = selectedOption === option;
                    const isCorrectOption =
                      warmupFeedback && option === currentItem.card.comprehension.correctAnswer;
                    const isWrongSelected =
                      warmupFeedback && isSelected && warmupFeedback.status === 'wrong';
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={Boolean(warmupFeedback)}
                        onClick={() => {
                          playSoundEffect('tap', progress.soundEnabled);
                          setSelectedOption(option);
                        }}
                        className={`tactile-twilight w-full text-right p-4 rounded-xl border-2 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          isCorrectOption
                            ? 'bg-emerald-950/45 border-emerald-400/70 text-emerald-100'
                            : isWrongSelected
                            ? 'bg-[#2d1a22] border-[#c96a63] text-[#f5d5ce]'
                            : isSelected
                            ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb]'
                            : 'bg-[#121528]/85 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55'
                        }`}
                      >
                        <span className="text-base sm:text-lg font-medium">{option}</span>
                        <span className="w-7 h-7 rounded-lg bg-[#181b30] border border-[#f2b857]/25 text-[#f2b857] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {toArabicDigits(idx + 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ==================== EXERCISE 2: INTERACTIVE INLINE FILL-IN-THE-BLANK ==================== */}
            {cardStep === 'ex2_fill_blank' && (
              <div data-testid="flashcard-step-ex2" className="space-y-5">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-[#f2b857]">
                    التمرين ٢ · إكمال اللفظ النبوي
                  </span>
                  <h2 className="text-lg sm:text-xl font-bold text-[#faeccb]">
                    {currentItem.card.fillBlank.instruction}
                  </h2>
                </div>

                <div className="rounded-xl border border-[#f2b857]/28 bg-[#121528]/90 p-5 sm:p-6">
                  <p className="font-hadith text-xl sm:text-2xl leading-[2.25] text-[#faeccb]">
                    {formatCardText(currentItem.card.fillBlank.beforeBlank)}{' '}
                    <span
                      data-testid="inline-hadith-blank"
                      className={`inline align-baseline px-2.5 pb-0.5 mx-1 border-b-2 transition-colors duration-150 ${
                        warmupFeedback
                          ? warmupFeedback.status === 'correct'
                            ? 'border-emerald-400 text-emerald-300 bg-emerald-400/10 rounded-t-md font-bold'
                            : 'border-[#c96a63] text-[#f5d5ce] bg-[#2d1a22]/85 rounded-t-md font-bold'
                          : selectedOption
                          ? 'border-[#ffe496] text-[#ffe496] bg-[#f2b857]/15 rounded-t-md font-bold shadow-[0_2px_12px_rgba(242,184,87,0.2)]'
                          : 'border-[#f2b857]/80 text-[#f2b857]/75'
                      }`}
                    >
                      {selectedOption
                        ? formatCardText(selectedOption)
                        : '\u00A0\u00A0........\u00A0\u00A0'}
                    </span>{' '}
                    {formatCardText(currentItem.card.fillBlank.afterBlank)}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="ex2-fill-options">
                  {ex2Options.map((option, idx) => {
                    const isSelected = selectedOption === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={Boolean(warmupFeedback)}
                        onClick={() => {
                          playSoundEffect('tap', progress.soundEnabled);
                          setSelectedOption(option);
                        }}
                        className={`tactile-twilight text-right p-4 rounded-xl border-2 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb]'
                            : 'bg-[#121528]/85 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55'
                        }`}
                      >
                        <span className="font-hadith text-lg sm:text-xl leading-relaxed">
                          {formatCardText(option)}
                        </span>
                        <span className="w-7 h-7 rounded-lg bg-[#181b30] border border-[#f2b857]/25 text-[#f2b857] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {toArabicDigits(idx + 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ==================== EXERCISE 3: GUIDED 3-4 CHUNK SENTENCE ORDERING ==================== */}
            {cardStep === 'ex3_word_order' && (
              <div data-testid="flashcard-step-ex3" className="space-y-4">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-[#f2b857]">
                    التمرين ٣ · ترتيب العبارات ({toArabicDigits(wordBankTokens.length)} أجزاء)
                  </span>
                  <h2 className="text-lg sm:text-xl font-bold text-[#faeccb]">
                    {currentItem.card.wordOrder.instruction}
                  </h2>
                </div>

                {currentItem.card.wordOrder.contextPrompt && (
                  <div className="rounded-xl border border-[#f2b857]/20 bg-[#121528]/80 px-4 py-3">
                    <p className="font-hadith text-lg sm:text-xl text-[#faeccb]/90">
                      {formatCardText(currentItem.card.wordOrder.contextPrompt)}
                    </p>
                  </div>
                )}

                {/* Slot Assembly Tray */}
                <div
                  data-testid="word-order-tray"
                  className="rounded-xl border-2 border-[#f2b857]/30 bg-[#121528]/90 p-4 space-y-3"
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
                            className="min-w-[7rem] h-11 px-3 rounded-xl border border-dashed border-[#989ec2]/30 bg-[#161a30]/75 inline-flex items-center justify-center text-xs text-[#989ec2]/75"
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
                          disabled={Boolean(warmupFeedback) || isLocked}
                          onClick={() => handleRemoveSlotToken(slotIdx)}
                          className={`font-hadith text-lg sm:text-xl px-3.5 py-2 rounded-xl border inline-flex items-center gap-2 transition-colors ${
                            isLocked
                              ? 'bg-[#f2b857]/20 border-[#f2b857] text-[#ffe28a] cursor-default shadow-[0_0_12px_rgba(242,184,87,0.2)]'
                              : isMisplaced
                              ? 'tactile-twilight bg-[#2d1a22] border-[#c96a63] text-[#f5d5ce] cursor-pointer hover:bg-[#3a222c]'
                              : 'tactile-twilight bg-[#f2b857]/15 border-[#f2b857]/60 text-[#faeccb] cursor-pointer hover:bg-[#f2b857]/25'
                          }`}
                        >
                          {isLocked && <Lock className="w-3.5 h-3.5 text-[#f2b857] shrink-0" />}
                          <span>{formatCardText(tok.text)}</span>
                        </button>
                      );
                    })}
                  </div>

                  {partialNudgeActive && !warmupFeedback && (
                    <div
                      data-testid="partial-credit-hint"
                      className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f2b857]/15 text-xs sm:text-sm"
                    >
                      <span className="text-[#f2b857] inline-flex items-center gap-1.5">
                        <Lightbulb className="w-4 h-4 shrink-0" />
                        <span>ثبّتنا لك المواضع الصحيحة بالذهب — بدّل الموضعين المتبقّيين فقط.</span>
                      </span>
                      {misplacedSlotMask.some(Boolean) && (
                        <button
                          type="button"
                          onClick={handleClearMisplacedSlots}
                          className="text-xs font-semibold text-[#f5d5ce] bg-[#2d1a22] border border-[#c96a63]/55 px-3 py-1 rounded-lg hover:bg-[#3a222c] cursor-pointer"
                        >
                          أفرغ غير المتطابق
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Bank of 3-4 Natural Arabic Phrase Chunks (zero distractors) */}
                <div
                  data-testid="ex3-word-bank"
                  className="flex flex-wrap items-center justify-center gap-2.5 pt-1"
                >
                  {wordBankTokens.map((tok) => {
                    const isUsed = placedIdsSet.has(tok.uid);
                    return (
                      <button
                        key={tok.uid}
                        type="button"
                        disabled={isUsed || Boolean(warmupFeedback)}
                        onClick={() => handlePlaceBankToken(tok)}
                        className={`font-hadith text-lg sm:text-xl px-3.5 py-2 rounded-xl border ${
                          isUsed
                            ? 'bg-[#181b30]/60 border-dashed border-[#989ec2]/20 cursor-default'
                            : 'tactile-twilight bg-[#202442]/95 border-[#f2b857]/25 text-[#faeccb] hover:border-[#f2b857] cursor-pointer'
                        }`}
                      >
                        <span className={isUsed ? 'invisible' : ''}>{formatCardText(tok.text)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ==================== EXERCISE 4: TARTEEL SPOT-BRIDGE ("WHAT COMES NEXT?") ==================== */}
            {cardStep === 'ex4_spot_bridge' && (
              <div data-testid="flashcard-step-ex4-spot-bridge" className="space-y-5">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-[#f2b857]">
                    التمرين ٤ · جسر الاستذكار (الربط المتصل)
                  </span>
                  <h2 className="text-lg sm:text-xl font-bold text-[#faeccb]">
                    {currentItem.card.spotBridge.instruction}
                  </h2>
                </div>

                <div className="rounded-xl border border-[#ffe496]/35 bg-[#121528]/92 p-5 sm:p-6 text-center space-y-2">
                  <p className="text-xs text-[#989ec2]">موضع الانطلاق من المقطع:</p>
                  <p
                    data-testid="spot-bridge-anchor-clause"
                    className="font-hadith text-xl sm:text-2xl text-[#ffe496] leading-relaxed"
                  >
                    «{formatCardText(currentItem.card.spotBridge.anchorClause)}»
                  </p>
                </div>

                <div
                  className="grid grid-cols-1 gap-2.5"
                  data-testid="ex4-spot-bridge-options"
                >
                  {ex4SpotBridgeOptions.map((option, idx) => {
                    const isSelected = selectedOption === option;
                    const isCorrectOption =
                      warmupFeedback &&
                      normalizeArabicForTyping(option) ===
                        normalizeArabicForTyping(currentItem.card.spotBridge.correctAnswer);
                    const isWrongSelected =
                      warmupFeedback && isSelected && warmupFeedback.status === 'wrong';

                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={Boolean(warmupFeedback)}
                        onClick={() => {
                          playSoundEffect('tap', progress.soundEnabled);
                          setSelectedOption(option);
                        }}
                        className={`tactile-twilight w-full text-right p-4 rounded-xl border-2 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          isCorrectOption
                            ? 'bg-emerald-950/45 border-emerald-400/70 text-emerald-100'
                            : isWrongSelected
                            ? 'bg-[#2d1a22] border-[#c96a63] text-[#f5d5ce]'
                            : isSelected
                            ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb]'
                            : 'bg-[#121528]/85 border-[#f2b857]/20 text-[#faeccb] hover:border-[#f2b857]/55'
                        }`}
                      >
                        <span className="font-hadith text-lg sm:text-xl leading-relaxed">
                          {formatCardText(option)}
                        </span>
                        <span className="w-7 h-7 rounded-lg bg-[#181b30] border border-[#f2b857]/25 text-[#f2b857] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {toArabicDigits(idx + 1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Warm-up Check / Coaching Banner / Continue Footer (Exercises 1-4) */}
            {(cardStep === 'ex1_meaning' ||
              cardStep === 'ex2_fill_blank' ||
              cardStep === 'ex3_word_order' ||
              cardStep === 'ex4_spot_bridge') && (
              <div className="pt-2 space-y-3">
                {warmupFeedback ? (
                  <div
                    data-testid="warmup-feedback-banner"
                    className={`rounded-xl border p-4 space-y-3 ${
                      warmupFeedback.status === 'correct'
                        ? 'bg-[#152824]/90 border-emerald-400/45 text-emerald-100'
                        : 'bg-[#2d1a22]/95 border-[#c96a63] text-[#f5d5ce]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {warmupFeedback.status === 'correct' ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Lightbulb className="w-5 h-5 text-[#e59d95] shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-1 text-xs sm:text-sm">
                        <div className="font-bold">
                          {warmupFeedback.status === 'correct'
                            ? 'أحسنت! إجابة دقيقة'
                            : 'توجيه لطيف للتثبيت:'}
                        </div>
                        {warmupFeedback.correctDisplay && (
                          <div className="font-hadith text-base sm:text-lg text-[#ffe496]">
                            الصواب: {warmupFeedback.correctDisplay}
                          </div>
                        )}
                        <p className="leading-relaxed opacity-90">
                          {formatCardText(warmupFeedback.explanation)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="warmup-continue-btn"
                      onClick={handleAdvanceWarmupStep}
                      className="tactile-gold w-full px-6 py-3 rounded-xl font-bold text-sm sm:text-base cursor-pointer"
                    >
                      التالي ←
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="warmup-check-btn"
                    disabled={!canCheckWarmup}
                    onClick={handleCheckWarmup}
                    className={`w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base transition-all ${
                      canCheckWarmup
                        ? 'tactile-gold cursor-pointer'
                        : 'bg-[#202442] border border-[#989ec2]/20 text-[#8990b5] cursor-not-allowed'
                    }`}
                  >
                    تحقق
                  </button>
                )}
              </div>
            )}

            {/* ==================== EXERCISE 5 & TIER 2/3 FLASHCARD FRONT ==================== */}
            {!revealed &&
              (cardStep === 'ex5_mnemonic' ||
                cardStep === 'tier2_anchor' ||
                cardStep === 'tier3_blind') && (
                <div className="space-y-5">
                  {cardStep === 'ex5_mnemonic' && (
                    <div
                      data-testid="flashcard-step-ex5-mnemonic"
                      className="rounded-xl border border-[#f2b857]/28 bg-[#121528]/92 p-5 sm:p-7 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#f2b857]">
                          التمرين ٥ · استظهر المقطع برموز البداية
                        </span>
                        {currentItem.isNew && (
                          <button
                            type="button"
                            onClick={() => {
                              hintsUsedRef.current += 1;
                              setCardStep('listen');
                            }}
                            className="text-xs text-[#b4bad6] hover:text-[#ffe496] underline cursor-pointer"
                          >
                            مراجعة القراءة والصوت
                          </button>
                        )}
                      </div>

                      {/* Clean flowing RTL Arabic calligraphy — NO separate square box per word */}
                      <p
                        data-testid="tier1-first-letter-cues"
                        className="font-hadith text-2xl sm:text-[1.75rem] leading-[2.45] text-right text-[#faeccb]"
                      >
                        {cueWords.map((stub, i) => (
                          <React.Fragment key={i}>
                            {i > 0 ? ' ' : ''}
                            <span className="border-b border-dotted border-[#f2b857]/45 pb-0.5 text-[#ffe496]">
                              {stub}
                            </span>
                          </React.Fragment>
                        ))}
                      </p>

                      <p className="text-xs text-[#989ec2]">
                        اسرد المقطع بصوتك متصلاً اعتماداً على الحروف الأولى، ثم اكشف النص للتحقق.
                      </p>
                    </div>
                  )}

                  {cardStep === 'tier2_anchor' && (
                    <div
                      data-testid="flashcard-tier2-anchor"
                      className="rounded-xl border border-[#f2b857]/32 bg-[#121528]/92 p-6 sm:p-8 space-y-4 text-center"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-[#f2b857]">
                          مراجعة التثبيت · كلمتا البداية + أكمل بصوتك
                        </div>
                        {progress.soundEnabled && (
                          <button
                            type="button"
                            data-testid="tier2-oral-play-btn"
                            disabled={isVoiceLoading}
                            onClick={() => {
                              if (isVoicePlaying) {
                                stopCardAudio();
                              } else {
                                setOralBridgeEnabled(true);
                                void playCardVoice(true);
                              }
                            }}
                            className="px-3 py-1 rounded-full text-xs font-semibold border border-[#f2b857]/35 bg-[#1b203a] hover:border-[#ffe496] text-[#ffe496] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {isVoiceLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isVoicePlaying ? (
                              <Square className="w-3 h-3 fill-current" />
                            ) : (
                              <Mic className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isVoicePlaying ? 'إيقاف' : 'تلاوة أول المقطع (أكمل بصوتك)'}
                            </span>
                          </button>
                        )}
                      </div>

                      <h2 className="text-sm text-[#b4bad6] font-semibold">
                        {currentItem.card.topicCue}
                      </h2>

                      {isVoicePlaying || isVoicePaused ? (
                        <p className="font-hadith text-xl sm:text-2xl leading-[2.25] text-right">
                          {cardWords.slice(0, oralCutoffWordCount).map((word, idx) => {
                            const st = resolveWordIlluminationState({
                              wordIndex: idx,
                              isPlaying: isVoicePlaying,
                              activeWordIndex: activeWordIdx,
                              maxReachedWordIndex,
                              isCompleted: false,
                            });
                            const cls =
                              st === 'active'
                                ? 'hadith-word-active'
                                : st === 'read'
                                ? 'hadith-word-read'
                                : 'hadith-word-unread';
                            return (
                              <React.Fragment key={idx}>
                                {idx > 0 ? ' ' : ''}
                                <span className={`hadith-word ${cls}`}>{word}</span>
                              </React.Fragment>
                            );
                          })}{' '}
                          <span className="text-[#989ec2]/55 tracking-widest">... ... ...</span>
                        </p>
                      ) : (
                        <p
                          data-testid="tier2-anchor-words"
                          className="font-hadith text-2xl sm:text-3xl text-[#ffe496] leading-relaxed"
                        >
                          {anchorText}{' '}
                          <span className="text-[#989ec2]/55 tracking-widest whitespace-nowrap">
                            ... ...
                          </span>
                        </p>
                      )}

                      {isVoicePaused && (
                        <div
                          data-testid="oral-pause-prompt"
                          className="rounded-xl border border-[#ffe496]/45 bg-[#1a1d36]/95 px-4 py-3 text-xs sm:text-sm font-bold text-[#ffe496] inline-flex items-center gap-2"
                        >
                          <PauseCircle className="w-4 h-4 text-[#f2b857] shrink-0" />
                          <span>دورك الآن: أكمل المقطع بصوتك من الذاكرة</span>
                        </div>
                      )}
                    </div>
                  )}

                  {cardStep === 'tier3_blind' && (
                    <div
                      data-testid="flashcard-tier3-blind"
                      className="rounded-xl border border-[#ffe496]/35 bg-[#111426]/95 p-6 sm:p-8 space-y-3 text-center"
                    >
                      <div className="text-xs font-semibold text-[#ffe496]">
                        استذكار خالص بالعنوان فقط (بدون مفاتيح)
                      </div>
                      <p className="font-hadith text-xl sm:text-2xl text-[#faeccb]/92">
                        اسرد «{currentItem.card.topicCue}» غيباً بلفظه النبوي كاملاً
                      </p>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {isVoicePaused && cardStep === 'tier2_anchor' ? (
                      <button
                        type="button"
                        data-testid="oral-reveal-resume-btn"
                        onClick={() => void handleOralRevealAndResume()}
                        className="tactile-gold w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer inline-flex items-center justify-center gap-2"
                      >
                        <Eye className="w-4 h-4 shrink-0" />
                        <span>أظهر وأكمل التلاوة</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="flashcard-reveal-btn"
                        onClick={handleRevealCard}
                        className="tactile-gold w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer inline-flex items-center justify-center gap-2"
                      >
                        <Eye className="w-4 h-4 shrink-0" />
                        <span>أظهر النص للتحقق</span>
                      </button>
                    )}

                    {cardStep === 'tier3_blind' &&
                      progress.typingChallengeEnabled &&
                      onOpenTypingChallenge && (
                        <button
                          type="button"
                          data-testid="tier3-typing-challenge-btn"
                          onClick={onOpenTypingChallenge}
                          className="w-full px-4 py-2.5 rounded-xl border border-[#f2b857]/30 bg-[#1a1e38] hover:border-[#ffe496] text-xs font-semibold text-[#faeccb] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <Keyboard className="w-4 h-4 text-[#f2b857]" />
                          <span>تحدي الكتابة الكاملة للمتقنين</span>
                        </button>
                      )}
                  </div>
                </div>
              )}

            {/* ==================== FLASHCARD BACK (REVEALED + FSRS RATING) ==================== */}
            {revealed && (
              <div className="space-y-5">
                <div
                  data-testid="flashcard-revealed-panel"
                  className="rounded-xl border border-[#ffe496]/42 bg-[#161b34]/95 p-5 sm:p-6 space-y-4 shadow-[inset_0_0_30px_rgba(242,184,87,0.08)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#ffe496]">
                      النص النبوي للمراجعة والتحقق
                    </span>

                    <button
                      type="button"
                      disabled={isVoiceLoading || !progress.soundEnabled}
                      onClick={() => {
                        if (isVoicePlaying) {
                          stopCardAudio();
                        } else {
                          void playCardVoice(false);
                        }
                      }}
                      className="px-3 py-1 rounded-full text-xs border border-[#f2b857]/25 bg-[#1e2340] text-[#faeccb] hover:border-[#ffe496] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isVoicePlaying ? (
                        <Square className="w-3 h-3 fill-current text-[#ffe496]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#f2b857]" />
                      )}
                      <span>{isVoicePlaying ? 'إيقاف' : 'استمع'}</span>
                    </button>
                  </div>

                  <p
                    data-testid="flashcard-revealed-text"
                    className="font-hadith text-xl sm:text-2xl leading-[2.25] text-[#faeccb]"
                  >
                    {isVoicePlaying || audioHasFinished
                      ? cardWords.map((word, idx) => {
                          const st = resolveWordIlluminationState({
                            wordIndex: idx,
                            isPlaying: isVoicePlaying,
                            activeWordIndex: activeWordIdx,
                            maxReachedWordIndex,
                            isCompleted: audioHasFinished,
                          });
                          const cls =
                            st === 'active'
                              ? 'hadith-word-active'
                              : st === 'read'
                              ? 'hadith-word-read'
                              : 'hadith-word-unread';
                          return (
                            <React.Fragment key={idx}>
                              {idx > 0 ? ' ' : ''}
                              <span className={`hadith-word ${cls}`}>{word}</span>
                            </React.Fragment>
                          );
                        })
                      : formattedCurrentText}
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="text-xs text-center text-[#b4bad6]">
                    كيف كان استحضارك للمقطع؟ (يمكنك استخدام المفاتيح ١–٤)
                  </div>

                  <div
                    role="group"
                    aria-label="تقييم استحضار البطاقة"
                    className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
                  >
                    {ratingPreviews?.map(({ rating, intervalLabel }, idx) => {
                      const meta: Record<
                        FlashcardRating,
                        { label: string; style: string }
                      > = {
                        again: {
                          label: 'نسيتها',
                          style:
                            'border-[#c96a63]/55 bg-[#2d1a22]/90 hover:bg-[#3a212b] text-[#f6d6cf]',
                        },
                        hard: {
                          label: 'بصعوبة',
                          style:
                            'border-[#989ec2]/35 bg-[#1e223d] hover:border-[#f2b857]/55 text-[#e4e7f5]',
                        },
                        good: {
                          label: 'جيدة',
                          style:
                            'border-[#f2b857]/55 bg-[#232645] hover:bg-[#2a2e52] text-[#faeccb]',
                        },
                        easy: {
                          label: 'متقنة',
                          style:
                            'border-[#ffe496] bg-gradient-to-b from-[#f5c768] to-[#cf7b1c] text-[#151018] font-bold hover:brightness-105',
                        },
                      };
                      const cfg = meta[rating];
                      return (
                        <button
                          key={rating}
                          type="button"
                          data-testid={`rate-${rating}`}
                          onClick={() => handleRate(rating)}
                          className={`rounded-xl border px-3 py-3 text-center transition-all cursor-pointer flex flex-col items-center gap-1 ${cfg.style}`}
                        >
                          <div className="flex items-center gap-1.5 text-sm font-bold">
                            {rating === 'again' && <RotateCcw className="w-3.5 h-3.5" />}
                            <span>{cfg.label}</span>
                          </div>
                          <span
                            className={`text-[11px] tabular-nums ${
                              rating === 'easy'
                                ? 'text-[#2b1a08]/90 font-semibold'
                                : 'text-[#b4bad6]'
                            }`}
                          >
                            {toArabicDigits(idx + 1)} · {intervalLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </article>
        </div>
      </main>
    </div>
  );
};
