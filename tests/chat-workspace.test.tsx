// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ProjectAnalysis from '../src/ProjectAnalysis';

const projectId = 'ab120000-0000-4000-8000-123456789abc';
const first = '12345678-0000-4000-8000-123456789abc';
const second = '88888888-0000-4000-8000-123456789abc';
const foreign = '77777777-0000-4000-8000-123456789abc';
const projectPath = '/cw-api/projects/' + projectId + '/analyses';
const report = { analysisId: 'abcdef01-0000-4000-8000-123456789abc', status: 'Completed',
  originalFileName: 'filtre.zip', createdAt: '2026-12-25T07:00:00Z' };
const method = { file: 'zip_0/bolge.py', method: 'bolge_kodu', language: 'py', start_line: 1, end_line: 22,
  cyclomatic_complexity: 11, complexity_warning: true, long_method_warning: false, ml_risk_score: 82 };
const analysisResult = { summary: { file_count: 1, method_count: 1 }, files: [{ file: method.file }], methods: [method] };
const messagePath = '/cw-api/chat/sessions/';
const input = () => screen.getByRole('textbox', { name: 'Sorun' }) as HTMLTextAreaElement;
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const list = () => within(screen.getByRole('region', { name: 'Proje sohbetleri' }));
const choose = (id: string) => fireEvent.click(list().getByText('Sohbet ' + id.slice(0, 8)));

