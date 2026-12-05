// Synchronous theme preload script (loaded in <head> before first paint to prevent white flash in dark mode).
// External script file so it strictly obeys Chrome MV3 CSP (no inline scripts).
(() => {
  try {
    const mode = localStorage.getItem('promptLensThemeMode') || 'light';
    const prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const effective =
      mode === 'dark' ? 'dark' : mode === 'system' ? (prefersDark ? 'dark' : 'light') : 'light';
    document.documentElement.dataset.theme = effective;
    document.documentElement.dataset.themeMode = mode;
    document.documentElement.style.colorScheme = effective;
  } catch {
    // Fallback to default light theme
  }
})();
