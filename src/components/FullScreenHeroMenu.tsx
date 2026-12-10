import React from 'react';
import { Sparkles } from 'lucide-react';
import { requestDesktopFullscreen } from '../utils/fullscreen';
import { playSoundEffect } from '../utils/sound';
import { PixelIlmHeroScene } from './PixelIlmHeroScene';

interface FullScreenHeroMenuProps {
  hasStarted: boolean;
  soundEnabled: boolean;
  onStartLearning: () => void;
}

export const FullScreenHeroMenu: React.FC<FullScreenHeroMenuProps> = ({
  hasStarted,
  soundEnabled,
  onStartLearning,
}) => {
  return (
    <main
      aria-label="واجهة البداية — طلب العلم عند الفجر"
      dir="ltr"
      className="relative w-screen h-[100dvh] overflow-hidden bg-[#14172b] select-none"
    >
      <div className="absolute inset-0">
        <PixelIlmHeroScene />
      </div>

      {/* Atmospheric RPG Title Screen Lockup in the upper-right twilight sky */}
      <div
        dir="rtl"
        data-testid="hero-title-lockup"
        className="obsidian-filigree-lockup absolute top-7 right-5 sm:top-12 sm:right-12 z-10 w-[min(19.5rem,calc(100vw-2.5rem))] sm:w-[21.5rem] flex flex-col items-center text-center"
      >
        <div className="w-full px-3 pb-3.5 flex flex-col items-center">
          <h1
            data-testid="hero-calligraphic-title"
            className="font-hadith text-3xl sm:text-4xl font-bold text-[#faeccb] tracking-normal drop-shadow-[0_2px_14px_rgba(8,10,22,0.92)]"
          >
            الأربعون النووية
          </h1>

          <div
            aria-hidden="true"
            className="mt-2.5 mb-2 w-40 sm:w-48 h-px bg-gradient-to-l from-transparent via-[#f2b857]/80 to-transparent"
          />

          <p
            data-testid="hero-start-subcaption"
            className="text-xs sm:text-sm font-medium text-[#f2d89f]/92 tracking-wide drop-shadow-[0_1px_6px_rgba(8,10,22,0.95)]"
          >
            الحديث الثاني • حديث جبريل عليه السلام
          </p>
        </div>

        <button
          type="button"
          data-testid="hero-start-cta"
          data-hover-sound="start"
          onClick={() => {
            requestDesktopFullscreen();
            playSoundEffect('match', soundEnabled);
            onStartLearning();
          }}
          className="obsidian-filigree-btn group relative w-full px-7 py-3.5 sm:py-4 text-base sm:text-lg font-bold inline-flex items-center justify-center gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffe496]"
        >
          {/* Radial lantern glow blooming from center on hover */}
          <span aria-hidden="true" className="obsidian-hover-bloom" />

          {/* Subtle stepped pixel corner notches */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-[2px] right-[2px] w-[5px] h-[5px] border-t-2 border-r-2 border-[#ffe496]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-[2px] left-[2px] w-[5px] h-[5px] border-t-2 border-l-2 border-[#ffe496]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[2px] right-[2px] w-[5px] h-[5px] border-b-2 border-r-2 border-[#ffe496]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[2px] left-[2px] w-[5px] h-[5px] border-b-2 border-l-2 border-[#ffe496]"
          />

          <Sparkles className="relative z-10 w-4 h-4 sm:w-5 sm:h-5 text-[#f2b857] group-hover:text-[#ffe496] transition-colors shrink-0" />
          <span className="relative z-10 whitespace-nowrap tracking-wide text-[#faeccb] group-hover:text-[#fff3cc] transition-colors">
            {hasStarted ? 'واصل الحفظ' : 'ابدأ الرحلة'}
          </span>
        </button>
      </div>
    </main>
  );
};
