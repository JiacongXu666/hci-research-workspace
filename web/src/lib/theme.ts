import { useSyncExternalStore } from 'react';

/**
 * Colour theme (Version C). The choice is per browser (localStorage), not
 * per account: it is about the screen someone is looking at. "system"
 * follows the OS setting live. index.html applies the same rule before the
 * first paint, so a dark-mode user never sees a white flash.
 */
export type ThemePref = 'light' | 'dark' | 'system';

const KEY = 'rw-theme-d';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

export function readThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export const resolveTheme = (pref: ThemePref) => (pref === 'system' ? (media.matches ? 'dark' : 'light') : pref);

function apply() {
  document.documentElement.dataset.theme = resolveTheme(readThemePref());
  listeners.forEach((l) => l());
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* private mode: still switch for this page */
  }
  apply();
}

media.addEventListener('change', () => {
  if (readThemePref() === 'system') apply();
});
// Another tab changed the theme.
window.addEventListener('storage', (e) => {
  if (e.key === KEY) apply();
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The saved choice (light / dark / system); re-renders when it changes. */
export function useThemePref() {
  return useSyncExternalStore(subscribe, readThemePref);
}

/** The theme actually on screen; re-renders when it changes. */
export function useResolvedTheme() {
  return useSyncExternalStore(subscribe, () => resolveTheme(readThemePref()));
}
