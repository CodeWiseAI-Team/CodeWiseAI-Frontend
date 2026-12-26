/// <reference types="vitest/jsdom" />
import { vi } from 'vitest';

// Her test jsdom'un kendi depolama alanlarını kullanır. Node'un disk ayarlarına bağlı kalmaz.
export function useBrowserStorage() {
  const { localStorage, sessionStorage } = jsdom.window;
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('sessionStorage', sessionStorage);
}