async function open(mode: 'wide' | 'side' = 'wide', fail?: 'list' | 'messages') {
  let failure = fail;
  const api = vi.fn(async (url: string, _options: RequestInit) => {
    if (url === projectPath) return Response.json([report]);
    if (url === projectPath + '/' + report.analysisId) return Response.json({ ...report, projectId, analysisResult });
    if (url === '/cw-api/chat/sessions') {
      if (failure === 'list') { failure = undefined; return new Response(null, { status: 502 }); }
      return Response.json([first, second, foreign].map(sessionId => ({
        sessionId, projectId: sessionId === foreign ? foreign : projectId, createdAt: report.createdAt,
      })));
    }
    if (url === messagePath + first + '/messages' || url === messagePath + second + '/messages') {
      if (failure === 'messages') { failure = undefined; return new Response(null, { status: 502 }); }
      const sessionId = url.includes(first) ? first : second;
      const content = sessionId === first ? 'İlk uyarıyı açıkla' : 'Risk sıralaması';
      return Response.json([{ sessionId, role: 0, content }, { sessionId, role: 1, content: 'Kayıtlı yanıt' }]);
    }
    throw new Error('Beklenmeyen çağrı ' + url);
  });
  vi.stubGlobal('fetch', api);
  render(<ProjectAnalysis token="ekran" projectId={projectId} projectName="Deneme" onExpired={vi.fn()} />);
  await screen.findByText(/Asistanın kullandığı son rapor/);
  click(mode === 'wide' ? 'Asistan' : 'Asistanı aç');
  await screen.findByText('Raporu birlikte inceleyelim');
  return api;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('sol menü geniş ekranı açar ve yalnız bu projenin oturumlarını getirir', async () => {
  const api = await open();
  expect(button('Daralt')).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Yeni analiz' })).toBeNull();
  expect(list().getByText('Sohbet 12345678')).toBeTruthy();
  expect(list().queryByText('Sohbet 77777777')).toBeNull();
  expect(api.mock.calls.map(([url]) => url)).toEqual([projectPath, projectPath + '/' + report.analysisId, '/cw-api/chat/sessions']);
});

it('öneriyi taslağa yazar, açık onaydan önce oturum veya mesaj oluşturmaz', async () => {
  const api = await open();
  click('Raporu özetle');
  expect(input().value).toBe('Son analizde kaç dosya ve kaç metot var?');
  expect(document.activeElement).toBe(input());
  expect(api.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false);
});

it('oturumlar arasında iki ayrı taslak korunur, yenileme taslağı silmez', async () => {
  await open();
  choose(first);
  await screen.findByText('Kayıtlı yanıt');
  fireEvent.change(input(), { target: { value: 'Birinci taslak' } });
  choose(second);
  await waitFor(() => expect(input().value).toBe(''));
  fireEvent.change(input(), { target: { value: 'İkinci taslak' } });
  fireEvent.click(list().getByText('İlk uyarıyı açıkla'));
  await waitFor(() => expect(input().value).toBe('Birinci taslak'));
  click('Yenile');
  await waitFor(() => expect((button('Yenile') as HTMLButtonElement).disabled).toBe(false));
  expect(input().value).toBe('Birinci taslak');
  fireEvent.click(list().getByText('Risk sıralaması'));
  await waitFor(() => expect(input().value).toBe('İkinci taslak'));
  fireEvent.click(list().getByText('Yeni sohbet'));
  await screen.findByText('Raporu birlikte inceleyelim');
  expect(input().value).toBe('');
  expect(screen.queryByText('Kayıtlı yanıt')).toBeNull();
});

it('arama Türkçe başlık ve kısa kimlikle çalışır, başka bir istek göndermez', async () => {
  const api = await open();
  choose(first);
  await screen.findByText('Kayıtlı yanıt');
  const search = list().getByRole('searchbox');
  const before = api.mock.calls.length;
  fireEvent.change(search, { target: { value: 'ilk uyarı' } });
  expect(list().getByText('İlk uyarıyı açıkla')).toBeTruthy();
  expect(list().queryByText('Sohbet 88888888')).toBeNull();
  fireEvent.change(search, { target: { value: '8888' } });
  expect(list().getByText('Sohbet 88888888')).toBeTruthy();
  fireEvent.change(search, { target: { value: 'bulunmayan' } });
  expect(list().getByText('Eşleşen sohbet yok.')).toBeTruthy();
  expect(api).toHaveBeenCalledTimes(before);
});

it('yan panelde Escape geçmişi kapatır, metot seçimini ve taslağı korur', async () => {
  await open('side');
  click('bolge_kodu için asistana sor');
  click('Ölçümleri açıkla');
  const draft = input().value;
  click('Sohbetler');
  fireEvent.keyDown(list().getByRole('searchbox'), { key: 'Escape' });
  expect(input().value).toBe(draft);
  click('Sohbetler');
  choose(first);
  await screen.findByText('Kayıtlı yanıt');
  expect(screen.queryByText('Seçimi kaldır')).toBeNull();
  expect(input().value).toBe('');
  click('Yeni sohbet');
  await screen.findByText('bolge_kodu hakkında sor');
  expect(input().value).toBe(draft);
});

it('oturum listesi alınamazsa son raporu korur ve yeniden dener', async () => {
  const api = await open('wide', 'list');
  click('Yeniden dene');
  await screen.findByText('Sohbet 12345678');
  expect(api.mock.calls.filter(([url]) => url === '/cw-api/chat/sessions')).toHaveLength(2);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('geçmiş okunamazsa hatalı oturuma geçmez, soruyu kaybetmez', async () => {
  await open('wide', 'messages');
  fireEvent.change(input(), { target: { value: 'Gönderilmedi' } });
  choose(first);
  await screen.findByRole('alert');
  expect(input().value).toBe('Gönderilmedi');
  expect(screen.queryByText('Kayıtlı yanıt')).toBeNull();
  choose(first);
  await screen.findByText('Kayıtlı yanıt');
  expect(input().value).toBe('');
});

it('önceki mesajları okurken en alta dönüş düğmesini açar', async () => {
  await open();
  choose(first);
  await screen.findByText('Kayıtlı yanıt');
  const log = screen.getByRole('log');
  Object.defineProperties(log, { scrollHeight: { value: 940 }, clientHeight: { value: 310 } });
  log.scrollTop = 15;
  fireEvent.scroll(log);
  click('Son mesaja git');
  expect(log.scrollTop).toBe(940);
  expect(screen.queryByRole('button', { name: 'Son mesaja git' })).toBeNull();
});
