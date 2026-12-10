import type { VoiceId, VoiceSource } from '../logic/speechPrompt';
import type { WordTiming } from '../logic/wordTimestamps';

export type VoiceStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface VoicePlaybackState {
  status: VoiceStatus;
  activeKey: string | null;
  errorMessage: string | null;
  isRateLimit?: boolean;
}

const blobUrlCache = new Map<string, string>();
const timestampsCache = new Map<string, WordTiming[]>();
const STORAGE_AUDIO_PREFIX = 'hadithduo_audio_v1:';
const STORAGE_TS_PREFIX = 'hadithduo_ts_v1:';
const MAX_LOCAL_AUDIO_BYTES = 450_000; // Stay safely under browser 5MB localStorage quota

let activeAudio: HTMLAudioElement | null = null;
let activeAbortController: AbortController | null = null;
let activeSyncRafId = 0;

interface ActivePlaybackContext {
  audio: HTMLAudioElement;
  keyId: string;
  pauseTriggered: boolean;
  startSyncLoop: () => void;
  onStateChange: (state: VoicePlaybackState) => void;
}
let activePlaybackContext: ActivePlaybackContext | null = null;

function hashKey(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function makeCacheKey(
  text: string,
  voiceName: VoiceId,
  voiceSource: VoiceSource,
  styleMode: string
): string {
  return `${voiceSource}:${voiceName}:${styleMode}:${text.trim()}`;
}

function readStoredAudioUrl(cacheKey: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${STORAGE_AUDIO_PREFIX}${hashKey(cacheKey)}`);
    return raw && raw.startsWith('data:audio/') ? raw : null;
  } catch {
    return null;
  }
}

function storeAudioBlob(cacheKey: string, blob: Blob) {
  if (blob.size > MAX_LOCAL_AUDIO_BYTES) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage || typeof FileReader === 'undefined') {
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== 'string') return;
      try {
        window.localStorage.setItem(
          `${STORAGE_AUDIO_PREFIX}${hashKey(cacheKey)}`,
          reader.result
        );
      } catch {
        // Evict older audio entries on quota pressure
        try {
          for (let i = window.localStorage.length - 1; i >= 0; i--) {
            const k = window.localStorage.key(i);
            if (k?.startsWith(STORAGE_AUDIO_PREFIX)) {
              window.localStorage.removeItem(k);
            }
          }
          window.localStorage.setItem(
            `${STORAGE_AUDIO_PREFIX}${hashKey(cacheKey)}`,
            reader.result
          );
        } catch {
          // Ignore if storage unavailable
        }
      }
    };
    reader.readAsDataURL(blob);
  } catch {
    // Ignore storage failures
  }
}

export function getCachedWordTimestamps(
  text: string,
  voiceName: VoiceId,
  voiceSource: VoiceSource = 'neural',
  styleMode: 'prompt' | 'hadith' | 'word' = 'hadith'
): WordTiming[] | null {
  const cacheKey = makeCacheKey(text, voiceName, voiceSource, styleMode);
  const mem = timestampsCache.get(cacheKey);
  if (mem) return mem;

  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${STORAGE_TS_PREFIX}${hashKey(cacheKey)}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WordTiming[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      timestampsCache.set(cacheKey, parsed);
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function storeWordTimestamps(cacheKey: string, timings: WordTiming[]) {
  timestampsCache.set(cacheKey, timings);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      `${STORAGE_TS_PREFIX}${hashKey(cacheKey)}`,
      JSON.stringify(timings)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function stopSyncLoop() {
  if (activeSyncRafId) {
    window.cancelAnimationFrame(activeSyncRafId);
    activeSyncRafId = 0;
  }
}

export function stopVoicePlayback() {
  stopSyncLoop();
  activePlaybackContext = null;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
}

export async function resumeVoicePlayback(): Promise<boolean> {
  const ctx = activePlaybackContext;
  if (!ctx || !activeAudio || activeAudio !== ctx.audio) {
    return false;
  }
  try {
    ctx.onStateChange({ status: 'playing', activeKey: ctx.keyId, errorMessage: null });
    await ctx.audio.play();
    ctx.startSyncLoop();
    return true;
  } catch {
    ctx.onStateChange({
      status: 'idle',
      activeKey: null,
      errorMessage: null,
    });
    return false;
  }
}

export async function playArabicVoice(params: {
  text: string;
  voiceName: VoiceId;
  voiceSource?: VoiceSource;
  styleMode?: 'prompt' | 'hadith' | 'word';
  keyId?: string;
  requestTimestamps?: boolean;
  pauseAtRatio?: number;
  onPausedAtSlice?: (pausedAtSec: number, durationSec: number) => void;
  onStateChange: (state: VoicePlaybackState) => void;
  onTimeUpdate?: (currentTimeSec: number, durationSec: number) => void;
  onTimestampsReady?: (timings: WordTiming[]) => void;
  onEnded?: () => void;
}): Promise<void> {
  const {
    text,
    voiceName,
    voiceSource = 'neural',
    styleMode = 'hadith',
    keyId = text,
    requestTimestamps = false,
    pauseAtRatio,
    onPausedAtSlice,
    onStateChange,
    onTimeUpdate,
    onTimestampsReady,
    onEnded,
  } = params;
  const trimmed = text.trim();
  if (!trimmed) return;

  stopVoicePlayback();

  const cacheKey = makeCacheKey(trimmed, voiceName, voiceSource, styleMode);
  const controller = new AbortController();
  activeAbortController = controller;

  const ensureWordTimestamps = async (durationSec?: number) => {
    if (!requestTimestamps || !onTimestampsReady) return;
    const cached = getCachedWordTimestamps(trimmed, voiceName, voiceSource, styleMode);
    if (cached) {
      if (!controller.signal.aborted) {
        onTimestampsReady(cached);
      }
      return;
    }

    try {
      const tsResponse = await fetch('/api/tts/timestamps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          voiceName,
          voiceSource,
          styleMode,
          durationSec,
        }),
        signal: controller.signal,
      });
      if (!tsResponse.ok || controller.signal.aborted) return;
      const payload = (await tsResponse.json()) as { words?: WordTiming[] };
      if (
        Array.isArray(payload.words) &&
        payload.words.length > 0 &&
        !controller.signal.aborted
      ) {
        storeWordTimestamps(cacheKey, payload.words);
        onTimestampsReady(payload.words);
      }
    } catch {
      // Weighted duration fallback continues seamlessly if transcription is unavailable
    }
  };

  const playUrl = async (audioSrc: string) => {
    if (controller.signal.aborted) return;

    const audio = new Audio(audioSrc);
    activeAudio = audio;

    const ctx: ActivePlaybackContext = {
      audio,
      keyId,
      pauseTriggered: false,
      startSyncLoop: () => {},
      onStateChange,
    };

    const startSyncLoop = () => {
      stopSyncLoop();
      const tick = () => {
        if (activeAudio !== audio || controller.signal.aborted) return;
        const curr = audio.currentTime || 0;
        const dur = Number.isFinite(audio.duration) ? audio.duration : 0;

        if (
          typeof pauseAtRatio === 'number' &&
          pauseAtRatio > 0 &&
          pauseAtRatio < 0.95 &&
          !ctx.pauseTriggered &&
          dur > 0 &&
          curr >= dur * pauseAtRatio
        ) {
          ctx.pauseTriggered = true;
          audio.pause();
          stopSyncLoop();
          onTimeUpdate?.(curr, dur);
          onStateChange({ status: 'paused', activeKey: keyId, errorMessage: null });
          onPausedAtSlice?.(curr, dur);
          return;
        }

        onTimeUpdate?.(curr, dur);
        if (!audio.paused && !audio.ended) {
          activeSyncRafId = window.requestAnimationFrame(tick);
        }
      };
      activeSyncRafId = window.requestAnimationFrame(tick);
    };

    ctx.startSyncLoop = startSyncLoop;
    activePlaybackContext = ctx;

    audio.onloadedmetadata = () => {
      if (activeAudio !== audio || controller.signal.aborted) return;
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      onTimeUpdate?.(audio.currentTime || 0, dur);
      void ensureWordTimestamps(dur > 0 ? dur : undefined);
    };

    audio.onended = () => {
      stopSyncLoop();
      if (activeAudio === audio) {
        activeAudio = null;
        activePlaybackContext = null;
        onStateChange({ status: 'idle', activeKey: null, errorMessage: null });
        onEnded?.();
      }
    };

    audio.onerror = () => {
      stopSyncLoop();
      if (activeAudio === audio) {
        activeAudio = null;
        activePlaybackContext = null;
        onStateChange({
          status: 'error',
          activeKey: null,
          errorMessage: 'تعذر تشغيل الملف الصوتي.',
        });
      }
    };

    try {
      onStateChange({ status: 'playing', activeKey: keyId, errorMessage: null });
      const cachedTs = getCachedWordTimestamps(trimmed, voiceName, voiceSource, styleMode);
      if (cachedTs && onTimestampsReady) {
        onTimestampsReady(cachedTs);
      }
      await audio.play();
      startSyncLoop();
    } catch (err) {
      stopSyncLoop();
      if (controller.signal.aborted) return;
      activeAudio = null;
      const isAutoplayBlocked =
        err instanceof DOMException && err.name === 'NotAllowedError';
      onStateChange({
        status: isAutoplayBlocked ? 'idle' : 'error',
        activeKey: null,
        errorMessage: isAutoplayBlocked ? null : 'اضغط على استمع لتشغيل الصوت.',
      });
    }
  };

  const cachedUrl = blobUrlCache.get(cacheKey) ?? readStoredAudioUrl(cacheKey);
  if (cachedUrl) {
    blobUrlCache.set(cacheKey, cachedUrl);
    await playUrl(cachedUrl);
    return;
  }

  onStateChange({ status: 'loading', activeKey: keyId, errorMessage: null });

  try {
    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: trimmed, voiceName, voiceSource, styleMode }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let msg = 'تعذر توليد الصوت حالياً.';
      try {
        const data = (await response.json()) as { error?: string };
        if (data.error) msg = data.error;
      } catch {
        // Use default message
      }
      if (!controller.signal.aborted) {
        onStateChange({
          status: 'error',
          activeKey: null,
          errorMessage: msg,
          isRateLimit: response.status === 429,
        });
      }
      return;
    }

    const blob = await response.blob();
    if (controller.signal.aborted) return;

    storeAudioBlob(cacheKey, blob);
    const objectUrl = URL.createObjectURL(blob);
    blobUrlCache.set(cacheKey, objectUrl);
    await playUrl(objectUrl);
  } catch (err) {
    if (controller.signal.aborted) return;
    if (err instanceof DOMException && err.name === 'AbortError') return;
    onStateChange({
      status: 'error',
      activeKey: null,
      errorMessage: 'تعذر الاتصال بخدمة الصوت.',
    });
  }
}
