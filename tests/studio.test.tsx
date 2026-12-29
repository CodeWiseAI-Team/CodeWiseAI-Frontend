// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ProjectAnalysis from '../src/ProjectAnalysis';

const projectId = '12345678-0000-4000-8000-123456789abc';
const sessionId = '55555555-aaaa-4000-8000-123456789abc';
const latest = { analysisId: 'aaaaaaaa-0000-4000-8000-123456789abc', status: 'Completed',
  originalFileName: 'son.zip', createdAt: '2026-12-20T07:00:00Z' };
const old = { ...latest, originalFileName: 'ilk.zip', analysisId: 'bbbbbbbb-0000-4000-8000-123456789abc' };
const method = { file: 'zip_0/kod.py', method: 'bolge_kodu', language: 'py', start_line: 1,
  end_line: 22, cyclomatic_complexity: 11, complexity_warning: true, long_method_warning: false, ml_risk_score: 82 };
const other = { ...method, file: 'toplam.js', language: 'js', method: 'toplam', end_line: 1,
  cyclomatic_complexity: 1, complexity_warning: false, ml_risk_score: null };
const analysisResult = { files: [{ file: method.file }, { file: other.file }], methods: [method, other],
  summary: { file_count: 2, method_count: 2 } };

async function open(rows = [latest, old]) {
  const path = '/cw-api/projects/' + projectId + '/analyses';
  const requests: { message: string; sessionId: string }[] = [];
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url === path) return Response.json(rows);
    const entry = rows.find(row => url === path + '/' + row.analysisId);
    if (entry) return Response.json({ ...entry, projectId, analysisResult });
    if (url === '/cw-api/chat/sessions') return Response.json(init.method === 'POST' ? sessionId : []);
    if (url === '/cw-api/chat') {
      requests.push(JSON.parse(String(init.body)));
      return new Response('data: Yanıt\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
    }
    if (url === '/cw-api/chat/sessions/' + sessionId + '/messages') {
      return Response.json([{ sessionId, role: 0, content: requests.at(-1)?.message },
        { sessionId, role: 1, content: 'Yanıt\n\x60\x60\x60python\nprint(1)\n\x60\x60\x60' }]);
    }
    throw new Error(url);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ProjectAnalysis projectName="Deneme" projectId={projectId} token="test" onExpired={vi.fn()} />);
  await waitFor(() => expect(screen.queryByText('Geçmiş yükleniyor…')).toBeNull());
  return requests;
}

// jsdom, CodeMirror'ın imleç ölçümü için kullandığı tarayıcı işlevlerini sağlamıyor.
beforeAll(() => {
  if (!Range.prototype.getClientRects)
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] });
  if (!Range.prototype.getBoundingClientRect)
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}

it('rapor yoksa sohbeti açmaz, geçmiş ve kod düzenleme erişilebilir kalır', async () => {
  await open([]);
  expect((screen.getByRole('button', { name: 'Asistan' }) as HTMLButtonElement).disabled).toBe(true);
  click('Risk raporu');
  expect(screen.getByRole('button', { name: /Geçmiş 0/ }).getAttribute('aria-current')).toBe('location');
  click('Kod analizi');
  expect(screen.getByRole('tab', { name: 'Kod yaz' }).getAttribute('aria-selected')).toBe('true');
  await screen.findByRole('textbox', { name: 'Python kodu' }, { timeout: 4000 });
});

it('menü daraltıldığında da geçmiş düğmesi analiz sayısını bildirir', async () => {
  await open([latest, old]);
  const history = screen.getByRole('button', { name: 'Geçmiş 2' });
  click('Menüyü daralt');
  expect(screen.getByRole('button', { name: 'Geçmiş 2' })).toBe(history);
  fireEvent.click(history);
  expect(history.getAttribute('aria-current')).toBe('location');
});

