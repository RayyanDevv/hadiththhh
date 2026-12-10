import { Exercise } from '../data/hadithJibril';

export type VoiceId = 'Charon' | 'Fenrir' | 'Puck';
export type VoiceSource = 'neural' | 'gemini';

export interface VoiceOption {
  id: VoiceId;
  label: string;
}

export interface VoiceSourceOption {
  id: VoiceSource;
  label: string;
  hint: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'Charon', label: 'صوت عميق وقور' },
  { id: 'Fenrir', label: 'صوت جهوري قوي' },
  { id: 'Puck', label: 'صوت دافئ هادئ' },
];

export const VOICE_SOURCE_OPTIONS: VoiceSourceOption[] = [
  {
    id: 'neural',
    label: 'صوت عربي طبيعي مجاني (بدون حدود)',
    hint: 'جودة احترافية واضحة للفصحى تعمل دائماً دون حصة أو بطاقة بنكية',
  },
  {
    id: 'gemini',
    label: 'صوت Gemini السحابي',
    hint: 'قراءة عبر Gemini API (تخضع لحصة المفتاح المتاحة)',
  },
];

export function normalizeVoiceSource(value: unknown): VoiceSource {
  return value === 'gemini' ? 'gemini' : 'neural';
}

export interface SpokenQuery {
  text: string;
  styleMode: 'prompt' | 'hadith' | 'word';
}

export function buildSpokenQuery(exercise: Exercise): SpokenQuery {
  return {
    text: exercise.instruction,
    styleMode: 'prompt',
  };
}
