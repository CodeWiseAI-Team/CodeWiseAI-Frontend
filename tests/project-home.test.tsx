// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import LiveApp from '../src/LiveApp';
import { useBrowserStorage } from './browserStorage';

beforeEach(useBrowserStorage);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const older = { projectName: 'Ankara', projectId: 'aaaaaaaa-0000-4000-8000-123456789abc', createdAt: '2026-12-10T08:00:00Z' };
const newer = { projectName: 'İzmir', projectId: 'bbbbbbbb-0000-4000-8000-123456789abc', createdAt: '2026-12-23T08:00:00Z' };
async function open() {
  const rows = [older, newer];
  const api = vi.fn(async (url: string, options: RequestInit) => {
    if (url === '/cw-api/auth/login') return Response.json({ email: 'test@example.org', viewId: 'test', remainingMs: 60000 });
    if (url === '/cw-api/auth/logout') return Response.json({});
    if (url === '/cw-api/projects') {
      if (options.method === 'POST') {
        const id = 'cccccccc-0000-4000-8000-123456789abc';
        const { projectName } = JSON.parse(String(options.body));
        rows.push({ projectName, projectId: id, createdAt: '2026-12-24T09:00:00Z' });
        return Response.json(id);
      }
      return Response.json(rows);
    }
    if (url.endsWith('/analyses')) return Response.json([]);
    throw new Error('Beklenmeyen istek');
  });
  vi.stubGlobal('fetch', api);
  render(<LiveApp />);
  fireEvent.change(screen.getByLabelText('E-posta'), { target: { value: 'test@example.org' } });
  fireEvent.change(screen.getByLabelText('Şifre'), { target: { value: 'test' } });
  fireEvent.click(screen.getByText('Giriş yap'));
  await screen.findByRole('article', { name: 'İzmir' });
  return api;
}
const names = () => screen.queryAllByRole('article').map(el => el.getAttribute('aria-label'));
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const search = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });

it('Türkçe ad veya kısa kimlikle yerelde filtreler ve boş sonucu temizler', async () => {
  const api = await open();
  search(' izMiR ');
  expect(names()).toEqual(['İzmir']);
  search('#AAAAAA');
  expect(names()).toEqual(['Ankara']);
  search('olmayan');
  expect(names()).toHaveLength(0);
  click('Aramayı temizle');
  expect(names()).toEqual(['İzmir', 'Ankara']);
  expect(api).toHaveBeenCalledTimes(2);
});

it('kayıtları tarihe ve ada göre sıralar, son eklenenlerin sırasını bozmaz', async () => {
  await open();
  const sort = screen.getByLabelText('Projeleri sırala');
  for (const value of ['name', 'old', 'new']) {
    fireEvent.change(sort, { target: { value } });
    expect(names()).toEqual(value === 'new' ? ['İzmir', 'Ankara'] : ['Ankara', 'İzmir']);
  }
  const recent = screen.getByRole('region', { name: 'Son eklenen projeler' });
  expect(within(recent).getAllByRole('button')[0].textContent).toContain('İzmir');
});

it('menü daraldığında ve görünüm değiştiğinde arama ile proje taslağını korur', async () => {
  const api = await open();
  search('ankara');
  click('Yeni proje');
  const input = screen.getByLabelText('Yeni proje adı') as HTMLInputElement;
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: 'Taslak' } });
  click('Menüyü daralt');
  click('Liste görünümü');
  expect(screen.getByRole('button', { name: 'Liste görünümü', pressed: true })).toBeTruthy();
  click('Menüyü genişlet');
  click('Kart görünümü');
  expect(input.value).toBe('Taslak');
  expect(names()).toEqual(['Ankara']);
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(screen.queryByLabelText('Yeni proje adı')).toBeNull();
  expect(api).toHaveBeenCalledTimes(2);
});

it('yeni projeyi yalnız bir kez kaydeder ve eski filtreyi sıfırlar', async () => {
  const api = await open();
  search('İzmir');
  click('Yeni proje');
  fireEvent.change(screen.getByLabelText('Yeni proje adı'), { target: { value: ' Ordu ' } });
  click('Proje oluştur');
  await screen.findByRole('article', { name: 'Ordu' });
  expect(names()).toEqual(['Ordu', 'İzmir', 'Ankara']);
  expect(api.mock.calls.filter(([path, opts]) => path.endsWith('/projects') && opts.method === 'POST')).toHaveLength(1);
});

it('son eklenenlerden seçilen projenin analizlerini kendi kimliğiyle açar', async () => {
  const api = await open();
  click(/İzmir projesini aç/);
  await screen.findByText('Bu projede henüz analiz yok.');
  expect(api.mock.calls.at(-1)?.[0]).toBe('/cw-api/projects/' + newer.projectId + '/analyses');
  click('Menüyü daralt');
  click('Geçmiş 0');
  expect(screen.getByRole('button', { name: 'Geçmiş 0' }).getAttribute('aria-current')).toBe('location');
});

it('liste görünümünden rapora gider, dönüşte yeniden listeler ve çıkışta projeleri kaldırır', async () => {
  const api = await open();
  click('Liste görünümü');
  click(/Ankara için analizleri aç/);
  await screen.findByText('Bu projede henüz analiz yok.');
  expect(api.mock.calls.at(-1)?.[0]).toBe('/cw-api/projects/' + older.projectId + '/analyses');
  click('Tüm projeler');
  await screen.findByRole('article', { name: 'Ankara' });
  click('Çıkış yap');
  expect(await screen.findByText('Giriş yap')).toBeTruthy();
  expect(names()).toEqual([]);
  expect(localStorage.length + sessionStorage.length).toBe(0);
});
