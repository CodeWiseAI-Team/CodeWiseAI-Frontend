// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import LiveApp from '../src/LiveApp';
import { useBrowserStorage } from './browserStorage';

beforeEach(useBrowserStorage);

const pid = '12345678-0000-4000-8000-123456789abc';
const account = { viewId: 'deneme', email: 'test@example.org', remainingMs: 60000 };
const project = { projectId: pid, projectName: 'Depom', createdAt: '2026-12-10T08:00:00Z' };
function api(...results: unknown[]) {
  const mock = vi.fn(async (_path: string, _options: RequestInit) => {
    const result = results.shift();
    if (result instanceof Error) throw result;
    if (result instanceof Response) return result;
    return Response.json(result);
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}
function submit() {
  render(<LiveApp />);
  fireEvent.change(screen.getByLabelText('E-posta'), {target:{value:'test@example.org'}});
  fireEvent.change(screen.getByLabelText('Şifre'), {target:{value:'ornek'}});
  fireEvent.click(screen.getByText('Giriş yap'));
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('HTTP 200 ile gelen boş anahtar oturum açmaz', async () => {
  const mock = api({accessToken:null});
  submit();
  expect((await screen.findByRole('alert')).textContent).toMatch(/şifreni/);
  expect(mock).toHaveBeenCalledTimes(1);
});
it('hesabın projelerini yetkili istekle getirir ve çıkışta temizler', async () => {
  const mock = api(account, [project], {});
  submit();
  await screen.findByText('Depom');
  const [[loginPath, login], [listPath, list]] = mock.mock.calls;
  expect(loginPath).toBe('/cw-api/auth/login');
  expect(JSON.parse(String(login.body))).toEqual({email:'test@example.org',password:'ornek'});
  expect(listPath).toBe('/cw-api/projects');
  expect(new Headers(list.headers).get('X-CodeWise-View')).toBe('deneme');
  expect(new Headers(list.headers).get('Authorization')).toBeNull();
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(1);
  expect(sessionStorage.getItem('codewise.screen')).toBe('home');
  fireEvent.click(screen.getByText('Çıkış yap'));
  expect(screen.queryByText('Depom')).toBeNull();
  expect(await screen.findByText('Giriş yap')).toBeTruthy();
  expect(mock.mock.calls[2][0]).toBe('/cw-api/auth/logout');
  expect(sessionStorage.length).toBe(0);
});
it('boş hesabı gösterir, projectName ile kaydeder ve sunucudan tekrar listeler', async () => {
  const mock = api(account, [], pid, [project]);
  submit();
  await screen.findByText(/Henüz proje yok/);
  fireEvent.change(screen.getByLabelText('Yeni proje adı'), {target:{value:' Depom '}});
  fireEvent.click(screen.getByText('Proje oluştur'));
  await screen.findByText('Depom');
  expect(JSON.parse(String(mock.mock.calls[2][1].body))).toEqual({projectName:'Depom'});
  expect(mock.mock.calls[3][0]).toBe('/cw-api/projects');
});
it('401 alınca oturumu kapatır', async () => {
  api(account, new Response(null,{status:401}));
  submit();
  expect((await screen.findByRole('alert')).textContent).toMatch(/Yeniden giriş/);
  expect(screen.getByText('Giriş yap')).toBeTruthy();
});
it('bağlantı hatasında sahte proje göstermez, yeniden dener', async () => {
  const mock = api(account, new Error('offline'), [project]);
  submit();
  await screen.findByRole('alert');
  fireEvent.click(screen.getByText('Listeyi yenile'));
  await waitFor(() => expect(mock).toHaveBeenCalledTimes(3));
  expect(await screen.findByText('Depom')).toBeTruthy();
});

it('F5 sonrası sunucudan gelen hesabı ve proje listesini doğrular, ikinci kez giriş yapmaz', async () => {
  const mock = api(account, [project], account, [project]);
  submit();
  await screen.findByText('Depom');
  cleanup();
  render(<LiveApp />);
  expect(screen.queryByText('Depom')).toBeNull();
  await screen.findByText('Depom');
  expect(mock.mock.calls.map(call => call[0])).toEqual([
    '/cw-api/auth/login', '/cw-api/projects', '/cw-api/auth/session', '/cw-api/projects',
  ]);
  expect(mock.mock.calls[2][1].body).toBeUndefined();
  expect(JSON.stringify(sessionStorage)).not.toMatch(/deneme|test@example|ornek/);
});

it('açık projenin yalnızca kimliğini hatırlar ve yetkili listedeki yeni adını kullanır', async () => {
  const mock = api(account, [project], [], account, [{...project, projectName:'Yeni ad'}], [], [project]);
  submit();
  fireEvent.click(await screen.findByRole('button', { name: /Depom için analizleri/ }));
  await screen.findByText(/henüz analiz yok/);
  expect(sessionStorage.getItem('codewise.screen')).toBe(pid);
  cleanup();
  render(<LiveApp />);
  await screen.findByText(/henüz analiz yok/);
  expect(screen.getByRole('heading', { name: 'Yeni ad' })).toBeTruthy();
  expect(mock.mock.calls[5][0]).toBe('/cw-api/projects/' + pid + '/analyses');
  fireEvent.click(screen.getByRole('button', { name: 'Tüm projeler' }));
  expect(sessionStorage.getItem('codewise.screen')).toBe('home');
  await screen.findByText('Depom');
});

it('erişimden kaldırılmış proje için rapor çağrısı yapmadan listeye döner', async () => {
  sessionStorage.setItem('codewise.screen', pid);
  const mock = api(account, []);
  render(<LiveApp />);
  await screen.findByText(/Henüz proje yok/);
  expect(sessionStorage.getItem('codewise.screen')).toBe('home');
  expect(mock).toHaveBeenCalledTimes(2);
});

it.each([0,1])('oturum geri yüklenirken %i numaralı istekte 401 gelirse ekranı temizler', async step => {
  sessionStorage.setItem('codewise.screen', pid);
  api(...(step ? [account] : []), new Response(null, {status:401}));
  render(<LiveApp />);
  await screen.findByText('Giriş yap');
  expect(screen.getByRole('alert').textContent).toMatch(/Yeniden giriş/);
  expect(sessionStorage.length).toBe(0);
  expect(screen.queryByText('Depom')).toBeNull();
});

it('geçici bağlantı sorununda kapalı verileri göstermeden yeniden dener', async () => {
  sessionStorage.setItem('codewise.screen', 'home');
  api(new Error('kesik'), account, [project]);
  render(<LiveApp />);
  await screen.findByRole('alert');
  expect(screen.queryByText('Depom')).toBeNull();
  fireEvent.click(screen.getByText('Yeniden dene'));
  await screen.findByText('Depom');
});

it('çıkıştan sonra F5 oturumu geri getirmez ve tema korunur', async () => {
  localStorage.setItem('codewise.theme', 'dark');
  const mock = api(account, [project], {});
  submit();
  await screen.findByText('Depom');
  fireEvent.click(screen.getByText('Çıkış yap'));
  await screen.findByText('Giriş yap');
  cleanup();
  render(<LiveApp />);
  expect(screen.getByText('Giriş yap')).toBeTruthy();
  expect(mock).toHaveBeenCalledTimes(3);
  expect(localStorage.getItem('codewise.theme')).toBe('dark');
});

it('uykudan dönen sekmede süre dolmuşsa oturumu hemen kapatır', async () => {
  api(account, [project]);
  submit();
  await screen.findByText('Depom');
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 62000);
  try { fireEvent(window, new Event('focus')); } finally { clock.mockRestore(); }
  expect(screen.getByRole('alert').textContent).toMatch(/süren doldu/);
  expect(screen.queryByText('Depom')).toBeNull();
  expect(sessionStorage.length).toBe(0);
});
