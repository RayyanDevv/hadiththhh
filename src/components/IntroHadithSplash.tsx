import React, { useCallback, useEffect, useRef, useState } from 'react';
import { WELCOME_HADITH } from '../data/welcomeHadith';
import {
  computeDustMotePixel,
  DUST_MOTES,
  SCENE_HEIGHT,
  SCENE_WIDTH,
} from '../logic/pixelHeroScene';
import { requestDesktopFullscreen } from '../utils/fullscreen';
import { playSoundEffect } from '../utils/sound';

interface IntroHadithSplashProps {
  soundEnabled: boolean;
  onUserInteraction: () => void;
  onFinish: () => void;
}

export const IntroHadithSplash: React.FC<IntroHadithSplashProps> = ({
  soundEnabled,
  onUserInteraction,
  onFinish,
}) => {
  const [isLeaving, setIsLeaving] = useState(false);
  const completedRef = useRef(false);
  const dustCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const triggerExit = useCallback(
    (fromUserGesture: boolean) => {
      if (fromUserGesture) {
        requestDesktopFullscreen();
      }
      if (completedRef.current) return;
      completedRef.current = true;
      if (fromUserGesture) {
        onUserInteraction();
        playSoundEffect('welcome', soundEnabled);
      }
      setIsLeaving(true);
      window.setTimeout(() => {
        onFinish();
      }, 800);
    },
    [onFinish, onUserInteraction, soundEnabled]
  );

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      triggerExit(false);
    }, 1750);
    return () => window.clearTimeout(timerId);
  }, [triggerExit]);

  // Subtle slow-drifting golden dust motes floating behind the Hadith from second zero
  useEffect(() => {
    const canvas = dustCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const drawMotes = (timeSec: number, animate: boolean) => {
      ctx.clearRect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
      const t = animate ? timeSec : 3.2;
      for (const mote of DUST_MOTES) {
        const pos = computeDustMotePixel(mote, t);
        if (pos.alpha < 0.14) continue;
        ctx.fillStyle =
          mote.warmTint === 'gold'
            ? `rgba(242, 184, 87, ${(pos.alpha * 0.72).toFixed(2)})`
            : `rgba(250, 236, 203, ${(pos.alpha * 0.55).toFixed(2)})`;
        ctx.fillRect(pos.x, pos.y, 1, 1);
      }
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      drawMotes(0, false);
      return;
    }

    let rafId = 0;
    const startMs = performance.now();
    let lastDrawMs = 0;

    const tick = (nowMs: number) => {
      if (nowMs - lastDrawMs >= 80) {
        lastDrawMs = nowMs;
        drawMotes((nowMs - startMs) / 1000, true);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    drawMotes(0, true);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const hasQuotes =
    WELCOME_HADITH.text.startsWith('«') && WELCOME_HADITH.text.endsWith('»');
  const innerHadith = hasQuotes
    ? WELCOME_HADITH.text.slice(1, -1)
    : WELCOME_HADITH.text;

  return (
    <div
      role="region"
      aria-label="الحديث الترحيبي"
      data-testid="intro-hadith-splash"
      onClick={() => triggerExit(true)}
      className={`fixed inset-0 z-50 bg-gradient-to-b from-[#14172b] to-[#21233c] flex items-center justify-center px-6 py-12 cursor-pointer transition-opacity duration-[800ms] ease-in-out motion-reduce:transition-none ${
        isLeaving ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Soft warm lantern-gold radial glow behind the Hadith */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(242, 184, 87, 0.12) 0%, rgba(242, 184, 87, 0.04) 36%, transparent 70%)',
        }}
      />

      {/* Pixel-locked slow drifting golden dust motes */}
      <canvas
        ref={dustCanvasRef}
        width={SCENE_WIDTH}
        height={SCENE_HEIGHT}
        aria-hidden="true"
        data-testid="splash-dust-canvas"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover select-none"
        style={{ imageRendering: 'pixelated' }}
      />

      <div className="relative z-10 max-w-3xl w-full text-center space-y-6">
        <p className="text-sm sm:text-base font-semibold text-[#f2b857]">
          {WELCOME_HADITH.leadIn}
        </p>

        <h1
          data-testid="welcome-hadith-text"
          className="font-hadith text-3xl sm:text-5xl text-[#faeccb] leading-[2.1] text-balance drop-shadow-[0_2px_16px_rgba(14,16,32,0.7)]"
        >
          {hasQuotes ? (
            <>
              <span className="text-[#f2b857]">«</span>
              <span>{innerHadith}</span>
              <span className="text-[#f2b857]">»</span>
            </>
          ) : (
            WELCOME_HADITH.text
          )}
        </h1>

        <p className="text-xs sm:text-sm text-[#989ec2]">
          {WELCOME_HADITH.source}
        </p>

        <div className="pt-4">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerExit(true);
            }}
            className="text-xs font-semibold text-[#faeccb]/90 hover:text-[#faeccb] border border-[#f2b857]/35 hover:border-[#f2b857] bg-[#181b30]/75 hover:bg-[#f2b857]/15 px-5 py-2.5 rounded-lg transition-colors cursor-pointer"
          >
            دخول سريع
          </button>
        </div>
      </div>
    </div>
  );
};
