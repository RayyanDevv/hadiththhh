export function requestDesktopFullscreen(): void {
  if (typeof document === 'undefined') return;
  try {
    const doc = document as Document & { webkitFullscreenEnabled?: boolean };
    if (doc.fullscreenEnabled === false || doc.webkitFullscreenEnabled === false) return;
    if (document.fullscreenElement) return;
    if (
      typeof navigator !== 'undefined' &&
      'userActivation' in navigator &&
      navigator.userActivation &&
      !navigator.userActivation.isActive
    ) {
      return;
    }
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const maybePromise =
      typeof el?.requestFullscreen === 'function'
        ? el.requestFullscreen()
        : typeof el?.webkitRequestFullscreen === 'function'
        ? el.webkitRequestFullscreen()
        : undefined;

    if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
      (maybePromise as Promise<void>).catch(() => {});
    }
  } catch {
    // Ignore blocked or unsupported fullscreen environments safely (e.g., sandboxed iframes)
  }
}
