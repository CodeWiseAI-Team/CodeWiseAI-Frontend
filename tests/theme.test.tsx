// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ThemeSwitch, { initializeTheme } from '../src/ThemeSwitch';
import LiveApp from '../src/LiveApp';
import { useBrowserStorage } from './browserStorage';

beforeEach(useBrowserStorage);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
});

function choose(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

it('ilk ziyarette ve bozuk bir tercih varsa gündüz modunu açar', () => {
  initializeTheme();
  expect(document.documentElement.dataset.theme).toBe('light');
  localStorage.setItem('codewise.theme', 'invalid');
  initializeTheme();
  render(<ThemeSwitch />);
  expect(screen.getByRole('button', { name: 'Gündüz', pressed: true })).toBeTruthy();
  expect(localStorage.getItem('codewise.theme')).toBe('invalid');
});

it('girişte formu korur, tarayıcıda yalnız temayı saklar ve yeniden açıldığında uygular', () => {
  initializeTheme();
  render(<LiveApp />);
  const email = screen.getByLabelText('E-posta') as HTMLInputElement;
  fireEvent.change(email, { target: { value: 'demo@example.org' } });
  choose('Gece');
  expect(email.value).toBe('demo@example.org');
  expect(localStorage.length).toBe(1);
  expect(localStorage.getItem('codewise.theme')).toBe('dark');
  cleanup();
  delete document.documentElement.dataset.theme;
  initializeTheme();
  render(<LiveApp />);
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(screen.getByRole('button', { name: 'Gece', pressed: true })).toBeTruthy();
  choose('Gündüz');
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(localStorage.getItem('codewise.theme')).toBe('light');
});

it('depolama izni yoksa sekmede çalışmaya devam eder', () => {
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Kapalı'); });
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Kapalı'); });
  initializeTheme();
  render(<ThemeSwitch />);
  choose('Gece');
  expect(read).toHaveBeenCalledWith('codewise.theme');
  expect(write).toHaveBeenCalledWith('codewise.theme', 'dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  cleanup();
  render(<ThemeSwitch />);
  expect(screen.getByRole('button', { name: 'Gece', pressed: true })).toBeTruthy();
});

it('başka sekmedeki tema değişikliğini alır, ilgisiz kayıtları yok sayar', () => {
  initializeTheme();
  render(<ThemeSwitch />);
  fireEvent(window, new StorageEvent('storage', { key: 'codewise.theme', newValue: 'dark' }));
  fireEvent(window, new StorageEvent('storage', { key: 'test', newValue: 'light' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(screen.getByRole('button', { name: 'Gece', pressed: true })).toBeTruthy();
});
