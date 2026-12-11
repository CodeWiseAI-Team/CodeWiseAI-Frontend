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
    return {
      file: field(m.file), method: field(m.method), language: field(m.language),
      start_line: count(m.start_line), end_line: count(m.end_line),
      cyclomatic_complexity: count(m.cyclomatic_complexity),
      complexity_warning: flag(m.complexity_warning), long_method_warning: flag(m.long_method_warning),
      ml_risk_score: typeof score === 'number' && score >= 0 && score <= 100 ? score : null,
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
  if (!/\.zip$/i.test(file.name)) return 'Yalnız ZIP dosyası seç.';
  if (!file.size) return 'Boş ZIP gönderilemez.';
  if (file.size > 50 * 1024 * 1024) return 'ZIP en fazla 50 MB olabilir.';
  return '';
}

function path(projectId: string) {
  return '/projects/' + id(projectId);
}

export async function upload(token: string, projectId: string, file: File): Promise<Result> {
  const problem = zipError(file);
  if (problem) throw new Error(problem);
  const body = new FormData();
  body.set('file', file);
  // multipart sınırını tarayıcı belirler. Bu sürüm sonucu aynı istekte döndürür.
  const row = record(await request(path(projectId) + '/upload', token, { method: 'POST', body }));
  if (row.success !== true) throw new Error('Yükleme tamamlanamadı. Analiz geçmişini kontrol et.');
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

export async function detail(token: string, projectId: string, analysisId: string): Promise<Result> {
  const row = record(await request(path(projectId) + '/analyses/' + id(analysisId), token));
  if (id(row.projectId) !== id(projectId) || id(row.analysisId) !== id(analysisId))
    throw new Error('Dönen rapor seçilen kayda ait değil.');
  return result(id(row.analysisId), field(row.originalFileName), field(row.status), row.analysisResult);
}
