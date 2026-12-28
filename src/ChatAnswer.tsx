import { memo } from 'react';
import type { Method } from './api/chat';
import ChatText, { CopyButton } from './ChatText';

type Props = {
  text: string;
  analysisId: string;
  methods: Method[];
  streaming?: boolean;
};

const prefix = '**Metot Metrikleri:**\nSelected Method Details\n';
const separator = '\n**Açıklama:**';

// API bu sürümde oturum geçmişine metot kimliğini yanıt metni içinde yazıyor.
// Yalnız kimliği çöz. Sayıları her zaman açık analizin kendi JSON kaydından oku.
function findMethod(header: string, analysisId: string, methods: Method[]) {
  const match = header.slice(prefix.length).match(
    /^Analysis ID: ([\da-f-]{36})\nMethod: ([^\n]+)\nFile: ([^\n]+)\nStart Line: (\d+)\n/i
  );
  if (!match) return { error: 'Metot bilgisi doğrulanamadı.' };
  const [, id, name, file, start] = match;
  if (id.toLowerCase() !== analysisId.toLowerCase()) {
    return { error: 'Bu yanıt farklı bir analize ait (' + id.slice(0, 8) + ').' };
  }
  const candidates = methods.filter(m => m.file === file && m.method === name && m.start_line === Number(start));
  if (candidates.length !== 1) return { error: 'Bu metot açık raporda tek bir kayıtla eşleşmedi.' };
  return { method: candidates[0] };
}

function MetricCard({ method: m }: { method: Method }) {
  const score = m.ml_risk_score == null ? 'Puan yok' : m.ml_risk_score + '/100';
  const warnings = [m.complexity_warning && 'Karmaşık metot', m.long_method_warning && 'Uzun metot']
    .filter(Boolean).join(' · ') || 'Uyarı yok';
  const range = m.start_line === m.end_line ? String(m.start_line) : m.start_line + '–' + m.end_line;
  const stats = [
    m.lines == null ? ['Satır aralığı', range] : ['Satır', String(m.lines)],
    ['Karmaşıklık', String(m.cyclomatic_complexity)],
    ['ML riski', score],
  ];
  const probability = m.ml_probability == null ? '' :
    m.ml_probability.toLocaleString('tr-TR', { style: 'percent', maximumFractionDigits: 2 });
  const level = m.ml_risk_score != null ? m.ml_risk_level : null;
  const summary = [m.method + ' · ' + m.file + ' · satır ' + range,
    ...stats.map(([label, value]) => label + ' ' + value), warnings,
    level && 'Risk düzeyi ' + level, probability && 'Model olasılığı ' + probability]
    .filter(Boolean).join('\n');

  return <section className="chat-data" aria-label="Rapor ölçümleri">
    <div className="chat-source"><strong>{m.method}</strong><span>Analiz raporu</span></div>
    <div className="chat-path">{m.file} · satır {range}</div>
    <dl>{stats.map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="chat-flags">
      <span data-warning={m.complexity_warning || m.long_method_warning}>{warnings}</span>
      {level && <span>Risk düzeyi · {level}</span>}
    </div>
    {m.ml_risk_score == null && !probability
      ? <p>Bu metot için model puanı hesaplanmamış.</p>
      : <p>{probability && 'Model olasılığı ' + probability + '. '}
          {m.ml_risk_score != null && 'ML puanı, metotları göreli riske göre sıralar.'}</p>}
    <CopyButton value={summary} label="Ölçümleri kopyala" />
  </section>;
}

export default memo(function ChatAnswer({ text, analysisId, methods, streaming }: Props) {
  const normalized = text.replace(/\r\n?/g, '\n').trimStart();
  if (!normalized.startsWith(prefix)) {
    if (streaming && prefix.startsWith(normalized)) return <p>Yanıt alınıyor…</p>;
    return <>
      <ChatText text={text} />
      {!streaming && <CopyButton label="Yanıtı kopyala" value={text} />}
    </>;
  }

  const split = normalized.indexOf(separator);
  if (split < 0 && streaming) return <p>Metot bilgileri alınıyor…</p>;
  const result = split < 0 ? { error: 'Yanıt biçimi tanınmadı.' }
    : findMethod(normalized.slice(0, split), analysisId, methods);
  if (!result.method) {
    return <div className="chat-history-note">
      <p>{result.error}</p>
      <details className="chat-original"><summary>Özgün yanıt</summary><pre>{text}</pre></details>
    </div>;
  }
  const comment = normalized.slice(split + separator.length).trim();
  return <>
    <MetricCard method={result.method} />
    {comment && <details className="chat-comment">
      <summary>Yapay zekâ yorumu</summary>
      <p className="chat-caution">Yorum hatalı olabilir. Ölçümler için analiz raporunu esas al.</p>
      <ChatText text={comment} />
    </details>}
    {!streaming && <details className="chat-original">
      <summary>Özgün yanıt</summary>
      <pre>{text}</pre>
    </details>}
  </>;
});
