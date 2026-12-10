import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Loader2, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { CANONICAL_HADITH_TEXT, HADITH_STAGES, HadithStage } from '../data/hadithJibril';
import { formatHadithText, UserProgress } from '../logic/lessonEngine';
import {
  buildWeightedWordTimings,
  findActiveWordIndex,
  resolveWordIlluminationState,
  splitArabicWords,
  WordTiming,
} from '../logic/wordTimestamps';
import {
  playArabicVoice,
  stopVoicePlayback,
  VoicePlaybackState,
} from '../utils/voicePlayer';
import { toArabicDigits } from '../logic/manuscriptMap';

interface FullHadithViewProps {
  progress: UserProgress;
  onToggleTashkeel: () => void;
  onVoiceActivityChange?: (active: boolean) => void;
  onSwitchToFreeVoice: () => void;
  onBackToPath: () => void;
  onPracticeStage: (stage: HadithStage) => void;
}

type FontScale = 'sm' | 'md' | 'lg';

export const FullHadithView: React.FC<FullHadithViewProps> = ({
  progress,
  onToggleTashkeel,
  onVoiceActivityChange,
  onSwitchToFreeVoice,
  onBackToPath,
  onPracticeStage,
}) => {
  const [fontScale, setFontScale] = useState<FontScale>('md');
  const [highlightMastered, setHighlightMastered] = useState<boolean>(true);
  const [voiceState, setVoiceState] = useState<VoicePlaybackState>({
    status: 'idle',
    activeKey: null,
    errorMessage: null,
  });
  const [playbackTimeSec, setPlaybackTimeSec] = useState(0);
  const [playbackDurationSec, setPlaybackDurationSec] = useState(0);
  const [exactWordTimings, setExactWordTimings] = useState<WordTiming[] | null>(null);
  const [activeSpokenText, setActiveSpokenText] = useState<string>('');
  const [scopeKey, setScopeKey] = useState<string | null>(null);
  const [completedScopeKey, setCompletedScopeKey] = useState<string | null>(null);
  const [maxReachedWordIdx, setMaxReachedWordIdx] = useState(-1);

  useEffect(() => {
    onVoiceActivityChange?.(
      voiceState.status === 'loading' || voiceState.status === 'playing'
    );
    if (voiceState.status !== 'playing' && voiceState.status !== 'loading') {
      setPlaybackTimeSec(0);
    }
  }, [voiceState.status, onVoiceActivityChange]);

  useEffect(() => {
    return () => {
      onVoiceActivityChange?.(false);
      stopVoicePlayback();
    };
  }, [onVoiceActivityChange]);

  const coreStages = HADITH_STAGES.filter((s) => !s.isMasterReview);

  const fontSizeClass =
    fontScale === 'sm'
      ? 'text-[clamp(1.125rem,1.8vw,1.35rem)]'
      : fontScale === 'lg'
      ? 'text-[clamp(1.45rem,2.6vw,1.95rem)]'
      : 'text-[clamp(1.25rem,2.2vw,1.65rem)]';

  const handleTogglePlay = (keyId: string, text: string) => {
    if (
      (voiceState.status === 'playing' || voiceState.status === 'loading') &&
      voiceState.activeKey === keyId
    ) {
      stopVoicePlayback();
      setPlaybackTimeSec(0);
      setExactWordTimings(null);
      setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
      return;
    }

    setExactWordTimings(null);
    setPlaybackTimeSec(0);
    setPlaybackDurationSec(0);
    setActiveSpokenText(text);
    setScopeKey(keyId);
    setCompletedScopeKey(null);
    setMaxReachedWordIdx(-1);

    playArabicVoice({
      text,
      voiceName: progress.voiceName,
      voiceSource: progress.voiceSource,
      styleMode: 'hadith',
      keyId,
      requestTimestamps: true,
      onStateChange: setVoiceState,
      onTimeUpdate: (timeSec, durSec) => {
        setPlaybackTimeSec(timeSec);
        if (durSec > 0) setPlaybackDurationSec(durSec);
      },
      onTimestampsReady: (timings) => {
        setExactWordTimings(timings);
      },
      onEnded: () => {
        setCompletedScopeKey(keyId);
      },
    });
  };

  const activeWordIdx = useMemo(() => {
    if (voiceState.status !== 'playing' || !voiceState.activeKey) return -1;
    const words = splitArabicWords(formatHadithText(activeSpokenText, progress.tashkeelEnabled));
    if (words.length === 0) return -1;
    const timings =
      exactWordTimings && exactWordTimings.length === words.length
        ? exactWordTimings
        : playbackDurationSec > 0
        ? buildWeightedWordTimings(words, playbackDurationSec)
        : [];
    return findActiveWordIndex(timings, playbackTimeSec);
  }, [
    voiceState.status,
    voiceState.activeKey,
    activeSpokenText,
    progress.tashkeelEnabled,
    exactWordTimings,
    playbackDurationSec,
    playbackTimeSec,
  ]);

  useEffect(() => {
    if (voiceState.status === 'playing' && activeWordIdx >= 0) {
      setMaxReachedWordIdx((prev) => (activeWordIdx > prev ? activeWordIdx : prev));
    }
  }, [voiceState.status, activeWordIdx]);

  const isFullPlaying =
    (voiceState.status === 'playing' || voiceState.status === 'loading') &&
    voiceState.activeKey === 'full-hadith';
  const isFullCompleted = completedScopeKey === 'full-hadith';

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToPath}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#989ec2] hover:text-[#f2b857] transition-colors cursor-pointer py-1.5"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى مسار الحفظ</span>
        </button>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => handleTogglePlay('full-hadith', CANONICAL_HADITH_TEXT)}
            className="tactile-twilight px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#f2b857]/35 bg-[#22253f] text-[#faeccb] hover:border-[#f2b857] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {voiceState.status === 'loading' && voiceState.activeKey === 'full-hadith' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f2b857]" />
            ) : isFullPlaying ? (
              <Square className="w-3.5 h-3.5 fill-current text-[#f2b857]" />
            ) : isFullCompleted ? (
              <RotateCcw className="w-3.5 h-3.5 text-[#f2b857]" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#f2b857]" />
            )}
            <span>
              {isFullPlaying
                ? 'إيقاف القراءة'
                : isFullCompleted
                ? 'إعادة الاستماع'
                : 'استمع للحديث كاملاً'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTashkeel}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              progress.tashkeelEnabled
                ? 'bg-[#f2b857]/15 border-[#f2b857]/50 text-[#faeccb]'
                : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2]'
            }`}
          >
            {progress.tashkeelEnabled ? 'التشكيل: مفعّل' : 'التشكيل: مخفي'}
          </button>

          <button
            type="button"
            onClick={() => setHighlightMastered((prev) => !prev)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              highlightMastered
                ? 'bg-[#f2b857]/15 border-[#f2b857]/50 text-[#faeccb]'
                : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2]'
            }`}
          >
            {highlightMastered ? 'تمييز المحفوظ: مفعّل' : 'تمييز المحفوظ: معطّل'}
          </button>

          <div
            role="group"
            aria-label="حجم الخط"
            className="flex items-center gap-1 p-1 bg-[#22253f] rounded-xl border border-[#f2b857]/15"
          >
            {(
              [
                { id: 'sm', label: 'صغير' },
                { id: 'md', label: 'متوسط' },
                { id: 'lg', label: 'كبير' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFontScale(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  fontScale === opt.id
                    ? 'bg-[#181b30] text-[#f2b857] border border-[#f2b857]/40'
                    : 'text-[#989ec2] hover:text-[#faeccb]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {voiceState.status === 'error' && voiceState.errorMessage && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-medium text-[#f5d5ce] bg-[#2d1a22]/90 border border-[#c96a63]/55 rounded-xl px-4 py-2.5">
          <span>{voiceState.errorMessage}</span>
          {voiceState.isRateLimit && progress.voiceSource === 'gemini' && (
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

      <article className="bg-[#181b30] border border-[#f2b857]/20 rounded-2xl p-6 sm:p-10">
        <header className="border-b border-[#f2b857]/15 pb-5 mb-7">
          <p className="text-xs font-semibold text-[#f2b857] mb-1.5">
            صحيح مسلم · حديث جبريل عليه السلام
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#faeccb]">
            النص الكامل للحديث الشريف
          </h1>
          <p className="text-sm text-[#989ec2] mt-2">
            مضبوط لفظاً وحرفاً مع تنسيق عربي متوازن لسهولة القراءة والمراجعة على جميع الشاشات.
          </p>
        </header>

        {/* Justified Full Hadith Prose with persistent dim-to-gold whole-word sync */}
        <div
          data-testid="full-hadith-text"
          className={`hadith-justified ${fontSizeClass} leading-[2.2]`}
        >
          {(() => {
            let globalWordCounter = 0;
            const fullCompleted = completedScopeKey === 'full-hadith';
            const fullTracked = scopeKey === 'full-hadith';
            return highlightMastered ? (
              coreStages.map((stage, idx) => {
                const isMastered = progress.completedStageIds.includes(stage.id);
                const stageWords = splitArabicWords(
                  formatHadithText(stage.text, progress.tashkeelEnabled)
                );
                const stageOffset = globalWordCounter;
                globalWordCounter += stageWords.length;

                const isReadingFull =
                  voiceState.status === 'playing' && voiceState.activeKey === 'full-hadith';
                const isReadingThisStage =
                  voiceState.status === 'playing' && voiceState.activeKey === stage.id;
                const isReadingScope = isReadingFull || isReadingThisStage;
                const isThisStageTracked = scopeKey === stage.id;
                const isCompletedScope = fullCompleted || completedScopeKey === stage.id;

                return (
                  <React.Fragment key={stage.id}>
                    <span
                      className={
                        isMastered
                          ? 'bg-[#f2b857]/12 border-b border-[#f2b857]/35 rounded px-1 py-0.5'
                          : ''
                      }
                    >
                      {stageWords.map((w, wIdx) => {
                        const localIdx = isReadingFull || fullTracked || fullCompleted
                          ? stageOffset + wIdx
                          : wIdx;
                        const activeForScope =
                          isReadingFull || isReadingThisStage ? activeWordIdx : -1;
                        const maxForScope =
                          fullTracked || isThisStageTracked ? maxReachedWordIdx : -1;
                        const illumination = resolveWordIlluminationState({
                          wordIndex: localIdx,
                          isPlaying: isReadingScope,
                          activeWordIndex: activeForScope,
                          maxReachedWordIndex: maxForScope,
                          isCompleted: isCompletedScope,
                        });
                        return (
                          <React.Fragment key={wIdx}>
                            {wIdx > 0 ? ' ' : ''}
                            <span
                              data-word-idx={stageOffset + wIdx}
                              data-illumination={illumination}
                              className={`hadith-word hadith-word-${illumination}`}
                            >
                              {w}
                            </span>
                          </React.Fragment>
                        );
                      })}
                    </span>
                    {idx < coreStages.length - 1 ? ' ' : ''}
                  </React.Fragment>
                );
              })
            ) : (
              <span>
                {splitArabicWords(
                  formatHadithText(CANONICAL_HADITH_TEXT, progress.tashkeelEnabled)
                ).map((w, wIdx) => {
                  const isReadingFull =
                    voiceState.status === 'playing' && voiceState.activeKey === 'full-hadith';
                  const illumination = resolveWordIlluminationState({
                    wordIndex: wIdx,
                    isPlaying: isReadingFull,
                    activeWordIndex: isReadingFull ? activeWordIdx : -1,
                    maxReachedWordIndex: fullTracked ? maxReachedWordIdx : -1,
                    isCompleted: fullCompleted,
                  });
                  return (
                    <React.Fragment key={wIdx}>
                      {wIdx > 0 ? ' ' : ''}
                      <span
                        data-word-idx={wIdx}
                        data-illumination={illumination}
                        className={`hadith-word hadith-word-${illumination}`}
                      >
                        {w}
                      </span>
                    </React.Fragment>
                  );
                })}
              </span>
            );
          })()}
        </div>

        {/* Stage breakdown quick-practice bar */}
        <section className="mt-10 pt-6 border-t border-[#f2b857]/15">
          <h2 className="text-sm font-bold text-[#faeccb] mb-4">
            مقاطع الحديث ({toArabicDigits(coreStages.length)} مراحل)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {coreStages.map((stage) => {
              const done = progress.completedStageIds.includes(stage.id);
              const isStagePlaying =
                (voiceState.status === 'playing' || voiceState.status === 'loading') &&
                voiceState.activeKey === stage.id;
              return (
                <div
                  key={stage.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#22253f] border border-[#f2b857]/15"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#989ec2]">
                      <span>المرحلة {toArabicDigits(stage.order)}</span>
                      {done && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#f2b857] font-semibold inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            محفوظ
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-bold text-[#faeccb] truncate">
                      {stage.title}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTogglePlay(stage.id, stage.text)}
                      aria-label={`استمع إلى ${stage.title}`}
                      className="w-9 h-9 rounded-lg bg-[#181b30] border border-[#f2b857]/25 hover:border-[#f2b857] text-[#f2b857] flex items-center justify-center cursor-pointer"
                    >
                      {voiceState.status === 'loading' && voiceState.activeKey === stage.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isStagePlaying ? (
                        <Square className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onPracticeStage(stage)}
                      className="px-3 py-2 rounded-lg bg-[#181b30] border border-[#f2b857]/25 hover:border-[#f2b857] text-[#faeccb] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 text-[#f2b857]" />
                      <span>تدرّب</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </article>
    </main>
  );
};
