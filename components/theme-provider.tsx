'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import { SYSTEM_DARK, THEME_KEY } from '@/lib/theme';

type Theme = 'dark' | 'light' | 'system';

const ThemeContext = createContext({
  theme: 'system' as Theme,
  isDark: false,
  changeTheme: (_theme: Theme) => {},
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>();
  const [systemDark, setSystemDark] = useState(false);
  const isDark = theme === 'system' ? systemDark : theme === 'dark';

  useEffect(() => {
    const media = window.matchMedia(SYSTEM_DARK);
    const syncSystem = () => setSystemDark(media.matches);
    function syncTheme() {
      try {
        const saved = localStorage.getItem(THEME_KEY);
        setTheme(saved === 'light' || saved === 'dark' ? saved : 'system');
      } catch { setTheme('system'); }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY || event.key === null) syncTheme();
    };
    syncTheme();
    syncSystem();
    media.addEventListener('change', syncSystem);
    window.addEventListener('storage', onStorage);
    return () => {
      media.removeEventListener('change', syncSystem);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    // The inline layout script sets the initial scheme before hydration.
    if (!theme) return;
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.classList.toggle('light', !isDark);
  }, [theme, isDark]);

  function changeTheme(next: Theme) {
    setTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* Session only. */ }
  }

  return (
    <ThemeContext.Provider value={{ theme: theme ?? 'system', isDark, changeTheme, toggleTheme: () => changeTheme(isDark ? 'light' : 'dark') }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemePicker() {
  const { isDark, toggleTheme } = useTheme();
  const title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button className="sidebar-icon-button theme-toggle" aria-label={title} title={title} onClick={toggleTheme}>
      {isDark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
