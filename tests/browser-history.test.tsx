// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import LiveApp from '../src/LiveApp';
import { useBrowserStorage } from './browserStorage';
import example from '../src/data/analiz-ornegi.json';

const pid = '11223344-0000-4000-8000-123456789abc';
const sid = '87654321-0000-4000-8000-123456789abc';
const other = '33333333-0000-4000-8000-123456789abc';
const createdAt = '2026-12-31T10:00:00Z';
const account = { email: 'test@example.org', viewId: 'yalniz-sunucu', remainingMs: 60000 };
const project = { projectId: pid, projectName: 'Kargo', createdAt };
const path = '/cw-api/projects/' + pid + '/analyses';
const latest = { analysisId: 'aaaaaaaa-0000-4000-8000-123456789abc', originalFileName: 'son.zip', status: 'Completed', createdAt };
const old = { ...latest, analysisId: 'bbbbbbbb-0000-4000-8000-123456789abc', originalFileName: 'eski.zip' };
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const input = () => screen.getByRole('textbox', { name: 'Sorun' }) as HTMLTextAreaElement;
const conversations = () => within(screen.getByRole('region', { name: 'Proje sohbetleri' }));
const report = (entry = latest) => ({ ...entry, projectId: pid, analysisResult: example });

async function traverse(direction: 'back' | 'forward' = 'back') {
  await act(async () => {
    await new Promise<void>(resolve => {
      window.addEventListener('popstate', () => resolve(), { once: true });
      window.history[direction]();
    });
  });
}

function setup() {
  const api = vi.fn(async (url: string, _init: RequestInit) => {
    if (url === '/cw-api/auth/login' || url === '/cw-api/auth/session') return Response.json(account);
    if (url === '/cw-api/auth/logout') return Response.json({});
    if (url === '/cw-api/projects') return Response.json([project]);
    if (url === path) return Response.json([latest, old]);
    if (url === path + '/' + latest.analysisId) return Response.json(report());
    if (url === path + '/' + old.analysisId) return Response.json(report(old));
    if (url === '/cw-api/chat/sessions') return Response.json([
      { projectId: pid, sessionId: sid, createdAt }, { projectId: other, sessionId: other, createdAt },
    ]);
    if (url === '/cw-api/chat/sessions/' + sid + '/messages')
      return Response.json([{ sessionId: sid, role: 0, content: 'Özel soru' }, { sessionId: sid, role: 1, content: 'Özel yanıt' }]);
    throw new Error(url);
  });
  vi.stubGlobal('fetch', api);
  return api;
}
async function login() {
  fireEvent.change(screen.getByLabelText('E-posta'), { target: { value: account.email } });
  fireEvent.change(screen.getByLabelText('Şifre'), { target: { value: 'deneme' } });
  click('Giriş yap');
  await screen.findByText('Kargo');
}
async function open() {
  const api = setup();
  render(<LiveApp />);
  await login();
  click(/Kargo için analizleri/);
  await screen.findByText(/Asistanın kullandığı son rapor/);
  return api;
}

