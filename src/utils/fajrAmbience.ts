import {
  AMBIENCE_DUCKED_GAIN,
  AMBIENCE_NORMAL_GAIN,
  computeAmbienceTarget,
} from '../logic/ambienceControl';

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let breezeSource: AudioBufferSourceNode | null = null;
let breezeLfo: OscillatorNode | null = null;
let birdTimerId: number | null = null;
let isRunning = false;
let currentDucked = false;

function getOrCreateContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  return ctx;
}

function createSoftDawnAirBuffer(audioCtx: AudioContext): AudioBuffer {
  const durationSec = 5;
  const sampleRate = audioCtx.sampleRate;
  const length = sampleRate * durationSec;
  const buffer = audioCtx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  // Soft Brownian/Pink blend for warm, non-hissy outdoor dawn breeze
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let lastOut = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.12;
    lastOut = (lastOut + 0.03 * pink) / 1.03;
    data[i] = lastOut * 1.8;
  }

  // Crossfade loop boundary cleanly (first/last 0.15s)
  const fadeSamples = Math.floor(sampleRate * 0.15);
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    const startVal = data[i];
    const endVal = data[length - fadeSamples + i];
    data[i] = startVal * t + endVal * (1 - t);
    data[length - fadeSamples + i] = data[i];
  }

  return buffer;
}

function triggerSingleDistantChirp(audioCtx: AudioContext, destination: AudioNode, offsetSec: number) {
  const start = audioCtx.currentTime + offsetSec;
  const duration = 0.055 + Math.random() * 0.04;
  const baseFreq = 2600 + Math.random() * 1400;
  const endFreq = baseFreq + (Math.random() > 0.45 ? 550 : -450);

  const osc = audioCtx.createOscillator();
  const filter = audioCtx.createBiquadFilter();
  const env = audioCtx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(baseFreq, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1200, endFreq), start + duration);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(3400, start);

  // Very gentle distant amplitude so it stays calm and non-intrusive
  const peak = 0.016 + Math.random() * 0.012;
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(peak, start + duration * 0.25);
  env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  osc.connect(filter);
  filter.connect(env);
  env.connect(destination);

  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function scheduleNextBirdCall() {
  if (!isRunning || !ctx || !masterGain) return;

  const delayMs = 2800 + Math.random() * 5200;
  birdTimerId = window.setTimeout(() => {
    if (!isRunning || !ctx || !masterGain || ctx.state !== 'running') {
      scheduleNextBirdCall();
      return;
    }

    const chirpCount = Math.random() > 0.4 ? 2 : Math.random() > 0.7 ? 3 : 1;
    let offset = 0;
    for (let i = 0; i < chirpCount; i++) {
      triggerSingleDistantChirp(ctx, masterGain, offset);
      offset += 0.11 + Math.random() * 0.09;
    }

    scheduleNextBirdCall();
  }, delayMs);
}

export function syncFajrAmbience(params: {
  soundEnabled: boolean;
  fajrAmbienceEnabled: boolean;
  isVoiceActive: boolean;
}): void {
  const target = computeAmbienceTarget(params);
  currentDucked = target.ducked;

  if (!target.active) {
    stopFajrAmbience();
    return;
  }

  const audioCtx = getOrCreateContext();
  if (!audioCtx) return;

  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }

  if (!isRunning) {
    isRunning = true;

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    masterGain.gain.linearRampToValueAtTime(
      target.targetGain,
      audioCtx.currentTime + 0.6
    );
    masterGain.connect(audioCtx.destination);

    // Whisper-soft dawn air: shape out low-frequency hum and dim volume significantly
    const breezeHighpass = audioCtx.createBiquadFilter();
    breezeHighpass.type = 'highpass';
    breezeHighpass.frequency.setValueAtTime(140, audioCtx.currentTime);

    const breezeFilter = audioCtx.createBiquadFilter();
    breezeFilter.type = 'lowpass';
    breezeFilter.frequency.setValueAtTime(520, audioCtx.currentTime);

    const breezeGain = audioCtx.createGain();
    breezeGain.gain.setValueAtTime(0.022, audioCtx.currentTime);

    // Subtle slow breathing LFO on breeze filter
    breezeLfo = audioCtx.createOscillator();
    const lfoDepth = audioCtx.createGain();
    breezeLfo.type = 'sine';
    breezeLfo.frequency.setValueAtTime(0.08, audioCtx.currentTime);
    lfoDepth.gain.setValueAtTime(90, audioCtx.currentTime);
    breezeLfo.connect(lfoDepth);
    lfoDepth.connect(breezeFilter.frequency);
    breezeLfo.start();

    breezeSource = audioCtx.createBufferSource();
    breezeSource.buffer = createSoftDawnAirBuffer(audioCtx);
    breezeSource.loop = true;
    breezeSource.connect(breezeHighpass);
    breezeHighpass.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(masterGain);
    breezeSource.start();

    scheduleNextBirdCall();
  } else if (masterGain) {
    const now = audioCtx.currentTime;
    const desired = currentDucked ? AMBIENCE_DUCKED_GAIN : AMBIENCE_NORMAL_GAIN;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(desired, now, currentDucked ? 0.14 : 0.35);
  }
}

export function stopFajrAmbience(): void {
  isRunning = false;

  if (birdTimerId !== null) {
    window.clearTimeout(birdTimerId);
    birdTimerId = null;
  }

  if (breezeSource) {
    try {
      breezeSource.stop();
      breezeSource.disconnect();
    } catch {
      // Ignore already stopped
    }
    breezeSource = null;
  }

  if (breezeLfo) {
    try {
      breezeLfo.stop();
      breezeLfo.disconnect();
    } catch {
      // Ignore already stopped
    }
    breezeLfo = null;
  }

  if (masterGain) {
    try {
      masterGain.disconnect();
    } catch {
      // Ignore
    }
    masterGain = null;
  }
}
