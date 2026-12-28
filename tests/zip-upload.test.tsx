// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { strToU8, zipSync } from 'fflate';
import * as analysis from '../src/api/analysis';
import { checkZip, upload, zipError } from '../src/api/analysis';
import { SessionExpired } from '../src/api/team';
import ProjectAnalysis from '../src/ProjectAnalysis';
import ZipUpload from '../src/ZipUpload';
import example from '../src/data/analiz-ornegi.json';

const projectId = 'aaaabbbb-0000-4000-8000-123456789abc';
const entry = { analysisId: 'bbbbcccc-1111-4000-a000-123456789abc', originalFileName: 'ilk.zip',
  status: 'Completed', createdAt: '2026-12-20T07:00:00Z' };
const zip = () => new File([zipSync({ 'örnek.py': strToU8('def topla(a,b): return a+b') })], 'son.ZIP');
const fake = () => new File(['Bu bir metin dosyasıdır.'], 'metin.zip', { type: 'application/zip' });
const pick = (file: File) => fireEvent.change(screen.getByLabelText('ZIP dosyası'), {target: {files: [file]}});
const button = () => screen.getByRole('button', {name: 'Yükle ve analiz et'}) as HTMLButtonElement;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('50 MB sınırını kapsar, fazlasını okumadan reddeder', async () => {
  const limit = 50 * 1024 * 1024;
  expect(zipError({name:'a.zip',size:limit} as File)).toBe('');
  expect(await checkZip({name:'a.zip',size:limit+1} as File)).toMatch(/50 MB/);
});

it('uzantısı değiştirilmiş, boş ve kesik arşivleri API çağrısı yapmadan reddeder', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch',fetcher);
  const files = [fake(), new File([], 'bos.zip'), new File([zipSync({})], 'arsiv.zip'),
    new File([zip().slice(0,-9)], 'kesik.zip'), new File(['bir'], 'ornek.txt')];
  for (const file of files) await expect(upload('token', projectId, file)).rejects.toThrow(/ZIP|[Bb]oş|\.zip/);
  expect(fetcher).not.toHaveBeenCalled();
});

it('geçerli bir ZIP açıklama içerdiğinde kabul eder', async () => {
  const bytes = zipSync({ 'test.py': strToU8('print(1)') });
  const comment = strToU8('Örnek arşiv');
  new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).setUint16(bytes.length-2, comment.length,true);
  expect(await checkZip(new File([bytes,comment],'yorum.zip'))).toBe('');
});

it('okunamayan dosyada tekrar seçim ister',async () => {
  const value = zip();
  vi.spyOn(value, 'slice').mockImplementation(() => { throw new Error('Dosya taşındı'); });
  expect(await checkZip(value)).toMatch(/Dosya okunamadı/);
});

it('yanlış seçim raporu, açık sohbeti veya taslağı silmez', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json([entry]))
    .mockResolvedValueOnce(Response.json({...entry,projectId,analysisResult:example}))
    .mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal('fetch',fetcher);
  render(<ProjectAnalysis token="test" projectId={projectId} onExpired={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button',{name:/kaydını aç/}));
  fireEvent.click(await screen.findByText('Proje asistanını aç'));
  const textarea = await screen.findByRole('textbox',{name:'Sorun'}) as HTMLTextAreaElement;
  fireEvent.change(textarea,{target:{value:'Taslak soru'}});
  pick(fake());
  expect((await screen.findByRole('alert')).textContent).toContain('ZIP biçimi tanınmadı');
  expect(button().disabled).toBe(true);
  expect(screen.getByText('puan_araligi')).toBeTruthy();
  expect((screen.getByRole('textbox',{name:'Sorun'}) as HTMLTextAreaElement).value).toBe('Taslak soru');
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it('birden fazla dosyayı geri çevirir, tek ZIP bırakınca seçim ve kaldırmayı destekler',async () => {
  const send=vi.fn();
  render(<ZipUpload visible busy={false} onSelect={vi.fn()} onSend={send}/>);
  const drop = screen.getByText('ZIP dosyasını buraya bırak');
  fireEvent.drop(drop,{dataTransfer:{files:[zip(),zip()]}});
  expect(screen.getByRole('alert').textContent).toMatch(/yalnız bir/);
  fireEvent.drop(drop,{dataTransfer:{files:[zip()]}});
  await screen.findByText(/Yüklemeye hazır/);
  expect(button().disabled).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Kaldır'}));
  expect(button().disabled).toBe(true);
  expect(send).not.toHaveBeenCalled();
});

it('geç biten bir okuma son seçimi değiştirmez',async () => {
  let finish!: (issue: string) => void;
  const slow = new Promise<string>(resolve => { finish = resolve; });
  vi.spyOn(analysis, 'checkZip').mockReturnValueOnce(slow);
  render(<ZipUpload visible busy={false} onSelect={vi.fn()} onSend={vi.fn()}/>);
  pick(zip());
  expect(button().disabled).toBe(true);
  pick(new File(['x'], 'son.txt'));
  await screen.findByRole('alert');
  await act(async () => { finish(''); await slow; });
  expect(screen.getByRole('alert').textContent).toMatch(/\.zip/);
  expect(button().disabled).toBe(true);
});

it.each([400,413,503,504])('HTTP %i sonrası seçimi korur, geçmişi yeniler ve tekrar yüklemez', async status => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(new Response(null,{status}))
    .mockResolvedValueOnce(Response.json([entry]));
  vi.stubGlobal('fetch',fetcher);
  render(<ProjectAnalysis token="test" projectId={projectId} onExpired={vi.fn()} />);
  await screen.findByText(/henüz analiz yok/);
  pick(zip());
  await screen.findByText(/Yüklemeye hazır/);
  fireEvent.click(button());
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('HTTP ' + status);
  expect(alert.textContent).toMatch(/geçmişini kontrol et/);
  await screen.findByRole('button',{name:/kaydını aç/});
  expect(button().disabled).toBe(false);
  expect(fetcher.mock.calls.map(c=>c[0].split('/').pop())).toEqual(['analyses','upload','analyses']);
});
it('oturum süresi dolduğunda giriş akışını korur', async () => {
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{status:401})));
  await expect(upload('test',projectId,zip())).rejects.toBeInstanceOf(SessionExpired);
});
it('bağlantı kurulamadığında anlaşılır hata verir', async () => {
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  await expect(upload('test',projectId,zip())).rejects.toThrow(/Bağlantı kurulamadı/);
});
