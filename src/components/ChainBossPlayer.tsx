import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Eye,
  Link2,
  Loader2,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { CHAIN_BOSS_LINKS } from '../data/hadithFlashcards';
import { HADITH_STAGES } from '../data/hadithJibril';
import { formatHadithText, UserProgress } from '../logic/lessonEngine';
import { computeHadithMasteryMetrics, toArabicDigits } from '../logic/manuscriptMap';
import { playSoundEffect } from '../utils/sound';
import {
  playArabicVoice,
  stopVoicePlayback,
  VoicePlaybackState,
} from '../utils/voicePlayer';
import { LearningCloudBackdrop } from './LearningCloudBackdrop';

interface ChainBossPlayerProps {
  progress: UserProgress;
  onComplete: (fluencyPct: number) => void;
  onVoiceActivityChange?: (active: boolean) => void;
  onSwitchToFreeVoice: () => void;
  onExit: () => void;
}

type LinkFluencyRating = 'forgot' | 'hard' | 'fluent';

export const ChainBossPlayer: React.FC<ChainBossPlayerProps> = ({
  progress,
  onComplete,
  onVoiceActivityChange,
  onSwitchToFreeVoice,
  onExit,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [ratingsByIndex, setRatingsByIndex] = useState<Record<number, LinkFluencyRating>>({});
  const [phase, setPhase] = useState<'reciting' | 'celebrate'>('reciting');
  const [voiceState, setVoiceState] = useState<VoicePlaybackState>({
    status: 'idle',
    activeKey: null,
    errorMessage: null,
  });

  const completionDispatchedRef = useRef(false);

  const currentLink = CHAIN_BOSS_LINKS[activeIndex] ?? CHAIN_BOSS_LINKS[0];

  const formatText = useCallback(
    (raw: string) => formatHadithText(raw, progress.tashkeelEnabled),
    [progress.tashkeelEnabled]
  );

  const stopAudio = useCallback(() => {
    stopVoicePlayback();
    setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
    onVoiceActivityChange?.(false);
  }, [onVoiceActivityChange]);

  useEffect(() => {
    return () => {
      stopVoicePlayback();
      onVoiceActivityChange?.(false);
    };
  }, [onVoiceActivityChange]);

  const handlePlayLinkVoice = useCallback(async () => {
    if (!currentLink || !progress.soundEnabled) return;
    await playArabicVoice({
      text: currentLink.text,
      keyId: `boss-p${currentLink.passageOrder}`,
      styleMode: 'hadith',
      voiceName: progress.voiceName,
      voiceSource: progress.voiceSource,
      requestTimestamps: false,
      onStateChange: (next) => {
        setVoiceState(next);
        onVoiceActivityChange?.(next.status === 'playing' || next.status === 'loading');
      },
    });
  }, [
    currentLink,
    progress.soundEnabled,
    progress.voiceName,
    progress.voiceSource,
    onVoiceActivityChange,
  ]);

  const handleRevealLink = () => {
    playSoundEffect('tap', progress.soundEnabled);
    setRevealed(true);
  };

  const handleRateLink = (rating: LinkFluencyRating) => {
    stopAudio();

    if (rating === 'forgot') {
      playSoundEffect('wrong', progress.soundEnabled);
      setRatingsByIndex((prev) => ({ ...prev, [activeIndex]: 'forgot' }));
      setRevealed(false);
      return;
    }

    playSoundEffect(rating === 'fluent' ? 'correct' : 'tap', progress.soundEnabled);
    const nextRatings: Record<number, LinkFluencyRating> = {
      ...ratingsByIndex,
      [activeIndex]:
        ratingsByIndex[activeIndex] === 'forgot' && rating === 'fluent'
          ? 'hard'
          : rating,
    };
    setRatingsByIndex(nextRatings);

    if (activeIndex + 1 >= CHAIN_BOSS_LINKS.length) {
      const scoreSum = CHAIN_BOSS_LINKS.reduce((sum, _, idx) => {
        const r = nextRatings[idx];
        if (r === 'fluent') return sum + 100;
        if (r === 'hard') return sum + 78;
        return sum + 70;
      }, 0);
      const finalFluencyPct = Math.max(
        75,
        Math.round(scoreSum / CHAIN_BOSS_LINKS.length)
      );
      if (!completionDispatchedRef.current) {
        completionDispatchedRef.current = true;
        onComplete(finalFluencyPct);
      }
      playSoundEffect('complete', progress.soundEnabled);
      setPhase('celebrate');
      return;
    }

    setRevealed(false);
    setActiveIndex((prev) => prev + 1);
  };

  const masteryAfter = useMemo(
    () => computeHadithMasteryMetrics(progress, HADITH_STAGES),
    [progress]
  );

  if (phase === 'celebrate') {
    return (
      <div className="relative min-h-[100dvh] bg-[#14172b] text-[#faeccb] flex flex-col">
        <LearningCloudBackdrop />
        <main
          data-testid="chain-boss-celebration"
          className="relative z-10 flex-1 flex items-center justify-center px-4 py-8"
        >
          <div className="max-w-lg w-full rounded-2xl border border-[#ffe496]/55 bg-[#171a30]/96 p-6 sm:p-8 text-center space-y-6 shadow-[0_26px_80px_rgba(6,8,18,0.88),inset_0_0_48px_rgba(242,184,87,0.12)]">
            <div className="w-18 h-18 mx-auto rounded-2xl bg-gradient-to-b from-[#fff0a8] to-[#d88928] text-[#151018] flex items-center justify-center shadow-[0_0_32px_rgba(255,228,150,0.55)]">
              <Crown className="w-9 h-9" />
            </div>

            <div className="space-y-2">
              <span className="text-xs font-bold text-[#ffe496]">
                ختام حديث جبريل عليه السلام · التسميع المتصل
              </span>
              <h1 className="font-hadith text-2xl sm:text-3xl font-bold text-[#faeccb]">
                أتممتَ التسميع المتصل للحديث كاملاً!
              </h1>
              <p className="text-xs sm:text-sm text-[#b4bad6] leading-relaxed">
                سردت المقاطع السبعة مترابطةً من أوّلها إلى آخرها، وتجاوز إتقانك عتبة{' '}
                <span className="text-[#ffe496] font-bold tabular-nums">
                  {toArabicDigits(90)}٪
                </span>{' '}
                ليُفتح لك الحديث التالي في المسار.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 py-3.5 px-3 rounded-xl border border-[#f2b857]/25 bg-[#121528]/88 tabular-nums">
              <div>
                <div className="text-[11px] text-[#989ec2]">المقاطع الموصولة</div>
                <div className="text-base sm:text-lg font-bold text-[#faeccb]">
                  {toArabicDigits(7)} / {toArabicDigits(7)}
                </div>
              </div>
              <div className="border-x border-[#f2b857]/15">
                <div className="text-[11px] text-[#989ec2]">الرسوخ</div>
                <div className="text-base sm:text-lg font-bold text-[#faeccb]">
                  {toArabicDigits(masteryAfter.retentionPct)}٪
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#ffe496] font-semibold">الإتقان الكلّي</div>
                <div
                  data-testid="chain-boss-final-mastery"
                  className="text-base sm:text-lg font-bold text-[#ffe496]"
                >
                  {toArabicDigits(masteryAfter.masteryPct)}٪
                </div>
              </div>
            </div>

            <button
              type="button"
              data-testid="chain-boss-finish-btn"
              onClick={onExit}
              className="tactile-gold w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer"
            >
              العودة لمسار الأحاديث ←
            </button>
          </div>
        </main>
      </div>
    );
  }

  const isVoiceLoading = voiceState.status === 'loading';
  const isVoicePlaying = voiceState.status === 'playing';

  return (
    <div
      data-testid="chain-boss-view"
      className="relative min-h-[100dvh] bg-[#14172b] text-[#faeccb] flex flex-col"
    >
      <LearningCloudBackdrop />

      {/* Minimal Calm Header */}
      <header className="relative z-20 max-w-4xl w-full mx-auto px-4 sm:px-6 pt-4 pb-2 flex items-center justify-between gap-4">
        <button
          type="button"
          data-testid="chain-boss-exit-btn"
          aria-label="إغلاق التسميع المتصل"
          onClick={() => {
            stopAudio();
            onExit();
          }}
          className="w-9 h-9 rounded-xl border border-[#f2b857]/25 hover:border-[#f2b857]/60 bg-[#181b30]/90 text-[#b4bad6] hover:text-[#faeccb] flex items-center justify-center cursor-pointer transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#ffe496]">
          <Link2 className="w-4 h-4 text-[#f2b857]" />
          <span>التسميع المتصل للحديث كاملاً · المقطع {toArabicDigits(activeIndex + 1)} من {toArabicDigits(7)}</span>
        </div>

        <div className="text-xs text-[#b4bad6] tabular-nums shrink-0">
          {toArabicDigits(Math.round((activeIndex / CHAIN_BOSS_LINKS.length) * 100))}٪
        </div>
      </header>

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-4">
        <div className="max-w-3xl w-full space-y-5">
          {/* Linked 7-Passage Anchor Chain */}
          <section
            data-testid="chain-boss-sequence"
            aria-label="سلسلة وصل المقاطع السبعة"
            className="rounded-2xl border border-[#f2b857]/28 bg-[#14172b]/92 p-4 sm:p-5 space-y-3"
          >
            <div className="text-xs font-semibold text-[#f2b857] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>سلسلة الترابط بين المقاطع السبعة (مفاتيح البداية فقط)</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {CHAIN_BOSS_LINKS.map((link, idx) => {
                const isDone = idx < activeIndex;
                const isCurrent = idx === activeIndex;
                return (
                  <React.Fragment key={link.passageOrder}>
                    {idx > 0 && (
                      <span
                        aria-hidden="true"
                        className={`text-xs font-bold ${
                          isDone ? 'text-[#f2b857]' : 'text-[#6c7399]'
                        }`}
                      >
                        ←
                      </span>
                    )}
                    <div
                      data-testid={`chain-link-${link.passageOrder}`}
                      data-link-state={isCurrent ? 'current' : isDone ? 'done' : 'pending'}
                      className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm transition-all flex items-center gap-1.5 ${
                        isCurrent
                          ? 'border-[#ffe496] bg-[#f2b857]/18 text-[#ffe496] font-bold shadow-[0_0_16px_rgba(242,184,87,0.28)]'
                          : isDone
                          ? 'border-[#f2b857]/45 bg-[#1b203a] text-[#f2b857]'
                          : 'border-[#989ec2]/20 bg-[#181c33]/75 text-[#8c93b8]'
                      }`}
                    >
                      <span className="tabular-nums font-bold">
                        {toArabicDigits(link.passageOrder)}.
                      </span>
                      <span className="font-hadith">
                        {formatText(link.anchorOpening)}
                      </span>
                      {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-[#f2b857] shrink-0" />}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          </section>

          {/* Active Passage Chain Link Card */}
          <article
            data-testid="chain-boss-active-card"
            className="rounded-2xl border border-[#f2b857]/40 bg-gradient-to-b from-[#181c34]/96 to-[#14172b]/96 p-5 sm:p-8 shadow-[0_24px_64px_rgba(6,8,18,0.82),inset_0_0_36px_rgba(242,184,87,0.06)] space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#f2b857]/15">
              <div className="text-xs font-semibold text-[#ffe496]">
                الربط {toArabicDigits(currentLink.passageOrder)} · {currentLink.title}
              </div>
              <span className="text-xs text-[#989ec2]">
                اسرد المقطع غيباً ثم اضغط للتحقق
              </span>
            </div>

            {!revealed ? (
              <div className="space-y-5 text-center py-3">
                <div className="rounded-xl border border-[#f2b857]/32 bg-[#121528]/92 p-6 sm:p-8 space-y-3">
                  <p className="text-xs text-[#b4bad6]">
                    بداية المقطع {toArabicDigits(currentLink.passageOrder)}:
                  </p>
                  <p
                    data-testid="chain-boss-anchor-cue"
                    className="font-hadith text-2xl sm:text-3xl text-[#ffe496] leading-relaxed"
                  >
                    {formatText(currentLink.anchorOpening)}{' '}
                    <span className="text-[#989ec2]/55 tracking-widest whitespace-nowrap">... ...</span>
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="chain-boss-reveal-btn"
                  onClick={handleRevealLink}
                  className="tactile-gold w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span>أظهر وتحقق من المقطع</span>
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div
                  data-testid="chain-boss-revealed-panel"
                  className="rounded-xl border border-[#ffe496]/42 bg-[#161b34]/95 p-5 sm:p-6 space-y-4 shadow-[inset_0_0_30px_rgba(242,184,87,0.08)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#ffe496]">
                      النص الكامل للمقطع {toArabicDigits(currentLink.passageOrder)}
                    </span>

                    <button
                      type="button"
                      disabled={isVoiceLoading || !progress.soundEnabled}
                      onClick={() => {
                        if (isVoicePlaying) {
                          stopAudio();
                        } else {
                          void handlePlayLinkVoice();
                        }
                      }}
                      className="px-3 py-1 rounded-full text-xs border border-[#f2b857]/25 bg-[#1e2340] text-[#faeccb] hover:border-[#ffe496] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isVoiceLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f2b857]" />
                      ) : isVoicePlaying ? (
                        <Square className="w-3 h-3 fill-current text-[#ffe496]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#f2b857]" />
                      )}
                      <span>{isVoicePlaying ? 'إيقاف' : 'استمع'}</span>
                    </button>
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

                  <p className="font-hadith text-xl sm:text-2xl leading-[2.25] text-[#faeccb]">
                    {formatText(currentLink.text)}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="text-xs text-center text-[#b4bad6]">
                    قيّم طلاقتك في وصل هذا المقطع بالحديث:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      data-testid="chain-rate-forgot"
                      onClick={() => handleRateLink('forgot')}
                      className="rounded-xl border border-[#c96a63]/55 bg-[#2d1a22]/90 hover:bg-[#3a212b] text-[#f6d6cf] px-4 py-3 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>نسيته · أعد المقطع</span>
                    </button>

                    <button
                      type="button"
                      data-testid="chain-rate-hard"
                      onClick={() => handleRateLink('hard')}
                      className="rounded-xl border border-[#989ec2]/35 bg-[#1e223d] hover:border-[#f2b857]/60 text-[#e4e7f5] px-4 py-3 text-sm font-bold cursor-pointer"
                    >
                      بصعوبة · واصل
                    </button>

                    <button
                      type="button"
                      data-testid="chain-rate-fluent"
                      onClick={() => handleRateLink('fluent')}
                      className="tactile-gold rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
                    >
                      {activeIndex + 1 >= CHAIN_BOSS_LINKS.length
                        ? 'متقن · أتمم الحديث!'
                        : 'متقن · المقطع التالي ←'}
                    </button>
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
