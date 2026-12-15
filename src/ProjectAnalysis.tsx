import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { detail, history, upload, zipError } from './api/analysis';
import type { Entry, Result } from './api/analysis';
import { SessionExpired, messageOf } from './api/team';
import ProjectChat from './ProjectChat';
import type { TableData } from './api/analyzerTypes';
import { latestComplete } from './api/chat';
import AnalizOlcumTablosu from './AnalizOlcumTablosu';

type Props = { projectId: string; token: string; onExpired: (reason: string) => void };

function statusText(status: string) {
  switch (status.toLowerCase()) {
    case 'completed': return 'Tamamlandı';
    case 'failed': return 'Başarısız';
    case 'queued': return 'Sırada';
    case 'running':
    case 'processing': return 'İşleniyor';
    default: return 'Durum doğrulanamadı';
  }
}

type Method = TableData['methods'][number];

function Report({ value, onAsk }: { value: Result; onAsk?: (method?: Method) => void }) {
  const { data, file, analysisId, status, problem } = value;
  const scored = data?.methods.filter(m => m.ml_risk_score != null).length ?? 0;
  const unread = data?.files.filter(f => f.error).length ?? 0;
  return <>
    <section className="panel" aria-label="Analiz durumu">
      <span className="live-tag">ANALİZ DURUMU</span>
      <h2>{file} · {statusText(status)}</h2>
      <p className="muted">Analiz kimliği <code>{analysisId}</code></p>
      {problem && <p className="error" role="alert">{problem}</p>}
      {!data && !problem && (status.toLowerCase() === 'failed'
        ? <p role="alert" className="error">Bu analiz başarısız oldu. ZIP içeriğini ve analiz servisini kontrol et.</p>
        : <p>Güncel durum için geçmişi yenileyip aynı kaydı tekrar aç.</p>)}
      {data && onAsk && <button className="primary" type="button"
        onClick={() => onAsk()}>Proje asistanını aç</button>}
      {data && !onAsk && <p className="muted">
        Sohbet için geçmişi yenileyip son tamamlanan analizi aç.
      </p>}
      {data && <>
        <p><strong>{data.files.length} dosya · {data.methods.length} metot</strong></p>
        {unread > 0 && <p className="error" role="alert">{unread} dosya okunamadı. Ölçümler eksik olabilir.</p>}
        <p className="muted">{scored
          ? scored + ' metot için model puanı geldi. Çizgi puan bulunmadığını gösterir.'
          : 'Bu kayıtta model puanı yok. Karmaşıklık, metottaki karar yollarını ölçer.'}</p>
      </>}
    </section>
    {data && <AnalizOlcumTablosu data={data} onAsk={onAsk} />}
  </>;
}

export default function ProjectAnalysis({ token, projectId, onExpired }: Props) {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [version, setVersion] = useState(0);
  const [listError, setListError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [chat, setChat] = useState<{ method?: Method } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setListError('');
    setRows(null);
    history(token, projectId, signal).then(items => {
      if (!signal.aborted) setRows(items);
    }).catch(err => {
      if (signal.aborted) return;
      if (err instanceof SessionExpired) onExpired(err.message);
      else setListError(messageOf(err));
    });
    return () => controller.abort();
  }, [token, projectId, version, onExpired]);

  async function run(label: string, action: () => Promise<Result>, sending = false) {
    if (busy) return;
    setBusy(label);
    setResult(null);
    setError('');
    try {
      const value = await action();
      if (mounted.current) {
        setResult(value);
        setFile(null);
        if (input.current) input.current.value = '';
      }
    } catch (err) {
      if (!mounted.current) return;
      if (err instanceof SessionExpired) onExpired(err.message);
      else setError(messageOf(err) + (sending ? ' Yeni yüklemeden önce geçmişe bak.' : ''));
    } finally {
      if (mounted.current) {
        setBusy('');
        // İstek başarısız olsa bile API bir Failed kaydı saklamış olabilir.
        if (sending) setVersion(n => n + 1);
      }
    }
  }

  function send(e: FormEvent) {
    e.preventDefault();
    if (file) void run(file.name + ' gönderiliyor. Analiz sonucu bekleniyor…', () => upload(token, projectId, file), true);
  }

  const latest = latestComplete(rows ?? []);
  const canAsk = latest && result?.data && result.analysisId === latest.analysisId;

  return <div className="live-stack">
    <form className="panel" onSubmit={send}>
      <h2>Yeni analiz</h2>
      <p className="muted">Bu projeye her yükleme ayrı bir kayıt ekler. En fazla 50 MB büyüklüğünde bir ZIP seç.</p>
      <div className="live-row">
        <label>ZIP dosyası
          <input type="file" ref={input} accept=".zip,application/zip" disabled={!!busy}
            onChange={e => {
              const chosen = e.target.files?.[0] ?? null;
              const problem = chosen ? zipError(chosen) : '';
              setResult(null);
              setError(problem);
              setFile(problem ? null : chosen);
              if (problem) e.target.value = '';
            }} />
        </label>
        <button className="primary" disabled={!!busy || !file}>Yükle ve analiz et</button>
      </div>
    </form>
    {busy && <p className="notice" role="status">{busy}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {result && <Report key={result.analysisId} value={result}
      onAsk={canAsk ? method => setChat({ method }) : undefined} />}
    {latest && canAsk && chat && <ProjectChat token={token} projectId={projectId}
      analysis={latest} method={chat.method} onExpired={onExpired} onClose={() => setChat(null)} />}
    <section className="panel" aria-label="Analiz geçmişi">
      <div className="live-between">
        <h2>Analiz geçmişi</h2>
        <button className="ghost" disabled={!!busy || (!rows && !listError)}
          onClick={() => setVersion(n => n + 1)}>Geçmişi yenile</button>
      </div>
      {listError && <p role="alert" className="error">Geçmiş alınamadı. {listError}</p>}
      {!rows && !listError && <p>Geçmiş yükleniyor…</p>}
      {rows?.length === 0 && <p>Bu projede henüz analiz yok.</p>}
      {latest && <p className="muted">Asistanın kullandığı son rapor · {latest.originalFileName} · {latest.analysisId.slice(0, 8)}</p>}
      {rows?.map(r => <article className="live-entry" key={r.analysisId}>
        <div><strong>{r.originalFileName} · {statusText(r.status)}</strong>
          <p className="muted">{new Date(r.createdAt).toLocaleString('tr-TR')} · {r.analysisId.slice(0, 8)}</p></div>
        <button className="ghost" disabled={!!busy}
          aria-label={r.originalFileName + ' ' + r.analysisId.slice(0, 8) + ' kaydını aç'}
          onClick={() => {
            void run('Kayıt açılıyor…', () => detail(token, projectId, r.analysisId));
            input.current?.closest('.page-body')?.scrollIntoView?.({ block: 'start' });
          }}>Kaydı aç</button>
      </article>)}
    </section>
  </div>;
}
