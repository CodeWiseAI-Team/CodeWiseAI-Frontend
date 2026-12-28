// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import LiveApp from '../src/LiveApp';
import { useBrowserStorage } from './browserStorage';

beforeEach(useBrowserStorage);

const pid = '12345678-0000-4000-8000-123456789abc';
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
  const mock = api({accessToken:'deneme'}, [project]);
  submit();
  await screen.findByText('Depom');
  const [[loginPath, login], [listPath, list]] = mock.mock.calls;
  expect(loginPath).toBe('/cw-api/auth/login');
  expect(JSON.parse(String(login.body))).toEqual({email:'test@example.org',password:'ornek'});
  expect(listPath).toBe('/cw-api/projects');
  expect(new Headers(list.headers).get('Authorization')).toBe('Bearer deneme');
  expect(localStorage.length + sessionStorage.length).toBe(0);
  fireEvent.click(screen.getByText('Çıkış yap'));
  expect(screen.queryByText('Depom')).toBeNull();
  expect(screen.getByText('Giriş yap')).toBeTruthy();
});
it('boş hesabı gösterir, projectName ile kaydeder ve sunucudan tekrar listeler', async () => {
  const mock = api({accessToken:'deneme'}, [], pid, [project]);
  submit();
  await screen.findByText(/Henüz proje yok/);
  fireEvent.change(screen.getByLabelText('Yeni proje adı'), {target:{value:' Depom '}});
  fireEvent.click(screen.getByText('Proje oluştur'));
  await screen.findByText('Depom');
  expect(JSON.parse(String(mock.mock.calls[2][1].body))).toEqual({projectName:'Depom'});
  expect(mock.mock.calls[3][0]).toBe('/cw-api/projects');
});
it('401 alınca oturumu kapatır', async () => {
  api({accessToken:'deneme'}, new Response(null,{status:401}));
  submit();
  expect((await screen.findByRole('alert')).textContent).toMatch(/Yeniden giriş/);
  expect(screen.getByText('Giriş yap')).toBeTruthy();
});
it('bağlantı hatasında sahte proje göstermez, yeniden dener', async () => {
  const mock = api({accessToken:'deneme'}, new Error('offline'), [project]);
  submit();
  await screen.findByRole('alert');
  fireEvent.click(screen.getByText('Listeyi yenile'));
  await waitFor(() => expect(mock).toHaveBeenCalledTimes(3));
  expect(await screen.findByText('Depom')).toBeTruthy();
});
