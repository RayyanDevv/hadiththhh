export const SCENE_WIDTH = 344;
export const SCENE_HEIGHT = 192;

export const LANTERN_ANCHOR = {
  x: Math.round(SCENE_WIDTH * 0.355), // 122
  y: Math.round(SCENE_HEIGHT * 0.56), // 108
} as const;

export const SKY_STAR_MAX_Y = Math.floor(SCENE_HEIGHT * 0.35); // 67

export interface TwinkleStar {
  x: number;
  y: number;
  periodSec: number;
  phase: number;
}

/** 5 slow-twinkling 1px stars inside the upper 35% dark twilight sky */
export const TWINKLE_STARS: readonly TwinkleStar[] = [
  { x: 38, y: 16, periodSec: 5.2, phase: 0.4 },
  { x: 96, y: 12, periodSec: 4.8, phase: 2.1 },
  { x: 158, y: 26, periodSec: 5.8, phase: 3.6 },
  { x: 224, y: 17, periodSec: 5.0, phase: 1.2 },
  { x: 276, y: 29, periodSec: 5.5, phase: 4.3 },
];

export interface DustMote {
  baseX: number;
  baseY: number;
  driftX: number;
  driftY: number;
  speed: number;
  phase: number;
  warmTint: 'gold' | 'peach';
}

/** 6 slow-drifting crisp 1px golden dust motes */
export const DUST_MOTES: readonly DustMote[] = [
  { baseX: 128, baseY: 86, driftX: 18, driftY: -12, speed: 0.075, phase: 0.2, warmTint: 'gold' },
  { baseX: 168, baseY: 72, driftX: 20, driftY: -10, speed: 0.068, phase: 1.4, warmTint: 'gold' },
  { baseX: 206, baseY: 94, driftX: 18, driftY: -11, speed: 0.078, phase: 2.7, warmTint: 'peach' },
  { baseX: 242, baseY: 66, driftX: 20, driftY: -10, speed: 0.065, phase: 3.9, warmTint: 'gold' },
  { baseX: 274, baseY: 88, driftX: 16, driftY: -12, speed: 0.072, phase: 4.8, warmTint: 'peach' },
  { baseX: 184, baseY: 108, driftX: 19, driftY: -11, speed: 0.070, phase: 5.6, warmTint: 'gold' },
];

export function computeDustMotePixel(
  mote: DustMote,
  timeSec: number
): { x: number; y: number; alpha: number } {
  const cycle = (timeSec * mote.speed + mote.phase) % 1;
  const x = Math.round(
    mote.baseX + cycle * mote.driftX + Math.sin(timeSec * 0.8 + mote.phase * 3) * 1.4
  );
  const y = Math.round(mote.baseY + cycle * mote.driftY);
  const fade = Math.sin(cycle * Math.PI);
  return {
    x: ((x % SCENE_WIDTH) + SCENE_WIDTH) % SCENE_WIDTH,
    y: Math.max(8, Math.min(SCENE_HEIGHT - 8, y)),
    alpha: fade * 0.72,
  };
}
