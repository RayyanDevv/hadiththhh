import { classifyButtonHoverKind } from '../logic/hoverClassifier';
import { playSoundEffect, unlockSoundEffects } from './sound';

export function attachGlobalButtonHoverSounds(
  isSoundEnabled: () => boolean
): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  const handlePointerOver = (event: PointerEvent) => {
    if (!isSoundEnabled()) return;
    if (event.pointerType === 'touch') return;

    const target = event.target as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') return;

    const button = target.closest('button, [role="button"]') as HTMLElement | null;
    if (!button) return;

    if (
      (button as HTMLButtonElement).disabled ||
      button.getAttribute('aria-disabled') === 'true'
    ) {
      return;
    }

    const related = event.relatedTarget as Node | null;
    if (related && button.contains(related)) {
      return;
    }

    const kind = classifyButtonHoverKind(
      button.textContent ?? '',
      button.getAttribute('data-hover-sound')
    );
    playSoundEffect(kind, true);
  };

  const handleUnlock = () => {
    if (isSoundEnabled()) {
      unlockSoundEffects();
    }
  };

  document.addEventListener('pointerover', handlePointerOver, true);
  window.addEventListener('pointerdown', handleUnlock, { passive: true });
  window.addEventListener('keydown', handleUnlock, { passive: true });

  return () => {
    document.removeEventListener('pointerover', handlePointerOver, true);
    window.removeEventListener('pointerdown', handleUnlock);
    window.removeEventListener('keydown', handleUnlock);
  };
}
