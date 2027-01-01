import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { detail, history as analyses, upload } from './api/analysis';
import ZipUpload from './ZipUpload';
import type { Entry, Result } from './api/analysis';
import { SessionExpired, messageOf } from './api/team';
import ProjectChat from './ProjectChat';
import type { TableData } from './api/analyzerTypes';
import { latestComplete } from './api/chat';
import AnalizOlcumTablosu from './AnalizOlcumTablosu';
import './analysis-input.css';
import StudioNav, { Icon, type Destination } from './StudioNav';
import { currentVisit, firstPage, type WorkspacePage } from './workspaceHistory';

const PythonEditor = lazy(() => import('./PythonEditor').catch(() => ({
  default: () => <p className="error" role="alert">Editör yüklenemedi. Sayfayı yenile veya ZIP yükle.</p>,
})));

type Props = {
  projectId: string; token: string; onExpired: (reason: string) => void;
  projectName?: string; onBack?: () => void;
  page?: WorkspacePage; onNavigate?: (next: WorkspacePage, replace?: boolean) => void;
};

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
  const flagged = data?.methods.filter(m => m.complexity_warning || m.long_method_warning).length ?? 0;
  const unread = data?.files.filter(f => f.error).length ?? 0;
  return <>
    <section className="panel studio-summary" aria-label="Analiz durumu">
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
        <div className="studio-metrics">
          <div><span>Dosya</span><strong>{data.files.length}</strong></div>
          <div><span>Metot</span><strong>{data.methods.length}</strong></div>
          <div><span>Uyarılı metot</span><strong>{flagged}</strong></div>
          <div><span>ML puanlı</span><strong>{scored}</strong></div>
        </div>
        {unread > 0 && <p className="error" role="alert">{unread} dosya okunamadı. Ölçümler eksik olabilir.</p>}
        <p className="muted">{scored
          ? scored + ' metot için model puanı geldi. Çizgi puan bulunmadığını gösterir.'
          : 'Bu kayıtta model puanı yok. Karmaşıklık, metottaki karar yollarını ölçer.'}</p>
      </>}
    </section>
    {data && <AnalizOlcumTablosu data={data} onAsk={onAsk} />}
  </>;
}

