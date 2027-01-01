import { field, id, record, request } from './team';
import type { TableData } from './analyzerTypes';

export type Entry = { analysisId: string; originalFileName: string; status: string; createdAt: string };
export type Result = { analysisId: string; file: string; status: string; data?: TableData; problem?: string };

function count(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Ölçüm değeri okunamadı.');
  return value;
}
function flag(value: unknown) {
  if (typeof value !== 'boolean') throw new Error('Uyarı bilgisi eksik.');
  return value;
}

// .NET sonucu JSON metni olarak saklıyor. İleride nesne dönerse de okuyabiliriz.
export function parseReport(raw: unknown): TableData {
  const data = record(typeof raw === 'string' ? JSON.parse(raw) : raw);
  if (!Array.isArray(data.files) || !Array.isArray(data.methods))
    throw new Error('Dosya veya metot listesi eksik.');
  const summary = record(data.summary);
  if (count(summary.file_count) !== data.files.length || count(summary.method_count) !== data.methods.length)
    throw new Error('Özet ile tablo uyuşmuyor.');
  const files = data.files.map(item => {
    const f = record(item);
    return { file: field(f.file), error: f.error ? 'Okunamadı' : undefined };
  });
  const methods = data.methods.map(item => {
    const m = record(item);
    const score = m.ml_risk_score;
    const probability = m.ml_probability;
    const level = m.ml_risk_level;
    return {
      file: field(m.file), method: field(m.method), language: field(m.language),
      start_line: count(m.start_line), end_line: count(m.end_line),
      lines: typeof m.lines === 'number' && Number.isSafeInteger(m.lines) && m.lines >= 0 ? m.lines : undefined,
      cyclomatic_complexity: count(m.cyclomatic_complexity),
      complexity_warning: flag(m.complexity_warning), long_method_warning: flag(m.long_method_warning),
      ml_risk_score: typeof score === 'number' && score >= 0 && score <= 100 ? score : null,
      ml_probability: typeof probability === 'number' && probability >= 0 && probability <= 1 ? probability : null,
      ml_risk_level: typeof level === 'string' && ['Düşük', 'Orta', 'Yüksek', 'Çok yüksek'].includes(level) ? level : null,
    };
  });
  return { files, methods };
}

function result(analysisId: string, file: string, status: string, raw: unknown): Result {
  const meta = { analysisId, file, status };
  if (status.toLowerCase() !== 'completed') return meta;
  try {
    return { ...meta, data: parseReport(raw) };
  } catch {
    return { ...meta, problem: 'Analiz kaydı var ancak rapor okunamadı. Geçmişten yeniden aç ve gerekirse Swagger ile kontrol et.' };
  }
}

export function zipError(file: File) {
  if (!/\.zip$/i.test(file.name)) return 'Bir ZIP arşivi (.zip) seç. Tek bir Python dosyası için Kod yaz sekmesini kullanabilirsin.';
  if (!file.size) return 'Boş dosya seçtin. Kaynak kodunu ZIP olarak sıkıştırıp tekrar dene.';
  if (file.size > 50 * 1024 * 1024) return 'ZIP dosyası 50 MB sınırını aşıyor. Bağımlılık klasörlerini çıkarıp yeniden sıkıştır.';
  return '';
}

function readSlice(blob: Blob) {
  return new Promise<DataView>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => reject(new Error('Okuma kesildi.'));
    reader.onload = () => resolve(new DataView(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(blob);
  });
}

// Standart, tek parçalı ZIP için ön kontrol. İçeriği açmaz ve sunucu doğrulamasının yerini tutmaz.
export async function checkZip(file: File): Promise<string> {
  const issue = zipError(file);
  if (issue) return issue;
  const empty = 'Arşiv boş. Kaynak dosyalarını ZIP içine ekle.';
  const broken = 'ZIP dosyası eksik veya bozuk görünüyor. Arşivi yeniden oluştur.';
  try {
    const head = await readSlice(file.slice(0, 4));
    const signature = head.byteLength === 4 ? head.getUint32(0, true) : 0;
    if (signature === 0x06054b50) return empty;
    if (signature !== 0x04034b50)
      return 'ZIP biçimi tanınmadı. Kaynak dosyalarını ZIP olarak sıkıştırıp tekrar seç.';

    // Son dizin kaydı 22 bayt, sonuna eklenebilen yorum en fazla 65.535 bayt.
    const tail = await readSlice(file.slice(-(22 + 65535)));
    for (let i = tail.byteLength - 22; i >= 0; i--) {
      if (tail.getUint32(i, true) !== 0x06054b50 || i + 22 + tail.getUint16(i + 20, true) !== tail.byteLength) continue;
      if (tail.getUint16(i + 10, true) === 0) return empty;
      if (tail.getUint16(i + 4, true) !== 0 || tail.getUint16(i + 6, true) !== 0)
        return 'Tek parçalı bir ZIP arşivi seç.';
      return '';
    }
    return broken;
  } catch {
    return 'Dosya okunamadı. Dosyanın hâlâ bilgisayarında olduğunu kontrol edip tekrar seç.';
  }
}

function path(projectId: string) {
  return '/projects/' + id(projectId);
}

export async function upload(token: string, projectId: string, file: File): Promise<Result> {
  const problem = await checkZip(file);
  if (problem) throw new Error(problem);
  const body = new FormData();
  body.set('file', file);
  // multipart sınırını tarayıcı belirler. Bu sürüm sonucu aynı istekte döndürür.
  const row = record(await request(path(projectId) + '/upload', token, { method: 'POST', body }));
  if (row.success !== true) throw new Error('Sunucu yüklemeyi doğrulamadı.');
  return result(id(row.analysisId), file.name, 'Completed', row.analysisResult);
}

export async function history(token: string, projectId: string, signal?: AbortSignal): Promise<Entry[]> {
  const rows = await request(path(projectId) + '/analyses', token, { signal });
  if (!Array.isArray(rows)) throw new Error('Geçmiş listesi okunamadı.');
  return rows.map(item => {
    const row = record(item);
    return {
      analysisId: id(row.analysisId), originalFileName: field(row.originalFileName),
      status: field(row.status), createdAt: field(row.createdAt),
    };
  });
}

export async function detail(token: string, projectId: string, analysisId: string, signal?: AbortSignal): Promise<Result> {
  const row = record(await request(path(projectId) + '/analyses/' + id(analysisId), token, { signal }));
  if (id(row.projectId) !== id(projectId) || id(row.analysisId) !== id(analysisId))
    throw new Error('Dönen rapor seçilen kayda ait değil.');
  return result(id(row.analysisId), field(row.originalFileName), field(row.status), row.analysisResult);
}
