export type AppView = 'hero' | 'stages' | 'settings' | 'reader';

export function parseAppViewFromHash(hash: string): AppView {
  const normalized = hash.trim().split('?')[0].toLowerCase();
  if (normalized === '#/stages' || normalized === '#stages') {
    return 'stages';
  }
  if (normalized === '#/settings' || normalized === '#settings') {
    return 'settings';
  }
  if (normalized === '#/reader' || normalized === '#reader') {
    return 'reader';
  }
  return 'hero';
}

export function getHashForView(view: AppView): string {
  switch (view) {
    case 'stages':
      return '#/stages';
    case 'settings':
      return '#/settings';
    case 'reader':
      return '#/reader';
    default:
      return '#/';
  }
}

export function parseInitialAppView(hash: string, pathname = '/'): AppView {
  if (hash && hash !== '#/' && hash !== '#') {
    return parseAppViewFromHash(hash);
  }
  const cleanPath = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (cleanPath === '/stages') return 'stages';
  if (cleanPath === '/settings') return 'settings';
  if (cleanPath === '/reader') return 'reader';
  return parseAppViewFromHash(hash);
}
