// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import ChatAnswer from '../src/ChatAnswer';
import { parseReport } from '../src/api/analysis';
import type { Method } from '../src/api/chat';

const analysisId = '12345678-1111-4000-8000-123456789abc';
const old = '12345678-1111-4000-8000-123456789aaa';
const py = { method: 'bolge_kodu', file: 'zip_0/bolge.py', language: 'py', start_line: 1,
  end_line: 22, lines: 22, cyclomatic_complexity: 11, complexity_warning: true,
  long_method_warning: false, ml_probability: 0.0765, ml_risk_score: 82, ml_risk_level: 'Yüksek' };
const js = { ...py, method: 'toplam', file: 'zip_0/toplam.js', language: 'js', end_line: 1,
  lines: 1, cyclomatic_complexity: 1, complexity_warning: false,
  ml_probability: null, ml_risk_score: null, ml_risk_level: null };

function report(...methods: Method[]) {
  return parseReport({ files: methods.map(m => ({ file: m.file })), methods,
    summary: { method_count: methods.length, file_count: methods.length } }).methods;
}

function message(m: Method = py, id = analysisId) {
  const fields = ['**Metot Metrikleri:**', 'Selected Method Details', 'Analysis ID: ' + id,
    'Method: ' + m.method, 'File: ' + m.file, 'Start Line: ' + m.start_line,
    'End Line: ' + m.end_line, 'Lines: ' + m.lines, 'Cyclomatic Complexity: ' + m.cyclomatic_complexity,
    'Complexity Warning: ' + (m.complexity_warning ? 'True' : 'False'), 'Long Method Warning: False'];
  if (m.ml_risk_score != null) fields.push('ML Risk Score: ' + m.ml_risk_score + '/100');
  return [...fields, 'Note: ML Probability and ML Risk Score are different metrics.', '', '',
    '**Açıklama:**', 'Karmaşıklığı 8, satır sayısı 3.'].join('\n');
}

const show = (text: string, methods = report(py, js)) =>
  render(<ChatAnswer text={text} analysisId={analysisId} methods={methods} />);
const card = () => screen.getByRole('region', { name: 'Rapor ölçümleri' });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('satırları, uyarıyı, olasılığı ve risk puanını açık rapordan alır', () => {
  show(message().replaceAll('\n', '\r\n').replace('82/100', '3/100'));
  const box = within(card());
  for (const value of ['22', '11', '82/100', 'Karmaşık metot', 'Risk düzeyi · Yüksek']) {
    expect(box.getByText(value)).toBeTruthy();
  }
  expect(card().textContent).toContain('%7,65');
  expect(card().textContent).not.toContain('3/100');
  expect(card().textContent).not.toContain('Karmaşıklığı 8');
  const summary = screen.getByText('Yapay zekâ yorumu');
  expect(summary.closest('details')?.open).toBe(false);
  fireEvent.click(summary);
  expect(summary.closest('details')?.textContent).toContain('Karmaşıklığı 8');
  expect(screen.getByText('Özgün yanıt').closest('details')?.textContent).toContain('3/100');
});

it('JavaScript için puan uydurmaz, gerçek sıfır puanı ise korur', () => {
  show(message(js));
  expect(card().textContent).toContain('Puan yok');
  expect(card().textContent).not.toContain('0/100');
  cleanup();
  show(message(), report({ ...py, ml_risk_score: 0, ml_risk_level: 'Düşük', ml_probability: 0 }));
  expect(card().textContent).toContain('0/100');
  expect(card().textContent).toContain('%0');
});

it('eksik alanlarda satır aralığını ve yalnız geçerli model verilerini gösterir', () => {
  show(message(), report({ ...py, lines: undefined, ml_risk_score: -1, ml_risk_level: 'bilinmiyor', ml_probability: 5 }));
  expect(card().textContent).toContain('Satır aralığı');
  expect(card().textContent).toContain('Puan yok');
  expect(card().textContent).not.toMatch(/bilinmiyor|%/);
});

it('iki farklı metodu aynı oturumda kendi kaydıyla eşler', () => {
  const methods = report(js, py);
  render(<><ChatAnswer text={message()} analysisId={analysisId} methods={methods} />
    <ChatAnswer text={message(js)} analysisId={analysisId} methods={methods} /></>);
  const cards = screen.getAllByRole('region', { name: 'Rapor ölçümleri' });
  expect(cards[0].textContent).toContain('82/100');
  expect(cards[1].textContent).toContain('Puan yok');
});

it.each([
  ['eski rapor', message(py, old)], ['farklı dosya', message({ ...py, file: 'bolge.py' })],
  ['farklı satır', message({ ...py, start_line: 12 })], ['farklı metot', message({ ...py, method: 'başka' })],
  ['eksik kimlik', message().replace(analysisId, '')],
])('%s durumunda yeni raporu eski mesaja bağlamaz', (_, text) => {
  show(text);
  expect(screen.queryByRole('region')).toBeNull();
  expect(screen.getByText('Özgün yanıt').closest('details')?.textContent).toContain('Selected Method Details');
});

it('iki satır eşleştiğinde veya yanıt eksik kaldığında ölçüm kartı çıkarmaz', () => {
  show(message(), report(py, py));
  expect(screen.queryByRole('region')).toBeNull();
  cleanup();
  show(message().split('**Açıklama:**')[0]);
  expect(screen.queryByRole('region')).toBeNull();
});

it('yalnızca rapor ölçümlerini kopyalar', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  show(message());
  fireEvent.click(screen.getByRole('button', { name: 'Ölçümleri kopyala' }));
  await screen.findByText('Kopyalandı');
  expect(writeText.mock.calls[0][0]).toContain('Karmaşıklık 11');
  expect(writeText.mock.calls[0][0]).not.toContain('Karmaşıklığı 8');
});

it('normal yanıtlarda başlık, kalın yazı, listeler ve kodu işler, HTML metin kalır', () => {
  const { container } = show('## Testler\n**Kontrol**\n- Bir\n- İki\n\n1. \x60toplam\x60\n2. A\n\n\x60\x60\x60py\nprint("a")\n\x60\x60\x60\n<img src="a">');
  expect(screen.getByRole('heading', { name: 'Testler' })).toBeTruthy();
  expect(container.querySelector('strong')?.textContent).toBe('Kontrol');
  expect(container.querySelectorAll('li')).toHaveLength(4);
  expect(container.querySelector('pre code')?.textContent).toBe('print("a")');
  expect(container.querySelector('img')).toBeNull();
  expect(container.textContent).toContain('<img src="a">');
});

it('eksik veri akışında etiketleri kısa süreli göstermez, tanınmayan cevabı korur', () => {
  const { rerender } = render(<ChatAnswer streaming text="**Metot Met" analysisId={analysisId} methods={[py]} />);
  expect(screen.getByText('Yanıt alınıyor…')).toBeTruthy();
  rerender(<ChatAnswer text="Ölçüm getirilemedi." analysisId={analysisId} methods={[py]} />);
  expect(screen.getByText('Ölçüm getirilemedi.')).toBeTruthy();
});
