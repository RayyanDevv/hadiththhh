import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Keyboard,
  RotateCcw,
  Sunrise,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { UserProgress } from '../logic/lessonEngine';
import {
  computeHadithMasteryMetrics,
  getDailySessionSummaryForProgress,
  toArabicDigits,
} from '../logic/manuscriptMap';
import {
  VOICE_OPTIONS,
  VOICE_SOURCE_OPTIONS,
  VoiceId,
  VoiceSource,
} from '../logic/speechPrompt';

interface SettingsViewProps {
  progress: UserProgress;
  onBackToLearn: () => void;
  onToggleSound: () => void;
  onToggleAutoRead: () => void;
  onToggleFajrAmbience: () => void;
  onToggleTashkeel: () => void;
  onToggleTypingChallenge: () => void;
  onAdvanceDay: () => void;
  onSelectVoice: (voice: VoiceId) => void;
  onSelectVoiceSource: (source: VoiceSource) => void;
  onResetProgress: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  progress,
  onBackToLearn,
  onToggleSound,
  onToggleAutoRead,
  onToggleFajrAmbience,
  onToggleTashkeel,
  onToggleTypingChallenge,
  onAdvanceDay,
  onSelectVoice,
  onSelectVoiceSource,
  onResetProgress,
}) => {
  const [dayAdvanceNotice, setDayAdvanceNotice] = useState(false);

  const mastery = computeHadithMasteryMetrics(progress);
  const dailySummary = getDailySessionSummaryForProgress(progress, false);
  const currentDay = Math.max(1, progress.currentDay ?? 1);
  const hasAnyProgress =
    progress.xp > 0 ||
    currentDay > 1 ||
    Object.keys(progress.flashcardStates ?? {}).length > 0 ||
    progress.completedStageIds.length > 0;

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToLearn}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#989ec2] hover:text-[#f2b857] transition-colors cursor-pointer py-1.5"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى مسار الحفظ</span>
        </button>

        <span className="text-xs font-semibold text-[#f2b857]">
          إعدادات الحفظ والأجواء الصوتية
        </span>
      </div>

      <section className="bg-[#181b30] border border-[#f2b857]/20 rounded-2xl p-6 sm:p-8 space-y-6">
        <header className="border-b border-[#f2b857]/15 pb-5">
          <h1 className="text-2xl sm:text-3xl font-bold text-[#faeccb]">
            الإعدادات ونمط الحفظ
          </h1>
          <p className="text-sm text-[#989ec2] mt-1.5">
            اضبط أسلوب المراجعة، ونبرة القارئ العربي، وأجواء الفجر الهادئة بما يناسب حفظك.
          </p>
        </header>

        {/* Master Sound, Auto-Read, Tashkeel & Optional Typing Challenge */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 py-2">
            <div className="min-w-0">
              <div className="text-base font-bold text-[#faeccb] flex items-center gap-2">
                {progress.soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-[#f2b857] shrink-0" />
                ) : (
                  <VolumeX className="w-4 h-4 text-[#989ec2] shrink-0" />
                )}
                <span>الأصوات والمؤثرات</span>
              </div>
              <p className="text-xs text-[#989ec2] mt-1 leading-relaxed">
                تفعيل أو كتم القراءة الصوتية وأجواء الفجر ونغمات التفاعل.
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleSound}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                progress.soundEnabled
                  ? 'bg-[#f2b857]/15 border-[#f2b857]/50 text-[#faeccb]'
                  : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2]'
              }`}
            >
              {progress.soundEnabled ? 'مفعّل' : 'مكتوم'}
            </button>
          </div>

          <div className="border-t border-[#f2b857]/15 pt-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-base font-bold text-[#faeccb]">
                القراءة التلقائية عند عرض نص الحديث
              </div>
              <p className="text-xs text-[#989ec2] mt-1 leading-relaxed">
                تقرأ نص البطاقة بصوت عربي هادئ في مرحلة القراءة الأولى فقط قبل التسميع.
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleAutoRead}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                progress.autoReadVoice
                  ? 'bg-[#f2b857]/15 border-[#f2b857]/50 text-[#faeccb]'
                  : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2]'
              }`}
            >
              {progress.autoReadVoice ? 'مفعّلة' : 'يدوية'}
            </button>
          </div>

          <div className="border-t border-[#f2b857]/15 pt-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-base font-bold text-[#faeccb] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#f2b857] shrink-0" />
                <span>التشكيل الكامل للنص</span>
              </div>
              <p className="text-xs text-[#989ec2] mt-1 leading-relaxed">
                إظهار أو إخفاء حركات التشكيل (الفتحة والضمة والكسرة والشدة) في نصوص الحديث.
              </p>
            </div>
            <button
              type="button"
              data-testid="toggle-tashkeel-btn"
              onClick={onToggleTashkeel}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                progress.tashkeelEnabled
                  ? 'bg-[#f2b857]/15 border-[#f2b857]/50 text-[#faeccb]'
                  : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2]'
              }`}
            >
              {progress.tashkeelEnabled ? 'إظهار التشكيل' : 'إخفاء التشكيل'}
            </button>
          </div>

          <div className="border-t border-[#f2b857]/15 pt-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-base font-bold text-[#faeccb] flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-[#f2b857] shrink-0" />
                <span>وضع تحدي الكتابة للمتقنين</span>
              </div>
              <p className="text-xs text-[#989ec2] mt-1 leading-relaxed">
                إتاحة تمارين الكتابة بالحرف الأول وإعادة بناء المقاطع كخيار إضافي في مسار الحفظ (الافتراضي: البطاقات الهادئة).
              </p>
            </div>
            <button
              type="button"
              data-testid="toggle-typing-challenge-btn"
              onClick={onToggleTypingChallenge}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                progress.typingChallengeEnabled
                  ? 'bg-[#f2b857]/15 border-[#f2b857]/50 text-[#ffe496]'
                  : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2]'
              }`}
            >
              {progress.typingChallengeEnabled ? 'مفعّل' : 'مغلق'}
            </button>
          </div>
        </div>

        {/* Spaced Repetition Day Simulator */}
        <div className="border-t border-[#f2b857]/15 pt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="text-base font-bold text-[#faeccb] flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#f2b857] shrink-0" />
              <span>جدول التكرار المتباعد</span>
            </div>
            <p
              data-testid="simulated-day-status"
              className="text-xs text-[#989ec2] tabular-nums"
            >
              اليوم الحالي: اليوم {toArabicDigits(currentDay)} · مستحق للمراجعة الآن:{' '}
              {toArabicDigits(dailySummary.dueCount)} · جديدة متاحة:{' '}
              {toArabicDigits(dailySummary.newCount)}
            </p>
            {dayAdvanceNotice && (
              <p className="text-xs text-[#ffe496] font-semibold">
                تم الانتقال إلى اليوم {toArabicDigits(currentDay)} وتحديث بطاقات المراجعة المستحقة.
              </p>
            )}
          </div>

          <button
            type="button"
            data-testid="simulate-next-day-btn"
            onClick={() => {
              onAdvanceDay();
              setDayAdvanceNotice(true);
            }}
            className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border border-[#f2b857]/45 bg-[#202442] hover:border-[#ffe496] hover:bg-[#262b4f] text-[#faeccb] inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-4 h-4 text-[#f2b857]" />
            <span>محاكاة مرور يوم (+١ يوم)</span>
          </button>
        </div>

        {/* Voice Engine Source */}
        <div className="border-t border-[#f2b857]/15 pt-6 space-y-3">
          <div>
            <h2 className="text-base font-bold text-[#faeccb]">مصدر الصوت</h2>
            <p className="text-xs text-[#989ec2] mt-1">
              الصوت العربي الطبيعي المجاني يعمل بجودة عالية وبلا حدود دون حاجة لبطاقة بنكية.
            </p>
          </div>

          <div
            role="group"
            aria-label="اختيار مصدر الصوت"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          >
            {VOICE_SOURCE_OPTIONS.map((src) => {
              const selected = progress.voiceSource === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onSelectVoiceSource(src.id)}
                  className={`p-3.5 rounded-xl border text-right transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#f2b857]/15 border-[#f2b857] text-[#faeccb]'
                      : 'bg-[#22253f] border-[#989ec2]/15 text-[#faeccb] hover:border-[#f2b857]/40'
                  }`}
                >
                  <div className="text-sm font-bold">{src.label}</div>
                  <div className="text-xs text-[#989ec2] mt-1 leading-relaxed">
                    {src.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Deep Arabic Voice Selector */}
        <div className="border-t border-[#f2b857]/15 pt-6 space-y-3">
          <div>
            <h2 className="text-base font-bold text-[#faeccb]">نبرة الصوت العربي</h2>
            <p className="text-xs text-[#989ec2] mt-1">
              اختر النبرة المفضلة لقراءة متن الحديث في مرحلة التلقين الأولى.
            </p>
          </div>

          <div
            role="group"
            aria-label="اختيار نبرة الصوت العربي"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 bg-[#22253f] rounded-xl border border-[#f2b857]/15"
          >
            {VOICE_OPTIONS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onSelectVoice(v.id)}
                className={`px-3 py-2.5 text-sm font-semibold rounded-lg transition-colors cursor-pointer text-center whitespace-nowrap ${
                  progress.voiceName === v.id
                    ? 'bg-[#181b30] text-[#f2b857] border border-[#f2b857]/45'
                    : 'text-[#989ec2] hover:text-[#faeccb]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        {/* Fajr Study Atmosphere */}
        <div className="border-t border-[#f2b857]/15 pt-6 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-base font-bold text-[#faeccb] flex items-center gap-2">
              <Sunrise className="w-4 h-4 text-[#f2b857] shrink-0" />
              <span>أجواء الفجر وحلقة العلم</span>
            </div>
            <p className="text-xs text-[#989ec2] mt-1 leading-relaxed">
              نسيم فجري خفيف وزقزقة عصافير بعيدة خالية من الموسيقى، تنخفض تلقائياً عند قراءة الحديث.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleFajrAmbience}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              progress.fajrAmbienceEnabled && progress.soundEnabled
                ? 'bg-[#f2b857]/15 border-[#f2b857]/50 text-[#faeccb]'
                : 'bg-[#22253f] border-[#989ec2]/20 text-[#989ec2]'
            }`}
          >
            {progress.fajrAmbienceEnabled && progress.soundEnabled ? 'مفعّلة' : 'متوقفة'}
          </button>
        </div>

        {/* Reset Progress */}
        <div className="border-t border-[#f2b857]/15 pt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-base font-bold text-[#faeccb]">إدارة التقدم</div>
            <p className="text-xs text-[#989ec2] mt-1 tabular-nums">
              نسبة الإتقان الحالية {toArabicDigits(mastery.masteryPct)}٪ ({toArabicDigits(progress.xp)} نقطة ·{' '}
              {toArabicDigits(mastery.flashcardsPracticedCount)}/{toArabicDigits(mastery.flashcardsTotalCount)}{' '}
              بطاقات).
            </p>
          </div>

          <button
            type="button"
            data-testid="reset-progress-btn"
            disabled={!hasAnyProgress}
            onClick={() => {
              setDayAdvanceNotice(false);
              onResetProgress();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
              hasAnyProgress
                ? 'border-[#c96a63]/45 bg-[#2d1a22]/75 text-[#f5d5ce] hover:bg-[#3a222c] cursor-pointer'
                : 'border-[#989ec2]/15 bg-[#22253f] text-[#989ec2]/60 cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة ضبط التقدم</span>
          </button>
        </div>
      </section>
    </main>
  );
};
