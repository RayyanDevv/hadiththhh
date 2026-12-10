import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eye, HelpCircle, RotateCcw, Sparkles } from 'lucide-react';
import { HADITH_STAGES, HadithStage } from '../data/hadithJibril';
import { formatHadithText } from '../logic/lessonEngine';
import { toArabicDigits } from '../logic/manuscriptMap';
import {
  buildTierMnemonicTokens,
  ColdRecallSpec,
  evaluateMnemonicTierRun,
  getArabicFirstLetterStub,
  getColdRecallSpec,
  getPassagePracticeText,
  isTypedWordMatch,
  MNEMONIC_TIERS,
  MnemonicTier,
  MnemonicTierEvaluation,
  MnemonicToken,
  TIER_MAX_MASTERY,
} from '../logic/mnemonicEngine';
import { playSoundEffect } from '../utils/sound';

interface MnemonicRecallExerciseProps {
  stage: HadithStage;
  tier: MnemonicTier;
  tashkeelEnabled: boolean;
  soundEnabled: boolean;
  onFinishTier: (evaluation: MnemonicTierEvaluation) => void;
}

interface BlankCursorItem {
  key: string;
  section: 'cold' | 'main';
  token: MnemonicToken;
}

export const MnemonicRecallExercise: React.FC<MnemonicRecallExerciseProps> = ({
  stage,
  tier,
  tashkeelEnabled,
  soundEnabled,
  onFinishTier,
}) => {
  const practiceText = useMemo(() => getPassagePracticeText(stage), [stage]);

  const mainTokens = useMemo(
    () => buildTierMnemonicTokens(practiceText, tier, `${stage.id}-t${tier}`),
    [practiceText, tier, stage.id]
  );

  const coldRecallSpec: ColdRecallSpec | null = useMemo(
    () => (tier === 4 ? getColdRecallSpec(stage.order, HADITH_STAGES) : null),
    [tier, stage.order]
  );

  const blankQueue = useMemo<BlankCursorItem[]>(() => {
    const items: BlankCursorItem[] = [];
    if (coldRecallSpec) {
      for (const tok of coldRecallSpec.tokens) {
        if (tok.isBlank) {
          items.push({ key: `cold-${tok.index}`, section: 'cold', token: tok });
        }
      }
    }
    for (const tok of mainTokens) {
      if (tok.isBlank) {
        items.push({ key: `main-${tok.index}`, section: 'main', token: tok });
      }
    }
    return items;
  }, [coldRecallSpec, mainTokens]);

  const [solvedKeys, setSolvedKeys] = useState<string[]>([]);
  const [revealedCounts, setRevealedCounts] = useState<Record<string, number>>({});
  const [inputValue, setInputValue] = useState('');
  const [mismatchFlash, setMismatchFlash] = useState(false);

  const [mainMistakes, setMainMistakes] = useState(0);
  const [mainHints, setMainHints] = useState(0);
  const [coldMistakes, setColdMistakes] = useState(0);
  const [coldHints, setColdHints] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const solvedSet = useMemo(() => new Set(solvedKeys), [solvedKeys]);
  const completedEmittedRef = useRef(false);

  const currentBlankIndex = solvedKeys.length;
  const activeBlank: BlankCursorItem | undefined = blankQueue[currentBlankIndex];

  useEffect(() => {
    setSolvedKeys([]);
    setRevealedCounts({});
    setInputValue('');
    setMismatchFlash(false);
    setMainMistakes(0);
    setMainHints(0);
    setColdMistakes(0);
    setColdHints(0);
    completedEmittedRef.current = false;
  }, [stage.id, tier]);

  useEffect(() => {
    if (activeBlank) {
      inputRef.current?.focus();
    }
  }, [activeBlank?.key]);

  const totalMainBlanks = useMemo(
    () => mainTokens.filter((t) => t.isBlank).length,
    [mainTokens]
  );
  const totalColdBlanks = coldRecallSpec
    ? coldRecallSpec.tokens.filter((t) => t.isBlank).length
    : 0;

  const liveEvaluation = useMemo(
    () =>
      evaluateMnemonicTierRun({
        tier,
        totalBlankCount: totalMainBlanks,
        mistakesCount: mainMistakes,
        hintsUsedCount: mainHints,
        coldRecallTotal: totalColdBlanks,
        coldRecallMistakes: coldMistakes,
        coldRecallHints: coldHints,
      }),
    [
      tier,
      totalMainBlanks,
      mainMistakes,
      mainHints,
      totalColdBlanks,
      coldMistakes,
      coldHints,
    ]
  );

  const tierMeta =
    MNEMONIC_TIERS.find((t) => t.tier === tier) ?? MNEMONIC_TIERS[0];

  const triggerCompletionIfDone = (
    nextSolvedLength: number,
    nextMainMistakes: number,
    nextColdMistakes: number
  ) => {
    if (nextSolvedLength < blankQueue.length || completedEmittedRef.current) return;
    completedEmittedRef.current = true;
    const finalEval = evaluateMnemonicTierRun({
      tier,
      totalBlankCount: totalMainBlanks,
      mistakesCount: nextMainMistakes,
      hintsUsedCount: mainHints,
      coldRecallTotal: totalColdBlanks,
      coldRecallMistakes: nextColdMistakes,
      coldRecallHints: coldHints,
    });
    playSoundEffect('complete', soundEnabled);
    window.setTimeout(() => {
      onFinishTier(finalEval);
    }, 380);
  };

  const commitSolvedActiveBlank = () => {
    if (!activeBlank) return;
    const nextSolved = [...solvedKeys, activeBlank.key];
    setSolvedKeys(nextSolved);
    setInputValue('');
    setMismatchFlash(false);
    playSoundEffect('correct', soundEnabled);
    triggerCompletionIfDone(nextSolved.length, mainMistakes, coldMistakes);
  };

  const handleSubmitAttempt = (candidateText: string) => {
    if (!activeBlank) return;
    const trimmed = candidateText.trim();
    if (!trimmed) return;

    if (isTypedWordMatch(trimmed, activeBlank.token.displayWord)) {
      commitSolvedActiveBlank();
      return;
    }

    playSoundEffect('wrong', soundEnabled);
    setMismatchFlash(true);
    if (activeBlank.section === 'cold') {
      setColdMistakes((prev) => prev + 1);
    } else {
      setMainMistakes((prev) => prev + 1);
    }
    window.setTimeout(() => {
      setMismatchFlash(false);
    }, 450);
    window.requestAnimationFrame(() => {
      inputRef.current?.select();
    });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!activeBlank) return;
    const raw = e.target.value;

    // Ignore accidental leading space before typing a word
    if (raw === ' ') {
      setInputValue('');
      return;
    }

    // Spacebar or trailing space triggers check + advance cleanly
    if (raw.endsWith(' ') && raw.trim().length > 0) {
      const attempt = raw.trim();
      if (isTypedWordMatch(attempt, activeBlank.token.displayWord)) {
        commitSolvedActiveBlank();
      } else {
        setInputValue(attempt);
        handleSubmitAttempt(attempt);
      }
      return;
    }

    // Instant word match auto-illumination & advance
    if (isTypedWordMatch(raw, activeBlank.token.displayWord)) {
      commitSolvedActiveBlank();
      return;
    }

    setInputValue(raw);
    if (mismatchFlash) setMismatchFlash(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && inputValue.trim().length > 0) {
      e.preventDefault();
      handleSubmitAttempt(inputValue);
    }
  };

  const handleRevealHint = () => {
    if (!activeBlank) return;
    const initialCueChars = activeBlank.token.cueType === 'first_letter' ? 1 : 0;
    const currentShown = revealedCounts[activeBlank.key] ?? initialCueChars;
    const maxLen = Math.max(1, activeBlank.token.normalizedExpected.length);
    if (currentShown >= maxLen) {
      inputRef.current?.focus();
      return;
    }

    playSoundEffect('tap', soundEnabled);
    setRevealedCounts((prev) => ({
      ...prev,
      [activeBlank.key]: currentShown + 1,
    }));
    if (activeBlank.section === 'cold') {
      setColdHints((prev) => prev + 1);
    } else {
      setMainHints((prev) => prev + 1);
    }
    inputRef.current?.focus();
  };

  const renderTokenNode = (tok: MnemonicToken, section: 'cold' | 'main') => {
    const key = `${section}-${tok.index}`;
    const isSolved = solvedSet.has(key);
    const isActive = activeBlank?.key === key;
    const displayWord = formatHadithText(tok.displayWord, tashkeelEnabled);
    const displayLead = tok.leadingPunct;
    const displayTrail = tok.trailingPunct;

    if (!tok.isBlank || isSolved) {
      const illuminatedClass = isSolved
        ? 'text-[#ffe496] drop-shadow-[0_0_12px_rgba(242,184,87,0.52)] font-normal'
        : 'text-[#faeccb]/88';
      return (
        <span
          key={key}
          data-testid={`mnemonic-token-${key}`}
          data-token-state={isSolved ? 'illuminated' : 'visible'}
          className={`inline transition-colors duration-300 ${illuminatedClass}`}
        >
          {displayWord}
        </span>
      );
    }

    const baseCueCount = tok.cueType === 'first_letter' ? 1 : 0;
    const shownChars = revealedCounts[key] ?? baseCueCount;
    const stubText = getArabicFirstLetterStub(
      tok.displayWord,
      tashkeelEnabled,
      shownChars
    );

    const slotPreviewText = isActive && inputValue.trim().length > 0
      ? inputValue.trim()
      : stubText || 'ــــ';

    return (
      <span
        key={key}
        data-testid={`mnemonic-token-${key}`}
        data-token-state={isActive ? 'active' : 'pending'}
        data-cue-type={tok.cueType}
        onClick={() => inputRef.current?.focus()}
        className={`inline-flex items-baseline rounded-lg px-1.5 py-0.5 mx-0.5 border-b-2 transition-all cursor-text ${
          isActive
            ? mismatchFlash
              ? 'bg-[#2d1a22] border-[#c96a63] text-[#f5d5ce] shadow-[0_0_12px_rgba(201,106,99,0.3)]'
              : 'bg-[#f2b857]/16 border-[#ffe496] text-[#ffe496] shadow-[0_0_14px_rgba(242,184,87,0.22)]'
            : stubText
            ? 'bg-[#1f2440]/85 border-[#f2b857]/40 text-[#f2b857]/90'
            : 'bg-[#121528]/85 border-[#989ec2]/30 text-[#8f96ba]/70'
        }`}
      >
        {displayLead && <span className="text-[#989ec2]">{displayLead}</span>}
        <span className="min-w-[2.2rem] max-w-[10rem] truncate text-center">{slotPreviewText}</span>
        {displayTrail && <span className="text-[#989ec2]">{displayTrail}</span>}
      </span>
    );
  };

  const progressCount = solvedKeys.length;
  const totalBlanksCount = Math.max(1, blankQueue.length);

  return (
    <div data-testid="mnemonic-recall-workspace" className="max-w-3xl w-full space-y-4">
      {/* Header & Honest Live Metrics */}
      <div className="text-center space-y-1.5">
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[#b4bad6]">
          <span className="text-[#f2b857] font-bold">{tierMeta.shortLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{tierMeta.title}</span>
          <span aria-hidden="true">·</span>
          <span data-testid="tier-max-cap-label" className="text-[#b4bad6]">
            سقف المستوى: {toArabicDigits(TIER_MAX_MASTERY[tier])}٪
          </span>
        </div>
        <h1 className="text-lg sm:text-2xl font-bold text-[#faeccb]">
          {tier === 4
            ? 'أكمل المقطع غيباً بالكامل بدون مفاتيح'
            : tier === 3
            ? 'استحضر الكلمات من رؤوس الجمل فقط'
            : 'اكتب الكلمات المفقودة لإضاءة المقطع بالذهب'}
        </h1>
      </div>

      {/* Cumulative Cold Recall Block for Tier 4 Stages 2–7 */}
      {coldRecallSpec && (
        <section
          data-testid="cold-recall-section"
          aria-label="اختبار الرسوخ من مقطع سابق"
          className="bg-[#16192e]/94 border border-[#f2b857]/28 rounded-2xl p-4 sm:p-5 space-y-2 shadow-[0_8px_28px_rgba(6,8,18,0.45)]"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#f2b857] inline-flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>اختبار الرسوخ (استحضار من: {coldRecallSpec.fromStageTitle})</span>
            </span>
            <span className="text-[#989ec2] tabular-nums">
              {coldRecallSpec.tokens.every((t) => !t.isBlank || solvedSet.has(`cold-${t.index}`))
                ? 'تم التثبيت ✓'
                : 'بدون تلميحات'}
            </span>
          </div>
          <p className="hadith-justified text-lg sm:text-xl leading-[2.2]">
            {coldRecallSpec.tokens.map((tok, idx) => (
              <React.Fragment key={`cold-${idx}`}>
                {idx > 0 ? ' ' : ''}
                {renderTokenNode(tok, 'cold')}
              </React.Fragment>
            ))}
          </p>
        </section>
      )}

      {/* Main Illuminated Passage Card */}
      <article className="bg-[#181b30]/94 backdrop-blur-md border border-[#f2b857]/35 rounded-2xl shadow-[inset_0_0_28px_rgba(242,184,87,0.07),0_14px_40px_rgba(7,9,20,0.55)] overflow-hidden">
        <div className="border-b border-[#f2b857]/15 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#1d2038]/75 text-xs">
          <span className="font-semibold text-[#faeccb]">
            المقطع {toArabicDigits(stage.order)} · {stage.title}
          </span>
          <div
            data-testid="mnemonic-live-hud"
            className="flex items-center gap-3 tabular-nums"
          >
            <span className="text-[#b4bad6]">
              الكلمات: {toArabicDigits(progressCount)}/{toArabicDigits(totalBlanksCount)}
            </span>
            <span aria-hidden="true" className="text-[#989ec2]/40">|</span>
            <span data-testid="live-mnemonic-accuracy" className="text-[#f2b857] font-semibold">
              الدقة: {toArabicDigits(liveEvaluation.accuracyPct)}٪
            </span>
            {(mainHints + coldHints) > 0 && (
              <>
                <span aria-hidden="true" className="text-[#989ec2]/40">|</span>
                <span data-testid="live-hints-count" className="text-[#e59d95]">
                  تلميحات: {toArabicDigits(mainHints + coldHints)}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="p-5 sm:p-7">
          <p
            data-testid="mnemonic-passage-body"
            className="hadith-justified text-[clamp(1.25rem,2.3vw,1.62rem)] leading-[2.35]"
          >
            {mainTokens.map((tok, idx) => (
              <React.Fragment key={`main-${idx}`}>
                {idx > 0 ? ' ' : ''}
                {renderTokenNode(tok, 'main')}
              </React.Fragment>
            ))}
          </p>
        </div>
      </article>

      {/* Fast Zero-Tashkeel Typing Dock + Reveal Next Letter Rescue Control */}
      <div className="bg-[#181b30]/95 border border-[#f2b857]/30 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-[0_10px_30px_rgba(6,8,18,0.55)]">
        {activeBlank ? (
          <>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <input
                  ref={inputRef}
                  type="text"
                  dir="rtl"
                  lang="ar"
                  data-testid="mnemonic-typing-input"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={inputValue}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  placeholder="اكتب الكلمة بدون تشكيل ثم مسافة..."
                  className={`w-full rounded-xl border-2 px-4 py-3 text-base sm:text-lg font-hadith bg-[#111426] text-[#faeccb] placeholder:text-[#8990b5]/75 placeholder:font-sans placeholder:text-sm focus:outline-none transition-colors ${
                    mismatchFlash
                      ? 'border-[#c96a63] bg-[#2d1a22]/70'
                      : 'border-[#f2b857]/45 focus:border-[#ffe496]'
                  }`}
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="mnemonic-check-word-btn"
                  disabled={!inputValue.trim()}
                  onClick={() => handleSubmitAttempt(inputValue)}
                  className={`px-4 py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                    inputValue.trim()
                      ? 'tactile-gold cursor-pointer'
                      : 'bg-[#22253f] text-[#989ec2]/60 border border-[#989ec2]/20 cursor-not-allowed'
                  }`}
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>تثبيت</span>
                </button>

                <button
                  type="button"
                  data-testid="reveal-letter-hint-btn"
                  onClick={handleRevealHint}
                  title="يكشف الحرف التالي مع خصم من الدقة والإتقان"
                  className="px-3.5 py-3 rounded-xl border border-[#f2b857]/30 bg-[#22253f] hover:border-[#f2b857] text-[#faeccb] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Eye className="w-4 h-4 text-[#f2b857] shrink-0" />
                  <span>تلميح حرف</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#989ec2] px-1">
              {mismatchFlash ? (
                <span className="text-[#e59d95] font-semibold">
                  الكلمة غير مطابقة — أعد الكتابة أو استخدم «تلميح حرف»
                </span>
              ) : (
                <span>
                  اكتب بدون تشكيل (تُقبل أ/إ/ا و ى/ي و ة/ه تلقائياً) — يتقدم عند التطابق أو بضغط مسافة.
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[#b4bad6]">
                <HelpCircle className="w-3.5 h-3.5 text-[#f2b857]" />
                <span>استخدام «تلميح حرف» يخصم من الدقة والإتقان</span>
              </span>
            </div>
          </>
        ) : (
          <div className="py-2 text-center text-sm font-bold text-[#ffe496] inline-flex items-center justify-center gap-2 w-full">
            <Sparkles className="w-4 h-4" />
            <span>أتممت جميع كلمات المستوى بنجاح!</span>
          </div>
        )}
      </div>
    </div>
  );
};