beforeEach(() => { useBrowserStorage(); window.history.replaceState(null, ''); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('projeler, proje ve rapor arasında geri ve ileri gider, aynı ekranı iki kez eklemez', async () => {
  const api = await open();
  click('Risk raporu');
  await screen.findByText('son.zip · Tamamlandı', { selector: 'h2' });
  const length = window.history.length;
  click('Risk raporu');
  expect(window.history.length).toBe(length);
  await traverse();
  expect(screen.queryByRole('region', { name: 'Analiz durumu' })).toBeNull();
  expect(screen.getByText('Proje analizi').getAttribute('aria-current')).toBe('location');
  await traverse();
  await screen.findByRole('heading', { name: /Projelerim/ });
  expect(sessionStorage.getItem('codewise.screen')).toBe('home');
  await traverse('forward');
  await screen.findByText(/Asistanın kullandığı son rapor/);
  await traverse('forward');
  await screen.findByText('son.zip · Tamamlandı', { selector: 'h2' });
  expect(api.mock.calls.filter(([, opts]) => opts.method === 'POST')).toHaveLength(1);
});

it('geçmişte açılan raporun kimliğini ve Geçmiş görünümünü geri getirir', async () => {
  await open();
  click('Geçmiş 2');
  click(/eski.zip .* kaydını aç/);
  await screen.findByText('eski.zip · Tamamlandı', { selector: 'h2' });
  click(/son.zip .* kaydını aç/);
  await screen.findByText('son.zip · Tamamlandı', { selector: 'h2' });
  await traverse();
  await screen.findByText('eski.zip · Tamamlandı', { selector: 'h2' });
  await traverse();
  expect(screen.getByRole('button', { name: 'Geçmiş 2' }).getAttribute('aria-current')).toBe('location');
  expect(screen.queryByRole('region', { name: 'Analiz durumu' })).toBeNull();
});

it('sol menüden veya genişleterek açılan Sohbetler aynı projeyi ve taslağı korur', async () => {
  const api = await open();
  click('Asistan');
  await screen.findByText('Sohbet 87654321');
  click('Sohbetler');
  expect(conversations().queryByText('Sohbet 33333333')).toBeNull();
  fireEvent.click(conversations().getByText('Sohbet 87654321'));
  await screen.findByText('Özel yanıt');
  fireEvent.change(input(), { target: { value: 'Özel taslak' } });
  click('Daralt');
  expect(input().value).toBe('Özel taslak');
  click('Genişlet');
  click('Menüyü daralt');
  click('Sohbetler');
  expect(conversations().getByText('Özel soru')).toBeTruthy();
  await traverse();
  expect(input().value).toBe('Özel taslak');
  await traverse();
  expect(screen.getByRole('button', { name: 'Genişlet' })).toBeTruthy();
  await traverse('forward');
  expect(input().value).toBe('Özel taslak');
  expect(api.mock.calls.filter(([url]) => url.endsWith('/messages'))).toHaveLength(1);
  expect(JSON.stringify(window.history.state)).not.toMatch(/Özel|yalniz-sunucu|test@example|87654321|Kargo/);
});

it('sayfa yenilenince raporu yetkili proje listesinden açar, geri ve ileri çalışır', async () => {
  const api = await open();
  click('Risk raporu');
  await screen.findByRole('region', { name: 'Analiz durumu' });
  cleanup();
  render(<LiveApp />);
  await screen.findByRole('region', { name: 'Analiz durumu' });
  expect(api.mock.calls.filter(([url]) => url.endsWith('/auth/session'))).toHaveLength(1);
  await traverse();
  expect(screen.queryByRole('region', { name: 'Analiz durumu' })).toBeNull();
  await traverse('forward');
  expect(screen.getByRole('region', { name: 'Analiz durumu' })).toBeTruthy();
});

it('çıkıştan ve yeni girişten sonra önceki oturumun özel ekranını açmaz', async () => {
  const api = await open();
  click('Asistan');
  await screen.findByText('Sohbet 87654321');
  click('Çıkış yap');
  await screen.findByText('Giriş yap');
  const n = api.mock.calls.length;
  await traverse();
  expect(screen.getByText('Giriş yap')).toBeTruthy();
  expect(api).toHaveBeenCalledTimes(n);
  await traverse('forward');
  await login();
  await traverse();
  await screen.findByRole('heading', { name: /Projelerim/ });
  expect(screen.queryByRole('region', { name: 'Proje sohbetleri' })).toBeNull();
  expect(sessionStorage.getItem('codewise.screen')).toBe('home');
});

it('artık erişilemeyen projeye ileri gidildiğinde rapor istemez', async () => {
  const api = await open();
  await traverse();
  await screen.findByRole('article', { name: 'Kargo' });
  api.mockResolvedValueOnce(Response.json(account)).mockResolvedValueOnce(Response.json([]));
  await traverse('forward');
  await screen.findByText(/Henüz proje yok/);
  expect(api.mock.calls.filter(([url]) => url === path)).toHaveLength(1);
});

it('geç gelen rapor cevabı geri gidilen ekrana taşınmaz', async () => {
  const api = await open();
  let finish!: (r: Response) => void;
  api.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  click('Risk raporu');
  await screen.findByText('Kayıt açılıyor…');
  const signal = api.mock.calls.at(-1)?.[1].signal;
  await traverse();
  expect(signal?.aborted).toBe(true);
  await act(async () => finish(Response.json(report())));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Analiz durumu' })).toBeNull());
});

it('rapor hatası Geri ile kapanır ve İleri ile okuma yeniden denenir', async () => {
  const api = await open();
  api.mockResolvedValueOnce(Response.json({ ...report(), projectId: other }));
  click('Risk raporu');
  await screen.findByText(/Dönen rapor seçilen kayda ait değil/);
  await traverse();
  expect(screen.queryByRole('alert')).toBeNull();
  await traverse('forward');
  await screen.findByRole('region', { name: 'Analiz durumu' });
  expect(screen.queryByRole('alert')).toBeNull();
});

it('ZIP sonucuna İleri ile dönerken dosyayı ikinci kez göndermez', async () => {
  const api = await open();
  const zip = new File([zipSync({ 'kod.py': strToU8('def bir(): return 1') })], 'son.zip');
  fireEvent.change(screen.getByLabelText('ZIP dosyası'), { target: { files: [zip] } });
  await screen.findByText(/Yüklemeye hazır/);
  api.mockResolvedValueOnce(Response.json({ success: true, analysisId: latest.analysisId, analysisResult: example }));
  click('Yükle ve analiz et');
  await screen.findByRole('region', { name: 'Analiz durumu' });
  await screen.findByText(/Asistanın kullandığı son rapor/);
  await traverse();
  expect(screen.queryByRole('region', { name: 'Analiz durumu' })).toBeNull();
  await traverse('forward');
  await screen.findByRole('region', { name: 'Analiz durumu' });
  expect(api.mock.calls.filter(([url]) => url.endsWith('/upload'))).toHaveLength(1);
});
