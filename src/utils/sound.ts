let audioCtx: AudioContext | null = null;
let lastHoverSoundMs = 0;

function getAudioContext(allowResume = true): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    if (!allowResume) return null;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  if (allowResume && audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockSoundEffects(): void {
  getAudioContext(true);
}

function playTone(
  frequency: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0,
  requireRunning = false
) {
  try {
    const ctx = getAudioContext(!requireRunning);
    if (!ctx) return;
    if (requireRunning && ctx.state !== 'running') return;

    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // Ignore audio errors when blocked by browser autoplay policy
  }
}

function playTransitionWhoosh(durationSec = 0.28, gainPeak = 0.032, requireRunning = false) {
  try {
    const ctx = getAudioContext(!requireRunning);
    if (!ctx) return;
    if (requireRunning && ctx.state !== 'running') return;

    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(1400, ctx.currentTime + durationSec);
    filter.Q.setValueAtTime(1.4, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(gainPeak, ctx.currentTime + durationSec * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(ctx.currentTime);
    src.stop(ctx.currentTime + durationSec + 0.02);
  } catch {
    // Ignore audio errors when blocked by browser autoplay policy
  }
}

export function playSoundEffect(
  kind: 'tap' | 'correct' | 'wrong' | 'match' | 'complete' | 'welcome' | 'hover' | 'hoverStart',
  enabled: boolean
) {
  if (!enabled) return;

  if (kind === 'hover' || kind === 'hoverStart') {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastHoverSoundMs < 45) return;
    lastHoverSoundMs = now;
  }

  switch (kind) {
    case 'hover':
      // Subtle, crisp acoustic micro-tap on any regular button hover
      playTone(860, 0.035, 'sine', 0.026, 0, true);
      break;
    case 'hoverStart':
      // Rich, attracting crystalline shimmer + airy lift for Start Now buttons
      playTransitionWhoosh(0.11, 0.018, true);
      playTone(660, 0.09, 'sine', 0.052, 0, true);
      playTone(990, 0.14, 'sine', 0.048, 0.045, true);
      break;
    case 'tap':
      playTone(540, 0.06, 'sine', 0.06);
      break;
    case 'welcome':
      playTransitionWhoosh(0.26);
      playTone(660, 0.18, 'sine', 0.06, 0.03);
      break;
    case 'match':
      playTone(587.33, 0.1, 'triangle', 0.09, 0);
      playTone(783.99, 0.14, 'triangle', 0.09, 0.06);
      break;
    case 'correct':
      playTone(523.25, 0.11, 'triangle', 0.1, 0);
      playTone(659.25, 0.16, 'triangle', 0.11, 0.07);
      break;
    case 'wrong':
      playTone(240, 0.14, 'sawtooth', 0.05, 0);
      playTone(195, 0.18, 'sawtooth', 0.05, 0.09);
      break;
    case 'complete':
      playTone(523.25, 0.12, 'triangle', 0.1, 0);
      playTone(659.25, 0.12, 'triangle', 0.1, 0.09);
      playTone(783.99, 0.14, 'triangle', 0.1, 0.18);
      playTone(1046.5, 0.28, 'triangle', 0.12, 0.27);
      break;
  }
}
