import { THEME_PRELOAD_LOCAL_KEY } from './constants.js';

/**
 * Theme manager supporting 'light' (default), 'dark', and 'system'.
 * Mirrors the theme mode into localStorage so theme-preload.js can apply
 * it synchronously before first paint without flashing white in dark mode.
 */

export function normalizeThemeMode(mode) {
  if (mode === 'dark' || mode === 'system' || mode === 'light') return mode;
  return 'light';
}

export function resolveEffectiveTheme(mode, prefersDark = false) {
  const normalized = normalizeThemeMode(mode);
  if (normalized === 'system') {
    return prefersDark ? 'dark' : 'light';
  }
  return normalized;
}

function mirrorThemeModeForPreload(mode) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_PRELOAD_LOCAL_KEY, mode);
    }
  } catch {
    // ignore in non-browser or restricted environments
  }
}

export function createThemeController(initialMode = 'light', onEffectiveChange) {
  let currentMode = normalizeThemeMode(initialMode);
  const mq =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  function apply() {
    mirrorThemeModeForPreload(currentMode);
    const effective = resolveEffectiveTheme(currentMode, Boolean(mq?.matches));
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.theme = effective;
      document.documentElement.dataset.themeMode = currentMode;
      document.documentElement.style.colorScheme = effective;
    }
    onEffectiveChange?.(effective, currentMode);
    return effective;
  }

  const onMediaChange = () => {
    if (currentMode === 'system') apply();
  };

  if (mq) {
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onMediaChange);
    } else if (typeof mq.addListener === 'function') {
      mq.addListener(onMediaChange);
    }
  }

  apply();

  return {
    setMode(nextMode) {
      currentMode = normalizeThemeMode(nextMode);
      return apply();
    },
    getMode() {
      return currentMode;
    },
    getEffective() {
      return resolveEffectiveTheme(currentMode, Boolean(mq?.matches));
    },
    destroy() {
      if (!mq) return;
      if (typeof mq.removeEventListener === 'function') {
        mq.removeEventListener('change', onMediaChange);
      } else if (typeof mq.removeListener === 'function') {
        mq.removeListener(onMediaChange);
      }
    },
  };
}
