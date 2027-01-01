import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import ChatHistory from './ChatHistory';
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
  showList: boolean;
  onList: (visible: boolean) => void;
  conversationHost: HTMLDivElement | null;
  onSelectMethod: (method?: Method) => void;
};

export default function ProjectChat({ token, projectId, analysis, report, method, onExpired, onClose,
  expanded, onExpand, showList, onList, conversationHost, onSelectMethod }: Props) {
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
  const [revision, setRevision] = useState(0);
  const [listFailed, setListFailed] = useState(false);
  const [away, setAway] = useState(false);
  const returnButton = useRef<HTMLButtonElement>(null);
  // Bu iki kayıt yalnız açık proje ve raporun bileşen ömrü boyunca tutulur.
  const drafts = useRef(new Map<string, { text: string; method?: Method }>());
  const titles = useRef(new Map<string, string>());
  const busy = Boolean(status);
  const welcome = !log.length && !pending && !busy;

  function titleFrom(id: string, rows: ChatMessage[]) {
    const first = rows.find(row => row.role === 'Sen')?.text.trim();
    if (first) titles.current.set(id, first.replace(/\s+/g, ' ').slice(0, 120));
  }

  function follow() {
    followLatest.current = true;
    setAway(false);
    const box = transcript.current;
    if (box) box.scrollTop = box.scrollHeight;
  }

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 20000);
    sessions(token, projectId, controller.signal).then(rows => {
      if (!controller.signal.aborted) setAvailable(rows);
    }).catch(err => {
      if (active.current !== controller) return;
      setListFailed(true);
      if (err instanceof SessionExpired) onExpired(err.message);
      else setWarning(controller.signal.aborted ? 'Oturum listesi zamanında alınamadı.' :
        'Oturum listesi alınamadı. ' + messageOf(err));
    }).finally(() => {
      clearTimeout(timer);
      if (active.current === controller) {
        active.current = null;
        setStatus('');
      }
    });
    return () => {
      clearTimeout(timer);
      active.current?.abort();
      active.current = null;
    };
  }, [token, projectId, onExpired, revision]);

  function refreshList() {
    if (active.current) return;
    setStatus('Sohbetler yükleniyor…');
    setWarning('');
    setListFailed(false);
    setRevision(n => n + 1);
  }

  useEffect(() => {
    const box = transcript.current;
    if (box && followLatest.current) box.scrollTop = box.scrollHeight;
  }, [log, reply, pending, expanded, showList]);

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
      if (active.current !== controller) return;
      if (err instanceof SessionExpired) onExpired(err.message);
      else setWarning(controller.signal.aborted
        ? 'İstek durdu. Tekrar göndermeden önce oturumu yenile.'
        : messageOf(err));
    } finally {
      clearTimeout(timer);
      if (active.current === controller) {
        active.current = null;
        setStatus('');
      }
    }
  }

  function selectSession(next: string) {
    if (busy) return;
    if (showList) onList(false);
    if (!next && !sessionId) {
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
      return;
    }
    void run('Mesajlar alınıyor…', async signal => {
      const saved = next ? await messages(token, next, signal) : [];
      if (signal.aborted) return;
      if (next) titleFrom(next, saved);
      if (next !== sessionId) {
        // Bir oturumun taslağı ve metot seçimi başka sohbete karışmasın.
        if (!pending && (draft || method)) drafts.current.set(sessionId, { text: draft, method });
        else drafts.current.delete(sessionId);
        const previous = drafts.current.get(next);
        setDraft(previous?.text ?? '');
        onSelectMethod(previous?.method);
      } else if (pending && saved.length > log.length &&
          saved.slice(log.length).some(row => row.role === 'Sen' && row.text === pending)) {
        setDraft('');
      }
      follow();
      setSessionId(next);
      setLog(saved);
      setPending('');
      setReply('');
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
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
        drafts.current.delete('');
      }
      follow();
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
      titleFrom(target, saved);
      drafts.current.delete(target);
      setLog(saved);
      setPending('');
      setReply('');
      setDraft('');
      await checkReport(token, projectId, analysis.analysisId, signal);
    });
  }

  const suggestions = method ? [
    ['Ölçümleri açıkla', 'Bu metodun satır sayısı, karmaşıklığı ve ML risk puanı nedir?', 'report'],
    ['Test öner', 'Bu metot için hangi sınır durumlarını test edebilirim?', 'code'],
    ['Uyarıları incele', 'Seçtiğim metot hangi uyarıları almış? Nedenlerini açıkla.', 'find'],
  ] as const : [
    ['Raporu özetle', 'Son analizde kaç dosya ve kaç metot var?', 'report'],
    ['Riskli metotlar', 'Önce hangi metotları incelemeliyim?', 'find'],
    ['Test öner', 'Bu rapordaki en karmaşık metot için hangi testleri önerirsin?', 'code'],
  ] as const;

  const historyProps = { sessions: available, titles: titles.current, current: sessionId,
    busy, failed: listFailed, onChoose: selectSession, onRefresh: refreshList };
  const activeTitle = titles.current.get(sessionId) || (sessionId ? 'Sohbet ' + sessionId.slice(0, 8) : 'Proje asistanı');
  const docked = expanded && !!conversationHost;

  return <aside className="project-chat" aria-label="Proje asistanı">
    {showList ? <ChatHistory {...historyProps} onReturn={() => {
      onList(false);
      requestAnimationFrame(() => returnButton.current?.focus());
    }} /> : docked && createPortal(<ChatHistory {...historyProps} />, conversationHost)}
    <div className="chat-layout" hidden={showList}>
      <header>
        <div className="chat-bar">
          <button type="button" className="chat-icon chat-open-list" ref={returnButton} disabled={busy}
            title="Sohbetler" aria-label="Sohbetler" onClick={() => onList(true)}>
            <Icon name="history" /><span>Sohbetler</span>
          </button>
          <h2 title={activeTitle}>{activeTitle}</h2>
          <div className="chat-controls">
            <button type="button" className="chat-icon chat-new" aria-label="Yeni sohbet" title="Yeni sohbet"
              disabled={busy} onClick={() => selectSession('')}><Icon name="add" /></button>
            {sessionId && <button type="button" className="chat-icon" title="Mesajları yenile" aria-label="Yenile"
              disabled={busy} onClick={() => selectSession(sessionId)}><Icon name="refresh" /></button>}
            <button type="button" className="chat-icon" onClick={onExpand}
              title={expanded ? 'Daralt' : 'Genişlet'} aria-label={expanded ? 'Daralt' : 'Genişlet'}>
              <Icon name={expanded ? 'shrink' : 'expand'} />
            </button>
            <button type="button" className="chat-icon" onClick={onClose} title="Kapat" aria-label="Kapat">
              <Icon name="close" />
            </button>
          </div>
        </div>
        <p className="chat-target"><Icon name="file" /> Son rapor · {analysis.originalFileName} · {analysis.analysisId.slice(0, 8)}</p>
      </header>
      <div className={'chat-stage' + (welcome ? ' welcome' : '')}>
        <div ref={transcript} className="chat-transcript" role="log" aria-label="Oturum mesajları"
          onScroll={event => {
            const box = event.currentTarget;
            followLatest.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
            setAway(!followLatest.current);
          }}>
          {welcome && <div className="chat-welcome">
            <div className="assistant-mark" aria-hidden="true"><Icon name="sparkle" /></div>
            <h3>{method ? method.method + ' hakkında sor' : 'Raporu birlikte inceleyelim'}</h3>
            <p>{method ? method.file + ' · satır ' + method.start_line :
              report.files.length + ' dosya · ' + report.methods.length + ' metot · ' +
              report.methods.filter(m => m.complexity_warning || m.long_method_warning).length + ' uyarılı metot'}</p>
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
          {away && !welcome && <button type="button" className="chat-jump" onClick={follow}
            aria-label="Son mesaja git" title="Son mesaja git"><Icon name="send" /></button>}
          {warning && <p role="alert" className="error">{warning}
            {listFailed && <button className="text-button" type="button" onClick={refreshList} disabled={busy}>Yeniden dene</button>}
          </p>}
          {busy && <p role="status" className="chat-working">{status}</p>}
          {pending && !busy && <p>Soru kaydedilmiş olabilir. <button type="button" className="text-button"
            onClick={() => selectSession(sessionId)}>Kaydı kontrol et</button></p>}
          <div className="chat-compose">
            {method && <section className="chat-measure" aria-label="Kayıtlı metot ölçümleri">
              <details key={JSON.stringify([method.file, method.method, method.start_line])}>
                <summary title={method.file}><span>{method.method}</span></summary>
                <p>{method.file} · satır {method.start_line}</p>
                <p>Satırlar {method.start_line}–{method.end_line} · Karmaşıklık {method.cyclomatic_complexity}
                  {' · ML '}{method.ml_risk_score == null ? 'puanı yok' : method.ml_risk_score + '/100'}</p>
                <p>{[method.complexity_warning && 'Karmaşık metot', method.long_method_warning && 'Uzun metot']
                  .filter(Boolean).join(' · ') || 'Uyarı yok'}</p>
              </details>
              <button type="button" className="text-button" disabled={busy} onClick={() => onSelectMethod()}>Seçimi kaldır</button>
            </section>}
            <textarea ref={input} aria-label="Sorun" rows={2} value={draft} readOnly={busy || !!pending} required
              onKeyDown={e => {
                if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (!e.repeat && !busy && !pending) e.currentTarget.form?.requestSubmit();
              }}
              onChange={e => setDraft(e.target.value)} placeholder={method ? method.method + ' hakkında sor…' : 'Rapor hakkında bir soru sor…'} />
            <div>
              <small>Shift + Enter ile yeni satır</small>
              {busy && pending
                ? <button className="chat-submit" type="button" aria-label="Durdur" title="Durdur" onClick={() => active.current?.abort()}>
                    <span className="chat-stop" /></button>
                : <button className="chat-submit" aria-label="Gönder" title="Gönder" type="submit"
                    disabled={busy || !draft.trim() || !!pending}><Icon name="send" /></button>}
            </div>
          </div>
        </form>
        {welcome && <div className="chat-starters" role="group" aria-label="Önerilen sorular">
          {suggestions.map(([name, question, icon]) => <button key={name} className="chat-example" type="button"
            title={question} onClick={() => { setDraft(question); input.current?.focus(); }}>
              <Icon name={icon} />{name}
          </button>)}
        </div>}
      </div>
    </div>
  </aside>;
}
