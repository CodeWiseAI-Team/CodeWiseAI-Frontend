// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ask, checkReport, latestComplete, messages, newSession, readAnswer, sessions } from '../src/api/chat';
import { SessionExpired } from '../src/api/team';
import ProjectAnalysis from '../src/ProjectAnalysis';
import example from '../src/data/analiz-ornegi.json';

const projectId = '12345678-0000-4000-8000-123456789abc';
const sessionId = '55555555-aaaa-4000-8000-123456789abc';
const createdAt = '2026-12-15T10:00:00Z';
const first = {analysisId: 'beeeeeef-0000-4000-8000-123456789abc', originalFileName:'ilk.zip', status:'Completed', createdAt};
const latest = {...first, analysisId:'cccccccc-0000-4000-8000-123456789abc', originalFileName:'son.zip'};

function mockApi(...results: unknown[]) {
  const fetcher = vi.fn(async (_url: string, _options: RequestInit) => {
    const result = results.shift();
    return result instanceof Response ? result : Response.json(result);
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('parçalı Türkçe karakterleri, satırları ve bitiş işaretini birleştirir', async () => {
  const bytes = new TextEncoder().encode('data: Ölçüm\r\n\r\ndata:  doğru\nİkinci satır\n\ndata: [DONE]\n\n');
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  const update = vi.fn();
  expect(await readAnswer(stream, update)).toBe('Ölçüm doğru\nİkinci satır');
  expect(update).toHaveBeenCalledTimes(2);
});

it('yarım kalan yanıtı başarı saymaz', async () => {
  await expect(readAnswer(new Response('data: kısmi\n\n').body!, vi.fn())).rejects.toThrow(/kesildi/);
});

it('yalnız ilgili projenin oturumlarını listeler', async () => {
  const item = {sessionId, projectId, createdAt};
  mockApi([item,{...item,projectId:null},{...item,projectId:sessionId}]);
  expect(await sessions('test',projectId,new AbortController().signal)).toEqual([{sessionId,createdAt}]);
});

it('yanlış oturumdan gelen mesajları göstermez', async () => {
  mockApi([{sessionId:projectId,role:0,content:'örnek'}]);
  await expect(messages('test',sessionId,new AbortController().signal)).rejects.toThrow(/farklı/);
});

it('proje kimliğiyle oturum açar ve yetkili POST isteğiyle sorar', async () => {
  const fetcher = mockApi(sessionId,new Response('data: Test\n\ndata: [DONE]\n\n',
    {headers:{'Content-Type':'text/event-stream; charset=utf-8'}}));
  const signal = new AbortController().signal;
  const target = await newSession('test',projectId,signal);
  expect(await ask('test',target,'Soru',signal,vi.fn())).toBe('Test');
  const [[createUrl,create],[sendUrl,send]] = fetcher.mock.calls;
  expect(createUrl).toBe('/cw-api/chat/sessions');
  expect(JSON.parse(String(create.body))).toEqual({projectId});
  expect(sendUrl).toBe('/cw-api/chat');
  expect(send.method).toBe('POST');
  expect(JSON.parse(String(send.body))).toEqual({sessionId,message:'Soru'});
  expect(new Headers(send.headers).get('X-CodeWise-View')).toBe('test');
  expect(new Headers(send.headers).has('Authorization')).toBe(false);
});

it('metot kimliğini sorudan ayrı gönderir ve istemcinin ölçümlerini göndermez', async () => {
  const fetcher = mockApi(new Response('data: Test\n\ndata: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } }));
  const method = { ...example.methods[0], file: 'zip_0/Örnek/Sayac.java', ml_risk_score: 82 };
  const message = 'Neyi test edeyim?';
  await ask('test', sessionId, message, new AbortController().signal, vi.fn(),
    { analysisId: latest.analysisId, method });
  expect(JSON.parse(String(fetcher.mock.calls[0][1].body))).toEqual({
    sessionId, message, selectedMethod: {
      analysisId: latest.analysisId, filePath: method.file, methodName: method.method, startLine: method.start_line,
    },
  });
});

it('geçersiz metot satırını genel bir soru olarak göndermez', async () => {
  const fetcher = mockApi();
  const method = { ...example.methods[0], start_line: 0 };
  await expect(ask('test', sessionId, 'Ölçüm?', new AbortController().signal, vi.fn(),
    { analysisId: latest.analysisId, method })).rejects.toThrow(/başlangıç satırı/);
  expect(fetcher).not.toHaveBeenCalled();
});

it('metrikleri ve açıklamayı çok satırlı .NET yanıtında birlikte okur', async () => {
  const metrics = '**Metot Metrikleri:**\nSelected Method Details\nLines: 22\nCyclomatic Complexity: 11\nML Risk Score: 82/100\n';
  const firstPart = metrics + '\n\n**Açıklama:**\n';
  const body = new Response('data: ' + firstPart + '\n\ndata: Örnek öneri.\n\ndata: [DONE]\n\n').body!;
  const answer = await readAnswer(body, vi.fn());
  expect(answer).toContain('Cyclomatic Complexity: 11');
  expect(answer).toContain('ML Risk Score: 82/100');
  expect(answer).toContain('**Açıklama:**\nÖrnek öneri.');
});

it('yeni bir rapor tamamlandıysa eski raporla soru göndermeyi durdurur', async () => {
  const rows = [{...first,status:'Failed'}, latest, first];
  expect(latestComplete(rows)).toBe(latest);
  mockApi(rows);
  await expect(checkReport('test',projectId,first.analysisId,new AbortController().signal)).rejects.toThrow(/değişti/);
});

it('401 yanıtında giriş ekranına dönme sinyali verir', async () => {
  mockApi(new Response(null,{status:401}));
  await expect(ask('test',sessionId,'Soru',new AbortController().signal,vi.fn())).rejects.toBeInstanceOf(SessionExpired);
});

it('eski rapor incelenirken güncel raporla karıştırmaz', async () => {
  mockApi([latest, first], {...first,projectId,analysisResult:JSON.stringify(example)});
  render(<ProjectAnalysis projectId={projectId} token="test" onExpired={vi.fn()}/>);
  fireEvent.click(await screen.findByRole('button',{name:/ilk.zip .* kaydını aç/}));
  await screen.findByText('puan_araligi');
  expect(screen.queryByText('Proje asistanını aç')).toBeNull();
  expect(screen.queryAllByText('Asistana sor')).toHaveLength(0);
});

it('çok satırlı .NET yanıtı satır sonuyla bittiğinde bitiş işaretini tanır', async () => {
  const body = new Response('data: Başlık\n\nBirinci satır\nİkinci satır\n\n\ndata: [DONE]\n\n').body!;
  expect(await readAnswer(body, vi.fn())).toBe('Başlık\n\nBirinci satır\nİkinci satır');
});
