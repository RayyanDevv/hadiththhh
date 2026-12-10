export type ButtonHoverSoundKind = 'hover' | 'hoverStart';

const START_BUTTON_PATTERNS = [
  'ابدأ التعلّم',
  'واصل التعلّم',
  'ابدأ الآن',
  'ابدأ الحفظ',
  'واصل الحفظ',
  'ابدأ الرحلة',
  'ابدأ جلسة اليوم',
  'ابدأ الأسئلة',
  'التمرين السريع',
];

export function classifyButtonHoverKind(
  buttonText: string,
  explicitAttr?: string | null
): ButtonHoverSoundKind {
  if (explicitAttr === 'start') {
    return 'hoverStart';
  }
  const normalized = buttonText.trim();
  for (const phrase of START_BUTTON_PATTERNS) {
    if (normalized.includes(phrase)) {
      return 'hoverStart';
    }
  }
  return 'hover';
}
