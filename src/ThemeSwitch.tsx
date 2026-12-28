import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';
const key = 'codewise.theme';

function parse(value: string | null): Theme {
  return value === 'dark' ? 'dark' : 'light';
}

// Seçimi ilk React çiziminden önce uygula. Depolama engelliyse sekme içinde çalışır.
export function initializeTheme() {
  let theme: Theme = 'light';
  try { theme = parse(window.localStorage.getItem(key)); } catch { /* Varsayılan gündüz. */ }
  document.documentElement.dataset.theme = theme;
}

export default function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>(() => parse(document.documentElement.dataset.theme ?? null));

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== key && event.key !== null) return;
      const next = parse(event.newValue);
      document.documentElement.dataset.theme = next;
      setTheme(next);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function choose(next: Theme) {
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try { window.localStorage.setItem(key, next); } catch { /* Oturum boyunca seçimi koru. */ }
  }

  return <div className="theme-switch" role="group" aria-label="Tema">
    <button type="button" aria-pressed={theme === 'light'} onClick={() => choose('light')}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" />
      </svg>Gündüz
    </button>
    <button type="button" aria-pressed={theme === 'dark'} onClick={() => choose('dark')}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20.9 13.6a9 9 0 0 1-10.5-10.5 9 9 0 1 0 10.5 10.5Z" />
      </svg>Gece
    </button>
  </div>;
}
