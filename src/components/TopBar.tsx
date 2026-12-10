import React from 'react';
import { HADITH_STAGES } from '../data/hadithJibril';
import type { UserProgress } from '../logic/lessonEngine';
import { formatTopMasterySummary } from '../logic/manuscriptMap';
import type { AppView } from '../logic/viewRouting';

interface TopBarProps {
  activeView: AppView;
  progress: UserProgress;
  onNavigate: (view: AppView) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  progress,
  onNavigate,
}) => {
  const mastery = formatTopMasterySummary(progress, HADITH_STAGES.length);

  return (
    <header className="sticky top-0 z-30 bg-[#181b30]/92 backdrop-blur-md border-b border-[#f2b857]/20">
      <div className="max-w-5xl w-full mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-6">
        {/* Zone 1: Brand wordmark with generous padding and LTR isolation so it never clips */}
        <button
          type="button"
          dir="ltr"
          data-testid="topbar-logo"
          onClick={() => onNavigate('stages')}
          className="px-2.5 py-1 text-base sm:text-xl font-bold tracking-normal text-[#f2b857] hover:text-[#faeccb] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f2b857] rounded"
        >
          hadithduo
        </button>

        {/* Zone 2: Clean single-line navigation links (الرئيسية is the sole return to Title Screen) */}
        <nav
          aria-label="التنقل الرئيسي"
          className="flex items-center gap-3.5 sm:gap-7 text-xs sm:text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => onNavigate('hero')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f2b857] rounded ${
              activeView === 'hero'
                ? 'text-[#f2b857] font-semibold underline decoration-2 underline-offset-8 decoration-[#f2b857]'
                : 'text-[#b4bad6] hover:text-[#faeccb]'
            }`}
          >
            الرئيسية
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reader')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f2b857] rounded ${
              activeView === 'reader'
                ? 'text-[#f2b857] font-semibold underline decoration-2 underline-offset-8 decoration-[#f2b857]'
                : 'text-[#b4bad6] hover:text-[#faeccb]'
            }`}
          >
            نص الحديث
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f2b857] rounded ${
              activeView === 'settings'
                ? 'text-[#f2b857] font-semibold underline decoration-2 underline-offset-8 decoration-[#f2b857]'
                : 'text-[#b4bad6] hover:text-[#faeccb]'
            }`}
          >
            الإعدادات
          </button>
        </nav>

        {/* Zone 3: Compact mastery summary badge */}
        <div
          data-testid="top-mastery-badge"
          className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg border border-[#f2b857]/25 bg-[#14172b]/80 text-[11px] sm:text-xs font-medium text-[#faeccb]/90 tabular-nums whitespace-nowrap shrink-0"
        >
          <span className="sm:hidden">{mastery.compactText}</span>
          <span className="hidden sm:inline">{mastery.fullText}</span>
        </div>
      </div>
    </header>
  );
};