export default function ProjectAnalysis({ token, projectId, onExpired, projectName = 'Proje', onBack,
  page: controlled, onNavigate }: Props) {
  const [standalone, setStandalone] = useState(firstPage);
  const page = controlled ?? standalone;
  const { source: mode, section, analysisId, panel } = page;
  const expanded = panel === 'full';
  const current = useRef(page);
  current.current = page;
  function move(change: Partial<WorkspacePage>, replace = false) {
    const next = { ...page, list: false, ...change };
    if (onNavigate) onNavigate(next, replace);
    else setStandalone(next);
  }

  const [rows, setRows] = useState<Entry[] | null>(null);
  const [version, setVersion] = useState(0);
  const [listError, setListError] = useState('');
  const [editorOpened, setEditorOpened] = useState(mode === 'code');
  const [sending, setSending] = useState('');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [readError, setReadError] = useState('');
  const [chat, setChat] = useState<{ id: string; method?: Method } | null>(null);
  const [conversationHost, setConversationHost] = useState<HTMLDivElement | null>(null);
  const [cached, setCached] = useState<Result | null>(null);
  const [revision, setRevision] = useState(0);
  const busy = sending || (reading ? 'Kayıt açılıyor…' : '');
  const result = cached?.analysisId === analysisId ? cached : null;
  const latest = latestComplete(rows ?? []);
  const canAsk = !!(latest && result?.data && result.analysisId === latest.analysisId);
  const chatOpen = canAsk && panel !== 'off';
  const chatMounted = !!(latest && cached?.analysisId === latest.analysisId && cached.data
    && (chatOpen || chat?.id === latest.analysisId));
  const report = useRef<HTMLDivElement>(null);
  const past = useRef<HTMLElement>(null);
  const source = useRef<HTMLElement>(null);
  const assistant = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const previousPage = useRef<WorkspacePage | null>(null);

  useEffect(() => {
    if (mode === 'code') setEditorOpened(true);
    if (chatOpen && latest && chat?.id !== latest.analysisId) setChat({ id: latest.analysisId });
  }, [mode, chatOpen, latest, chat?.id]);

  useEffect(() => {
    const previous = previousPage.current;
    previousPage.current = page;
    if (chatOpen && page.list) return;
    const toChat = chatOpen && (expanded || previous?.panel !== panel || previous.section === section);
    const ref = toChat ? assistant : section === 'history' ? past : section === 'report' ? report : source;
    ref.current?.scrollIntoView?.({ block: 'start' });
    if (toChat) assistant.current?.querySelector('textarea')?.focus({ preventScroll: true });
  }, [page, panel, expanded, section, result, chatOpen, chat?.method]);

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
    analyses(token, projectId, signal).then(items => {
      if (!signal.aborted) setRows(items);
    }).catch(err => {
      if (signal.aborted) return;
      if (err instanceof SessionExpired) onExpired(err.message);
      else setListError(messageOf(err));
    });
    return () => controller.abort();
  }, [token, projectId, version, onExpired]);

  // Geri / İleri yalnız kaydı okur. Geç biten bir istek farklı bir ekranı değiştiremez.
  useEffect(() => {
    setReading(false);
    setReadError('');
    if (!analysisId || !rows || result || sending) return;
    if (!rows.some(entry => entry.analysisId === analysisId)) {
      setReadError('Kayıt artık bu projenin geçmişinde bulunmuyor.');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    setReading(true);
    detail(token, projectId, analysisId, signal).then(value => {
      if (!signal.aborted) setCached(value);
    }).catch(err => {
      if (signal.aborted) return;
      if (err instanceof SessionExpired) onExpired(err.message);
      else setReadError(messageOf(err));
    }).finally(() => { if (!signal.aborted) setReading(false); });
    return () => controller.abort();
  }, [analysisId, token, projectId, result, rows, revision, onExpired, sending]);

  async function send(archive: File) {
    if (busy) return;
    setSending(archive.name + ' gönderiliyor. Analiz sonucu bekleniyor…');
    setChat(null);
    setCached(null);
    setError('');
    try {
      const value = await upload(token, projectId, archive);
      if (!mounted.current || current.current !== page) return;
      setCached(value);
      move({ section: 'report', analysisId: value.analysisId, panel: 'off' });
      return value;
    } catch (err) {
      if (!mounted.current) return;
      if (err instanceof SessionExpired) { onExpired(err.message); return; }
      if (current.current !== page) return;
      setError(messageOf(err) + ' Tekrar göndermeden önce analiz geçmişini kontrol et.');
      move({ section: mode, analysisId: null, panel: 'off' }, true);
    } finally {
      if (mounted.current) {
        setSending('');
        setVersion(n => n + 1);
      }
    }
  }

  function changeMode(next: 'code' | 'zip') {
    if (busy) return;
    setError('');
    move({ section: next, source: next, panel: expanded ? 'off' : panel });
  }

  function askMethod(method?: Method) {
    if (!latest || !canAsk) return;
    setChat({ id: latest.analysisId, method });
    move({ panel: 'side' });
  }

  function read(entry: Entry, open: WorkspacePage['panel'] = 'off') {
    if (busy) return;
    setError('');
    if (entry.analysisId === analysisId && !result) setRevision(n => n + 1);
    if (result && result.analysisId === entry.analysisId && !result.data) setCached(null);
    if (chat && chat.id !== entry.analysisId) setChat(null);
    move({ section: 'report', analysisId: entry.analysisId, panel: open });
  }

  function navigate(dest: Destination, full = false) {
    if (busy) return;
    if (dest === 'chat') {
      const next = full ? 'full' : 'side';
      if (canAsk) move({ panel: next });
      else if (latest && !result) read(latest, next);
      return;
    }
    if (dest === 'report' && !result) {
      if (latest) return read(latest);
      dest = 'history';
    }
    if (dest === 'code' || dest === 'zip') return changeMode(dest);
    move({ section: dest, panel: 'off' });
  }

  const canChat = Boolean(latest && (!result || canAsk));
  const toggleChat = () => chatOpen ? move({ panel: 'off' }) : navigate('chat');
  const closeChat = () => {
    setChat(null);
    move({ panel: 'off' });
    toggle.current?.focus({ preventScroll: true });
  };
  function toggleList(open: boolean) {
    // Listeyi kapatırken aynı sohbete ait ikinci bir geçmiş kaydı ekleme.
    if (!open && onNavigate && currentVisit()?.page.list && window.history.length > 1) {
      window.history.back();
    } else move({ list: open });
  }

  return <div className="app-shell live studio">
    <StudioNav selected={expanded && chatOpen ? 'chat' : section} onBack={onBack} onChoose={dest => navigate(dest, true)}
      conversationRef={expanded && chatOpen ? setConversationHost : undefined}
      rows={rows} busy={!!busy} currentId={result?.analysisId} canChat={canChat} onRead={entry => read(entry)} />
    <main className="studio-main">
      <header className="studio-bar">
        <h1>{projectName}</h1>
        <div>
          <button type="button" className="ghost studio-toggle" ref={toggle} aria-pressed={chatOpen}
            disabled={!!busy || !canChat} onClick={toggleChat}
            title={!canChat ? 'Asistan son tamamlanan raporda açılır.' : undefined}>
            <Icon name="sparkle" />{chatOpen ? 'Asistanı gizle' : 'Asistanı aç'}
          </button>
          <button className="ghost" onClick={() => onExpired('')}>Çıkış yap</button>
        </div>
      </header>
      <div className={'studio-body' + (chatOpen ? expanded ? ' full' : ' split' : '')}>
        <div className="live-stack studio-work" hidden={chatOpen && expanded}>
          <section className="panel analysis-input" aria-label="Yeni analiz" ref={source}>
            <div className="live-between">
              <h2>Yeni analiz</h2>
              <div className="source-tabs" role="tablist" aria-label="Analiz kaynağı">
                {(['zip', 'code'] as const).map(tab => (
                  <button key={tab} id={'source-' + tab} type="button" role="tab"
                    aria-selected={mode === tab} aria-controls={'panel-' + tab}
                    tabIndex={mode === tab ? 0 : -1} disabled={!!busy}
                    onClick={() => changeMode(tab)}
                    onKeyDown={e => {
                      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                      e.preventDefault();
                      const next = e.key === 'Home' ? 'zip' : e.key === 'End' ? 'code' : tab === 'zip' ? 'code' : 'zip';
                      changeMode(next);
                      document.getElementById('source-' + next)?.focus();
                    }}>
                    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
                      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d={tab === 'zip' ? 'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6' : 'm7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18'} />
                    </svg>
                    {tab === 'zip' ? 'ZIP yükle' : 'Kod yaz'}
                  </button>
                ))}
              </div>
            </div>
            <ZipUpload visible={mode === 'zip'} busy={!!busy} onSelect={() => setError('')} onSend={send} />
            <div role="tabpanel" id="panel-code" aria-labelledby="source-code" hidden={mode !== 'code'}>
              {editorOpened && <Suspense fallback={<p role="status">Editör açılıyor…</p>}>
                <PythonEditor busy={!!busy} result={result} onSend={send} onAsk={canAsk ? askMethod : undefined} />
              </Suspense>}
            </div>
          </section>
          <div className="live-stack studio-report" ref={report}>
            {busy && <p className="notice" role="status">{busy}</p>}
            {(error || readError) && <div role="alert" className="analysis-issue">
              <strong>İşlem tamamlanamadı</strong><span>{readError || error}</span>
            </div>}
            {result && <Report key={result.analysisId} value={result} onAsk={canAsk ? askMethod : undefined} />}
          </div>
          <section className="panel" aria-label="Analiz geçmişi" ref={past}>
            <div className="live-between">
              <h2>Analiz geçmişi</h2>
              <button className="ghost" disabled={!!busy || (!rows && !listError)}
                onClick={() => { setChat(null); move({ panel: 'off' }, true); setVersion(n => n + 1); }}>Geçmişi yenile</button>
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
                onClick={() => read(r)}>Kaydı aç</button>
            </article>)}
          </section>
        </div>
        {latest && chatMounted && cached?.data && <div className="studio-assistant" ref={assistant} hidden={!chatOpen}>
          <ProjectChat key={latest.analysisId} token={token} projectId={projectId}
            analysis={latest} report={cached.data} method={chat?.id === latest.analysisId ? chat.method : undefined} onExpired={onExpired} onClose={closeChat}
            expanded={expanded} onExpand={() => move({ panel: expanded ? 'side' : 'full' })}
            showList={page.list} onList={toggleList}
            conversationHost={conversationHost} onSelectMethod={method => setChat({ id: latest.analysisId, method })} />
        </div>}
      </div>
    </main>
  </div>;
}
