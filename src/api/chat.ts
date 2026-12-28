import { field, id, json, record, request, teamResponse } from './team';
import { history } from './analysis';
import type { Entry } from './analysis';
import type { TableData } from './analyzerTypes';

export type ChatSession = { sessionId: string; createdAt: string };
export type ChatMessage = { role: 'Sen' | 'Asistan' | 'Sistem'; text: string };
export type Method = TableData['methods'][number];

// GET /analyses en yeni kaydı önce veriyor. Asistan araçları da aynı sırayı kullanır.
export function latestComplete(rows: Entry[]) {
  return rows.find(row => row.status.toLowerCase() === 'completed');
}

export async function checkReport(token: string, projectId: string, analysisId: string, signal: AbortSignal) {
  const latest = latestComplete(await history(token, projectId, signal));
  if (latest?.analysisId !== analysisId) {
    throw new Error('Son rapor değişti. Paneli kapat, geçmişi yenile ve son tamamlanan raporu aç.');
  }
}

export async function sessions(token: string, projectId: string, signal: AbortSignal) {
  const rows = await request('/chat/sessions', token, { signal });
  if (!Array.isArray(rows)) throw new Error('Oturum listesi okunamadı.');
  const current = id(projectId);
  return rows.map(record)
    .filter(row => typeof row.projectId === 'string' && row.projectId.toLowerCase() === current)
    .map(row => ({ sessionId: id(row.sessionId), createdAt: field(row.createdAt) }));
}

export async function newSession(token: string, projectId: string, signal: AbortSignal) {
  const result = await request('/chat/sessions', token, { ...json({ projectId: id(projectId) }), signal });
  return id(result);
}

function role(value: unknown): ChatMessage['role'] {
  switch (String(value).toLowerCase()) {
    case '0':
    case 'user': return 'Sen';
    case '1':
    case 'assistant': return 'Asistan';
    case '2':
    case 'system': return 'Sistem';
    default: throw new Error('Mesajdaki gönderici okunamadı.');
  }
}

export async function messages(token: string, sessionId: string, signal: AbortSignal): Promise<ChatMessage[]> {
  const target = id(sessionId);
  const rows = await request('/chat/sessions/' + target + '/messages', token, { signal });
  if (!Array.isArray(rows)) throw new Error('Sohbet geçmişi okunamadı.');
  return rows.map(item => {
    const row = record(item);
    if (id(row.sessionId) !== target) throw new Error('Mesaj farklı bir oturuma ait.');
    return { role: role(row.role), text: field(row.content) };
  });
}

type Selection = { analysisId: string; method: Method };

// API, ölçümleri bu dört alanla kayıtlı rapordan okur.
function selectedMethod({ analysisId, method }: Selection) {
  if (!Number.isInteger(method.start_line) || method.start_line < 1 || method.start_line > 2147483647)
    throw new Error('Metodun başlangıç satırı geçersiz.');
  return {
    analysisId: id(analysisId),
    filePath: field(method.file),
    methodName: field(method.method),
    startLine: method.start_line,
  };
}

// POST /chat, UTF-8 metni data olaylarıyla yollar. Bir HTTP parçası birden fazla
// olay taşıyabilir veya bir Türkçe harfin ortasında bitebilir.
export async function readAnswer(stream: ReadableStream<Uint8Array>, update: (value: string) => void) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let answer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      buffer = buffer.replace(/\r\n/g, '\n');
      let end = buffer.indexOf('\n\n');
      while (end >= 0) {
        const raw = buffer.slice(0, end);
        const event = raw.replace(/^\n+(?=data:|:)/, '');
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf('\n\n');
        if (!event || event.startsWith(':')) continue;
        if (!event.startsWith('data:')) {
          // .NET sürümü çok satırlı içeriğin yalnız ilk satırına data: ekliyor.
          if (answer) {
            answer += '\n\n' + event;
            update(answer);
          }
          continue;
        }
        const text = event.replace(/^data: ?/gm, '');
        if (text === '[DONE]') {
          if (!answer.trim()) throw new Error('Asistan boş bir yanıt gönderdi.');
          return answer;
        }
        // .NET parçasının sonundaki LF, sonraki olayın başına taşınabilir.
        // Açıklama başlığını devamındaki metinden ayır, [DONE] öncesine ekleme.
        if (answer && raw.length > event.length) answer += raw.slice(0, raw.length - event.length);
        answer += text;
        update(answer);
      }
      if (done) throw new Error('Yanıt tamamlanmadan bağlantı kesildi. Oturum geçmişini kontrol et.');
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function ask(token: string, sessionId: string, message: string,
  signal: AbortSignal, update: (value: string) => void, selection?: Selection) {
  const payload = json({
    sessionId: id(sessionId),
    message,
    ...(selection ? { selectedMethod: selectedMethod(selection) } : {}),
  });
  const headers = new Headers(payload.headers);
  headers.set('Accept', 'text/event-stream');
  const response = await teamResponse('/chat', token, { ...payload, headers, signal });
  if (!response.body || !response.headers.get('Content-Type')?.toLowerCase().startsWith('text/event-stream')) {
    throw new Error('Sohbet servisi beklenen yanıt biçimini göndermedi.');
  }
  return readAnswer(response.body, update);
}
