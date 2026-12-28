// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { strFromU8, unzipSync } from 'fflate';
import ProjectAnalysis from '../src/ProjectAnalysis';
import { MAX_CODE, pythonArchive } from '../src/pythonArchive';

const projectId = 'abcabcab-0000-4000-8000-123456789abc';
const analysisId = 'abcabcab-1111-4000-8000-123456789abc';
const base = '/cw-api/projects/' + projectId;

// jsdom, CodeMirror'ın imleç ölçümü için kullandığı tarayıcı işlevlerini sağlamıyor.
beforeAll(() => {
  if (!Range.prototype.getClientRects)
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] });
  if (!Range.prototype.getBoundingClientRect)
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function unpack(file: File) {
  return new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      try { resolve(unzipSync(new Uint8Array(reader.result as ArrayBuffer))); }
      catch (error) { reject(error); }
    };
    reader.readAsArrayBuffer(file);
  });
}

it('tek kod.py dosyasını Türkçe karakterleri ve girintileri koruyarak ZIP yapar', async () => {
  const source = 'def topla(a, b):\n    # ölçüm\n    return a + b\n';
  const file = pythonArchive(source);
  expect(file.type).toBe('application/zip');
  expect(file.name).toMatch(/^kod-\d{8}-\d{6}\.zip$/);
  const entries = await unpack(file);
  expect(Object.keys(entries)).toEqual(['kod.py']);
  expect(strFromU8(entries['kod.py'])).toBe(source);
});

it('boş, ikili veya sınırı aşan metinleri göndermez', () => {
  expect(() => pythonArchive('   \n')).toThrow(/Python/);
  expect(() => pythonArchive('x\0y')).toThrow(/geçersiz/);
  expect(() => pythonArchive('x'.repeat(MAX_CODE + 1))).toThrow(/200.000/);
});

async function open(response?: unknown) {
  const replies = [[], response, []];
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) => {
    const data = replies.shift();
    return data instanceof Response ? data : Response.json(data ?? []);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<ProjectAnalysis projectId={projectId} token="test" onExpired={vi.fn()} />);
  await screen.findByText(/henüz analiz yok/);
  fireEvent.click(screen.getByRole('tab', { name: 'Kod yaz' }));
  await screen.findByRole('textbox', { name: 'Python kodu' }, { timeout: 4000 });
  return fetcher;
}

it('sekme değiştiğinde hem taslağı hem ZIP seçimini korur ve kendiliğinden yükleme yapmaz', async () => {
  const fetcher = await open();
  const submit = screen.getByRole('button', { name: 'Kodu analiz et' }) as HTMLButtonElement;
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByText('Örnek kod'));
  fireEvent.click(screen.getByRole('tab', { name: 'ZIP yükle' }));
  fireEvent.change(screen.getByLabelText('ZIP dosyası'), { target: { files: [pythonArchive('def ornek(): return 1')] } });
  fireEvent.click(screen.getByRole('tab', { name: 'Kod yaz' }));
  expect(screen.getByRole('textbox').textContent).toContain('bolge_kodu');
  expect(submit.disabled).toBe(false);
  fireEvent.click(screen.getByRole('tab', { name: 'ZIP yükle' }));
  await screen.findByText(/Yüklemeye hazır/);
  expect((screen.getByText('Yükle ve analiz et') as HTMLButtonElement).disabled).toBe(false);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('yetkili proje yüklemesini kullanır, sıfır puanı gösterir ve eski sonucu yeni koda bağlamaz', async () => {
  const method = {
    file: 'zip_0/kod.py', method: 'bolge_kodu', language: 'py', start_line: 1, end_line: 22,
    cyclomatic_complexity: 11, complexity_warning: true, long_method_warning: false, ml_risk_score: 0,
  };
  const fetcher = await open({ success: true, analysisId, analysisResult: JSON.stringify({
    files: [{ file: method.file }], methods: [method], summary: { file_count: 1, method_count: 1 },
  }) });
  fireEvent.click(screen.getByText('Örnek kod'));
  fireEvent.click(screen.getByRole('button', { name: 'Kodu analiz et' }));
  const panel = within(screen.getByRole('region', { name: 'Editör sonuçları' }));
  await panel.findByText('0 / 100');
  const [url, options] = fetcher.mock.calls[1];
  expect(url).toBe(base + '/upload');
  expect(options.method).toBe('POST');
  expect(new Headers(options.headers).get('X-CodeWise-View')).toBe('test');
  expect(new Headers(options.headers).has('Authorization')).toBe(false);
  const entries = await unpack((options.body as FormData).get('file') as File);
  expect(strFromU8(entries['kod.py'])).toContain('def bolge_kodu');
  expect(fetcher.mock.calls[2][0]).toBe(base + '/analyses');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByText('Temizle'));
  expect(panel.getByText(/Kod değişti/)).toBeTruthy();
  expect(panel.queryByText('0 / 100')).toBeNull();
});

it('ağ hatasında kodu silmez ve yeniden denemeye izin verir', async () => {
  await open(new Response(null, { status: 502 }));
  fireEvent.click(screen.getByText('Örnek kod'));
  fireEvent.click(screen.getByRole('button', { name: 'Kodu analiz et' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/502/);
  expect(screen.getByRole('textbox').textContent).toContain('bolge_kodu');
  expect((screen.getByRole('button', { name: 'Kodu analiz et' }) as HTMLButtonElement).disabled).toBe(false);
});

it('desteklenmeyen dosyayı reddeder ve önceki kodu tutar', async () => {
  const fetcher = await open();
  fireEvent.click(screen.getByText('Örnek kod'));
  fireEvent.change(screen.getByLabelText('Python dosyası'), { target: { files: [new File(['x'], 'toplam.js')] } });
  expect(screen.getByRole('alert').textContent).toMatch(/\.py dosyası/);
  expect(screen.getByRole('textbox').textContent).toContain('bolge_kodu');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
