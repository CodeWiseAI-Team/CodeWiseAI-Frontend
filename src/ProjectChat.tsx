import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ask, checkReport, messages, newSession, sessions } from './api/chat';
import type { ChatMessage, ChatSession, Method } from './api/chat';
import type { Entry } from './api/analysis';
import { messageOf, SessionExpired } from './api/team';
import { Icon } from './StudioNav';
import type { TableData } from './api/analyzerTypes';
import ChatAnswer from './ChatAnswer';
import './project-chat.css';

type Props = {
  token: string;
  projectId: string;
  analysis: Entry;
  report: TableData;
  method?: Method;
  onExpired: (message: string) => void;
  onClose: () => void;
  expanded: boolean;
  onExpand: () => void;
  onClearMethod: () => void;
};

export default function ProjectChat({ token, projectId, analysis, report, method, onExpired, onClose,
  expanded, onExpand, onClearMethod }: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const followLatest = useRef(true);
  const [available, setAvailable] = useState<ChatSession[]>([]);
  const [sessionId, setSessionId] = useState('');
  const [log, setLog] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const [reply, setReply] = useState('');
  const [status, setStatus] = useState('Oturumlar alınıyor…');
  const [warning, setWarning] = useState('');
  const busy = Boolean(status);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    sessions(token, projectId, controller.signal).then(rows => {
      if (!controller.signal.aborted) setAvailable(rows);
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err instanceof SessionExpired) onExpired(err.message);
      else setWarning('Oturum listesi alınamadı. ' + messageOf(err));
    }).finally(() => {
      if (!controller.signal.aborted) {
        active.current = null;
        setStatus('');
      }
    });
    return () => {
      controller.abort();
      active.current?.abort();
    };
  }, [token, projectId, onExpired]);

  useEffect(() => {
    const box = transcript.current;
    if (box && followLatest.current) box.scrollTop = box.scrollHeight;
  }, [log, reply, pending, expanded]);

  async function run(label: string, work: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setStatus(label);
    setWarning('');
    const timer = window.setTimeout(() => controller.abort(), 150000);
    try {
      await work(controller.signal);
    } catch (err) {
      if (err instanceof SessionExpired) onExpired(err.message);
      else setWarning(controller.signal.aborted
        ? 'İstek durdu. Tekrar göndermeden önce oturumu yenile.'
        : messageOf(err));
    } finally {
      clearTimeout(timer);
      active.current = null;
      setStatus('');
    }
  }

  function selectSession(next: string) {
    void run('Mesajlar alınıyor…', async signal => {
      const saved = next ? await messages(token, next, signal) : [];
      followLatest.current = true;
      setSessionId(next);
      setLog(saved);
      setPending('');
      setReply('');
    });
  }

  function send(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || busy || pending) return;
    const content = draft.trim();
    const selection = method && { analysisId: analysis.analysisId, method };
    void run('Rapor doğrulanıyor…', async signal => {
      await checkReport(token, projectId, analysis.analysisId, signal);
      let target = sessionId;
      if (!target) {
        target = await newSession(token, projectId, signal);
        const session = { sessionId: target, createdAt: new Date().toISOString() };
        setAvailable(list => [session, ...list]);
        setSessionId(target);
      }
      followLatest.current = true;
      setPending(content);
      setReply('');
      setStatus('Asistan yanıtlıyor…');
      await ask(token, target, content, signal, setReply, selection);
      setStatus('Kayıt kontrol ediliyor…');
      const saved = await messages(token, target, signal);
      const last = saved.at(-1);
      if (last?.role !== 'Asistan' || !last.text.trim() || saved.at(-2)?.text !== content) {
        throw new Error('Yanıtın kaydı doğrulanamadı. Oturumu yenile.');
      }
      setLog(saved);
      setPending('');
      setReply('');
      setDraft('');
      await checkReport(token, projectId, analysis.analysisId, signal);
    });
  }

  const suggestions = method ? [
    'Bu metodun satır sayısı, karmaşıklığı ve ML risk puanı nedir?',
    'Bu metot için hangi sınır durumlarını test edebilirim?',
  ] : [
    'Son analizde kaç dosya ve kaç metot var?',
    'Önce hangi metotları incelemeliyim?',
  ];
  return <aside className="project-chat" aria-labelledby="chat-heading">
    <div className="chat-layout">
      <header>
        <div className="live-between">
          <h2 id="chat-heading"><Icon name="sparkle" /> Proje asistanı</h2>
          <div className="chat-controls">
            <button type="button" className="ghost" onClick={onExpand}
              title={expanded ? 'Daralt' : 'Genişlet'} aria-label={expanded ? 'Daralt' : 'Genişlet'}>
              <Icon name={expanded ? 'shrink' : 'expand'} />
            </button>
            <button type="button" className="ghost" onClick={onClose} title="Kapat" aria-label="Kapat">
              <Icon name="close" />
            </button>
          </div>
        </div>
        <p className="chat-target">Son rapor · {analysis.originalFileName} · {analysis.analysisId.slice(0, 8)}</p>
        <div className="chat-picker">
          <select disabled={busy} aria-label="Proje oturumu" value={sessionId} onChange={e => selectSession(e.target.value)}>
            <option value="">+ Yeni sohbet</option>
            {available.map(item => <option value={item.sessionId} key={item.sessionId}>
              {new Date(item.createdAt).toLocaleString('tr-TR')} · {item.sessionId.slice(0, 8)}
            </option>)}
          </select>
          <button type="button" className="ghost" disabled={busy || !sessionId}
            onClick={() => selectSession(sessionId)}><Icon name="refresh" /> Yenile</button>
        </div>
        {method && <section className="chat-measure" aria-label="Kayıtlı metot ölçümleri">
          <details key={JSON.stringify([method.file, method.method, method.start_line])}>
            <summary title={method.file}><span>{method.method}</span></summary>
            <p className="chat-target">{method.file} · {method.method} · satır {method.start_line}</p>
            <p>Satırlar {method.start_line}–{method.end_line} · Karmaşıklık {method.cyclomatic_complexity}
              {' · ML '}{method.ml_risk_score == null ? 'puanı yok' : method.ml_risk_score + '/100'}</p>
            <p>{[method.complexity_warning && 'Karmaşık metot', method.long_method_warning && 'Uzun metot']
              .filter(Boolean).join(' · ') || 'Uyarı yok'}</p>
          </details>
          <button type="button" className="text-button" disabled={busy} onClick={onClearMethod}>Seçimi kaldır</button>
        </section>}
      </header>
      <div ref={transcript} className="chat-transcript" role="log" aria-label="Oturum mesajları"
        onScroll={e => {
          const el = e.currentTarget;
          followLatest.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}>
        {!log.length && !pending && !busy && <div className="chat-welcome">
          <Icon name="sparkle" />
          <h3>{method ? method.method + ' hakkında sor' : 'Raporu birlikte inceleyelim'}</h3>
          <p>{method ? method.file + ' · satır ' + method.start_line :
            report.files.length + ' dosya · ' + report.methods.length + ' metot · Son analiz'}</p>
          {suggestions.map(question => <button key={question} className="chat-example" type="button"
            onClick={() => { setDraft(question); input.current?.focus(); }}><span>{question}</span><Icon name="send" /></button>)}
        </div>}
        {log.map((m, i) => <article key={sessionId + ':' + i} data-role={m.role}>
          <b className="chat-speaker">{m.role === 'Asistan' && <Icon name="sparkle" />}{m.role}</b>
          {m.role === 'Asistan'
            ? <ChatAnswer text={m.text} analysisId={analysis.analysisId} methods={report.methods} />
            : <p>{m.text}</p>}
        </article>)}
        {pending && <article data-role="Sen"><b className="chat-speaker">Sen</b><p>{pending}</p></article>}
        {reply && <article data-role="Asistan">
          <b className="chat-speaker"><Icon name="sparkle" />{busy ? 'Asistan' : 'Kayıt doğrulanmadı'}</b>
          <ChatAnswer text={reply} streaming={busy} analysisId={analysis.analysisId} methods={report.methods} />
        </article>}
      </div>
      <form onSubmit={send}>
        {warning && <p role="alert" className="error">{warning}</p>}
        {busy && <p role="status" className="chat-working">{status}</p>}
        {pending && !busy && <p>Önce Yenile ile kaydı kontrol et. Soru daha önce kaydedilmiş olabilir.</p>}
        <div className="chat-compose">
          <textarea ref={input} aria-label="Sorun" rows={2} value={draft} readOnly={busy || !!pending} required
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (!e.repeat && !busy && !pending) e.currentTarget.form?.requestSubmit();
            }}
            onChange={e => setDraft(e.target.value)} placeholder={method ? method.method + ' hakkında sor…' : 'Rapor hakkında sor…'} />
          <div>
            <small>Shift + Enter ile yeni satır</small>
            {busy && pending
              ? <button className="ghost" type="button" onClick={() => active.current?.abort()}>Durdur</button>
              : <button className="primary" type="submit" disabled={busy || !draft.trim() || !!pending}>Gönder <Icon name="send" /></button>}
          </div>
        </div>
      </form>
    </div>
  </aside>;
}
