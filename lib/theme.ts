export const THEME_KEY = 'mono-theme';
export const SYSTEM_DARK = '(prefers-color-scheme: dark)';

// Run before the first paint, including when local storage is unavailable.
export const themeScript = `
  (function () {
    var theme;
    try { theme = localStorage.getItem('${THEME_KEY}') } catch {}
    var dark = theme === 'dark' || (theme !== 'light' && matchMedia('${SYSTEM_DARK}').matches);
    document.documentElement.classList.add(dark ? 'dark' : 'light');
  })();
`;
