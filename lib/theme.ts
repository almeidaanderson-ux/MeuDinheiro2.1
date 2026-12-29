'use client';

import { THEME_KEY } from './finance';

const themeListeners = new Set<() => void>();

export function subscribeTheme(listener: () => void) {
  themeListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY) {
      const dark = e.newValue === 'dark';
      document.documentElement.classList.toggle('dark', dark);
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    themeListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function getThemeSnapshot(): boolean {
  return document.documentElement.classList.contains('dark');
}

export function getServerThemeSnapshot(): boolean {
  return false;
}

export function toggleAppTheme(): boolean {
  const nextDark = !document.documentElement.classList.contains('dark');
  document.documentElement.classList.toggle('dark', nextDark);
  try {
    localStorage.setItem(THEME_KEY, nextDark ? 'dark' : 'light');
  } catch {
    // Ignore storage errors
  }
  themeListeners.forEach((listener) => listener());
  return nextDark;
}
