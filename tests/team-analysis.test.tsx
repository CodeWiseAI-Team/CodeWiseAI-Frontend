// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { strToU8, zipSync } from 'fflate';
import ProjectAnalysis from '../src/ProjectAnalysis';
import AnalizOlcumTablosu from '../src/AnalizOlcumTablosu';
import { detail, parseReport, upload, zipError } from '../src/api/analysis';
import example from '../src/data/analiz-ornegi.json';

const projectId = 'aaaabbbb-0000-4000-8000-123456789abc';
const analysisId = 'bbbbcccc-0000-4000-8000-123456789abc';
const path = '/cw-api/projects/' + projectId;
const entry = { analysisId, originalFileName:'bir.zip', status:'Completed', createdAt:'2026-12-11T08:00:00Z' };
const zip = () => new File([zipSync({ 'bir.py': strToU8('def bir(): return 1') })], 'bir.ZIP', {type:'application/zip'});
const report = JSON.stringify(example);
function stub(...values: unknown[]) {
  const mock = vi.fn(async (_path: string, _options: RequestInit) => {
    const value = values.shift();
    return value instanceof Response ? value : Response.json(value);
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}
async function open() {
  render(<ProjectAnalysis token="test" projectId={projectId} onExpired={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button',{name:/kaydını aç/}));
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('ZIP seçili projeye file alanıyla gider ve metin içindeki rapor okunur', async () => {
  const mock = stub({success:true, analysisId, analysisResult:report});
  const result = await upload('test',projectId,zip());
  const [url, options] = mock.mock.calls[0];
  expect(url).toBe(path+'/upload');
  expect(options.method).toBe('POST');
  expect((options.body as FormData).get('file')).toBeTruthy();
  expect(new Headers(options.headers).has('Content-Type')).toBe(false);
  expect(new Headers(options.headers).get('X-CodeWise-View')).toBe('test');
  expect(new Headers(options.headers).has('Authorization')).toBe(false);
  expect(result.data?.methods).toHaveLength(3);
});
it('uzantı, boş dosya ve boyut kontrolü yapar', () => {
  expect(zipError(new File(['x'],'a.txt'))).toMatch(/ZIP/);
  expect(zipError(new File([],'a.zip'))).toMatch(/Boş/);
  expect(zipError({name:'a.zip',size:50*1024*1024+1} as File)).toMatch(/50/);
  expect(zipError(zip())).toBe('');
});
it('geçmişten doğru kimliği açar, filtre çalışır', async () => {
  const mock = stub([entry],{...entry,projectId,analysisResult:report});
  await open();
  await screen.findByText('puan_araligi');
  expect(mock.mock.calls.map(c=>c[0])).toEqual([path+'/analyses',path+'/analyses/'+analysisId]);
  fireEvent.change(screen.getByLabelText('Dil filtresi'),{target:{value:'java'}});
  expect(screen.queryByText('puan_araligi')).toBeNull();
  expect(screen.getByText('Sayac::pozitifleriSay')).toBeTruthy();
  expect(screen.queryByText('Model puanı / 100')).toBeNull();
});
it('başka projenin sonucunu göstermez', async () => {
  stub({...entry,projectId:analysisId,analysisResult:report});
  await expect(detail('test',projectId,analysisId)).rejects.toThrow(/seçilen/);
});
it('sıfır metodu geçerli rapor olarak açar', async () => {
  const empty = {files:[{file:'bos.py'}],methods:[],summary:{file_count:1,method_count:0}};
  stub([entry],{...entry,projectId,analysisResult:JSON.stringify(empty)});
  await open();
  expect(await screen.findByText('Bu analizde metot kaydı yok.')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
it('okunamayan yanıtı boş rapora çevirmez', async () => {
  stub([entry],{...entry,projectId,analysisResult:'{'});
  await open();
  expect((await screen.findByRole('alert')).textContent).toMatch(/rapor okunamadı/);
  expect(screen.queryByRole('table')).toBeNull();
  expect(()=>parseReport({...example,methods:[]})).toThrow();
});
it.each([['Processing','Güncel durum'],['Failed','başarısız oldu']])('%s için tablo uydurmaz', async (status, phrase) => {
  stub([{...entry,status}],{...entry,projectId,status,analysisResult:null});
  await open();
  expect(await screen.findByText(new RegExp(phrase))).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
});
it('puan geldiyse sıralar ve 0 ile eksik puanı ayırır', () => {
  const methods = example.methods.map((m,i)=>({...m,ml_risk_score:[null,0,73][i]}));
  render(<AnalizOlcumTablosu data={parseReport({...example,methods})}/>);
  fireEvent.change(screen.getByLabelText('Sıralama'),{target:{value:'risk'}});
  const rows = within(screen.getByRole('table')).getAllByRole('row');
  expect(rows.slice(1).map(r=>r.children[4].textContent)).toEqual(['73','0','—']);
});
it('yükleme reddedilirse eski sonucu kaldırır ve geçmişi yeniler', async () => {
  const mock = stub([entry],{...entry,projectId,analysisResult:report},new Response(null,{status:400}),[]);
  await open();
  await screen.findByText('puan_araligi');
  fireEvent.change(screen.getByLabelText('ZIP dosyası'),{target:{files:[zip()]}});
  await screen.findByText(/Yüklemeye hazır/);
  fireEvent.click(screen.getByText('Yükle ve analiz et'));
  expect((await screen.findByRole('alert')).textContent).toMatch(/400/);
  expect(await screen.findByText(/henüz analiz yok/)).toBeTruthy();
  expect(mock.mock.calls[3][0]).toBe(path+'/analyses');
  expect(screen.queryByRole('table')).toBeNull();
});
