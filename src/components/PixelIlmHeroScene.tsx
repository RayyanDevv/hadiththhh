import React, { useEffect, useRef } from 'react';
import {
  computeDustMotePixel,
  DUST_MOTES,
  LANTERN_ANCHOR,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  TWINKLE_STARS,
} from '../logic/pixelHeroScene';

function drawTwinklingStars(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  animate: boolean
) {
  for (const star of TWINKLE_STARS) {
    const wave = animate
      ? 0.5 + 0.5 * Math.sin((timeSec / star.periodSec) * Math.PI * 2 + star.phase)
      : 0.72;
    if (wave < 0.28) continue;

    const alpha = 0.28 + wave * 0.62;
    ctx.fillStyle =
      wave > 0.8
        ? `rgba(255, 248, 220, ${alpha.toFixed(2)})`
        : `rgba(235, 228, 205, ${(alpha * 0.75).toFixed(2)})`;
    ctx.fillRect(star.x, star.y, 1, 1);
  }
}

function drawLanternFlicker(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  animate: boolean
) {
  // Subtle 2px-3px amber flicker right inside the brass lantern
  const flicker = animate
    ? 0.74 +
      0.16 * Math.sin(timeSec * 6.4) +
      0.1 * Math.sin(timeSec * 10.7 + 1.1)
    : 0.85;

  const cx = LANTERN_ANCHOR.x;
  const cy = LANTERN_ANCHOR.y;

  ctx.fillStyle = `rgba(255, 192, 76, ${(0.38 * flicker).toFixed(2)})`;
  ctx.fillRect(cx - 1, cy - 1, 3, 3);

  ctx.fillStyle = `rgba(255, 236, 158, ${(0.65 * flicker).toFixed(2)})`;
  ctx.fillRect(cx, cy - 1, 2, 2);
}

function drawDustMotes(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  animate: boolean
) {
  const effectiveTime = animate ? timeSec : 4.2;
  for (const mote of DUST_MOTES) {
    const pos = computeDustMotePixel(mote, effectiveTime);
    if (pos.alpha < 0.14) continue;
    ctx.fillStyle =
      mote.warmTint === 'gold'
        ? `rgba(255, 230, 152, ${pos.alpha.toFixed(2)})`
        : `rgba(255, 208, 168, ${pos.alpha.toFixed(2)})`;
    ctx.fillRect(pos.x, pos.y, 1, 1);
  }
}

export const PixelIlmHeroScene: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const drawOverlay = (timeSec: number, animate: boolean) => {
      ctx.clearRect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
      drawTwinklingStars(ctx, timeSec, animate);
      drawDustMotes(ctx, timeSec, animate);
      drawLanternFlicker(ctx, timeSec, animate);
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      drawOverlay(0, false);
      return;
    }

    let rafId = 0;
    const startMs = performance.now();

    const tick = (nowMs: number) => {
      drawOverlay((nowMs - startMs) / 1000, true);
      rafId = window.requestAnimationFrame(tick);
    };

    drawOverlay(0, true);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#1D2542] select-none">
      <img
        src="/cloud-scene.png"
        alt=""
        aria-hidden="true"
        draggable={false}
        data-testid="cloud-scene-bg"
        className="absolute inset-0 w-full h-full object-cover object-[28%_50%] sm:object-center block select-none pointer-events-none"
        style={{ imageRendering: 'pixelated' }}
      />
      <canvas
        ref={canvasRef}
        width={SCENE_WIDTH}
        height={SCENE_HEIGHT}
        aria-hidden="true"
        data-testid="pixel-ilm-canvas"
        className="absolute inset-0 w-full h-full object-cover object-[28%_50%] sm:object-center block select-none pointer-events-none"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
};
