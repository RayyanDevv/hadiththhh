export interface AmbienceTarget {
  active: boolean;
  ducked: boolean;
  targetGain: number;
}

export const AMBIENCE_NORMAL_GAIN = 0.85;
export const AMBIENCE_DUCKED_GAIN = 0.2;

export function computeAmbienceTarget(params: {
  soundEnabled: boolean;
  fajrAmbienceEnabled: boolean;
  isVoiceActive: boolean;
}): AmbienceTarget {
  const { soundEnabled, fajrAmbienceEnabled, isVoiceActive } = params;
  if (!soundEnabled || !fajrAmbienceEnabled) {
    return {
      active: false,
      ducked: false,
      targetGain: 0,
    };
  }

  return {
    active: true,
    ducked: isVoiceActive,
    targetGain: isVoiceActive ? AMBIENCE_DUCKED_GAIN : AMBIENCE_NORMAL_GAIN,
  };
}
