import React, { useEffect, useRef } from 'react';
import {
  computeDustMotePixel,
  DUST_MOTES,
  SCENE_HEIGHT,
  SCENE_WIDTH,
} from '../logic/pixelHeroScene';

/**
 * Keeps the cloud-and-lantern sanctuary gently alive behind learning and map screens:
 * blurred & dimmed /cloud-scene.png + deep twilight vignette + slow floating gold dust motes.
 */
export const LearningCloudBackdrop: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const startTime = performance.now();
    let lastDrawMs = 0;

    const drawFrame = (now: number) => {
      if (prefersReducedMotion || now - lastDrawMs >= 80) {
        lastDrawMs = now;
        const timeSec = prefersReducedMotion ? 1.4 : (now - startTime) / 1000;
        ctx.clearRect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);

        for (const mote of DUST_MOTES) {
          const pos = computeDustMotePixel(mote, timeSec * 0.72);
          const alpha = pos.alpha * 0.65;
          if (alpha <= 0.05) continue;
          ctx.fillStyle =
            mote.warmTint === 'gold'
              ? `rgba(247, 206, 122, ${alpha.toFixed(3)})`
              : `rgba(255, 224, 184, ${alpha.toFixed(3)})`;
          ctx.fillRect(pos.x, pos.y, 1, 1);
        }
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      aria-hidden="true"
      data-testid="learning-cloud-backdrop"
      className="fixed inset-0 z-0 bg-[#121526] pointer-events-none select-none overflow-hidden"
    >
      <img
        src="/cloud-scene.png"
        alt=""
        className="w-full h-full object-cover opacity-15 blur-sm scale-105"
        style={{ imageRendering: 'pixelated' }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(18, 21, 38, 0.22) 0%, rgba(18, 21, 38, 0.65) 55%, rgba(18, 21, 38, 0.88) 100%)',
        }}
      />
      <canvas
        ref={canvasRef}
        width={SCENE_WIDTH}
        height={SCENE_HEIGHT}
        className="absolute inset-0 w-full h-full object-cover opacity-85"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
};