it('son raporu otomatik açar, sohbeti genişletip gizlerken iki taslağı da korur', async () => {
  await open();
  click('Kod analizi');
  await screen.findByRole('textbox', { name: 'Python kodu' }, { timeout: 4000 });
  click('Örnek kod');
  click('Asistanı aç');
  const input = await screen.findByRole('textbox', { name: 'Sorun' }) as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: 'Ölçüm nedir?' } });
  click('Genişlet');
  expect(screen.queryByRole('textbox', { name: 'Python kodu' })).toBeNull();
  click('Daralt');
  click('Asistanı gizle');
  expect(screen.queryByRole('log')).toBeNull();
  click('Asistanı aç');
  expect((screen.getByRole('textbox', { name: 'Sorun' }) as HTMLTextAreaElement).value).toBe('Ölçüm nedir?');
  expect(screen.getByRole('textbox', { name: 'Python kodu' }).textContent).toContain('bolge_kodu');
});

it('seçilen satırın gerçek değerini gösterir, puansız dile sıfır yazmaz ve eski raporda sohbeti kapatır', async () => {
  await open();
  click('Risk raporu');
  await screen.findByText('bolge_kodu');
  click('bolge_kodu için asistana sor');
  const summary = screen.getByRole('region', { name: 'Kayıtlı metot ölçümleri' });
  expect(summary.textContent).toContain('Satırlar 1–22 · Karmaşıklık 11 · ML 82/100');
  expect(within(summary).getByText('Karmaşık metot')).toBeTruthy();
  click('toplam için asistana sor');
  expect(summary.textContent).toContain('ML puanı yok');
  await screen.findByText('toplam hakkında sor');
  click('Seçimi kaldır');
  expect(screen.queryByText('Rapor verisi')).toBeNull();
  click(/ilk.zip analizini göster/);
  await screen.findByText('ilk.zip · Tamamlandı', { selector: 'h2' });
  expect(screen.queryByRole('log')).toBeNull();
  expect((screen.getByRole('button', { name: 'Asistan' }) as HTMLButtonElement).disabled).toBe(true);
});

it('Shift+Enter göndermez, Enter mevcut API ile bir kez gönderir ve kayıtlı kodu ayrı gösterir', async () => {
  const requests = await open();
  click('Asistanı aç');
  await screen.findByText('Raporu birlikte inceleyelim');
  click('bolge_kodu için asistana sor');
  const input = screen.getByRole('textbox', { name: 'Sorun' });
  fireEvent.change(input, { target: { value: 'Test öner.' } });
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
  expect(requests).toHaveLength(0);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(await screen.findByText('print(1)', { selector: 'code' })).toBeTruthy();
  expect(requests).toEqual([{ sessionId, message: 'Test öner.', selectedMethod: {
    analysisId: latest.analysisId, filePath: 'zip_0/kod.py', methodName: 'bolge_kodu', startLine: 1,
  } }]);
  await waitFor(() => expect((input as HTMLTextAreaElement).value).toBe(''));
});

it('puanı olmayan metodu da gönderir ve seçimi kaldırınca genel sohbette alanı atlar', async () => {
  const requests = await open();
  click('Asistanı aç');
  await screen.findByText('Raporu birlikte inceleyelim');
  click('toplam için asistana sor');
  const input = screen.getByRole('textbox', { name: 'Sorun' }) as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: 'Puan var mı?' } });
  click('Gönder');
  await waitFor(() => expect(input.value).toBe(''));
  expect(requests[0]).toEqual({ sessionId, message: 'Puan var mı?', selectedMethod: {
    analysisId: latest.analysisId, filePath: 'toplam.js', methodName: 'toplam', startLine: 1,
  } });
  click('Seçimi kaldır');
  fireEvent.change(input, { target: { value: 'Kaç dosya var?' } });
  click('Gönder');
  await waitFor(() => expect(input.value).toBe(''));
  expect(requests[1]).toEqual({ sessionId, message: 'Kaç dosya var?' });
});
