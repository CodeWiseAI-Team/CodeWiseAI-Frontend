import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ask, checkReport, messages, newSession, questionText, sessions } from './api/chat';
import type { ChatMessage, ChatSession, Method } from './api/chat';
import type { Entry } from './api/analysis';
import { messageOf, SessionExpired } from './api/team';
import './project-chat.css';

type Props = {
  token: string;
  projectId: string;
  analysis: Entry;
  method?: Method;
  onExpired: (message: string) => void;
  onClose: () => void;
};

export default function ProjectChat({ token, projectId, analysis, method, onExpired, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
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
    const panel = dialog.current!;
    panel.showModal();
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
      panel.close();
    };
  }, [token, projectId, onExpired]);

  useEffect(() => {
    const box = transcript.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [log, reply, pending]);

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
      setSessionId(next);
      setLog(saved);
      setPending('');
      setReply('');
    });
  }

  function send(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || busy || pending) return;
    const content = questionText(analysis, draft, method);
    void run('Rapor doğrulanıyor…', async signal => {
      await checkReport(token, projectId, analysis.analysisId, signal);
      let target = sessionId;
      if (!target) {
        target = await newSession(token, projectId, signal);
        const session = { sessionId: target, createdAt: new Date().toISOString() };
        setAvailable(list => [session, ...list]);
        setSessionId(target);
      }
      setPending(content);
      setReply('');
      setStatus('Asistan yanıtlıyor…');
      await ask(token, target, content, signal, setReply);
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

  const suggestion = method
    ? 'Bu metodun karmaşıklığı kaç? Test etmem gereken bir durum öner.'
    : 'Son analizde kaç dosya ve kaç metot var? Rapor araçlarını kullan.';
  return <dialog ref={dialog} className="project-chat" aria-labelledby="chat-heading"
    onCancel={e => { e.preventDefault(); onClose(); }}>
    <div className="chat-layout">
      <header>
        <div className="live-between">
          <h2 id="chat-heading">Proje asistanı</h2>
          <button type="button" className="ghost" onClick={onClose}>Kapat</button>
        </div>
        <p className="chat-target">Son rapor · {analysis.originalFileName} · {analysis.analysisId.slice(0, 8)}</p>
        {method && <p className="chat-target">{method.file} · {method.method} · satır {method.start_line}</p>}
        <div className="chat-picker">
          <label>Proje oturumu
            <select disabled={busy} value={sessionId} onChange={e => selectSession(e.target.value)}>
              <option value="">Yeni sohbet</option>
              {available.map(item => <option value={item.sessionId} key={item.sessionId}>
                {new Date(item.createdAt).toLocaleString('tr-TR')} · {item.sessionId.slice(0, 8)}
              </option>)}
            </select>
          </label>
          <button type="button" className="ghost" disabled={busy || !sessionId}
            onClick={() => selectSession(sessionId)}>Yenile</button>
        </div>
      </header>
      <div ref={transcript} className="chat-transcript" role="log" aria-label="Oturum mesajları">
        {!log.length && !pending && !busy &&
          <p>Yeni sorular yukarıdaki raporla ilgilidir. Eski mesajlarda kendi rapor adlarını görebilirsin.</p>}
        {log.map((m, i) => <article key={i} data-role={m.role}><b>{m.role}</b><p>{m.text}</p></article>)}
        {pending && <article data-role="Sen"><b>Sen</b><p>{pending}</p></article>}
        {reply && <article><b>{busy ? 'Asistan' : 'Kayıt doğrulanmadı'}</b><p>{reply}</p></article>}
      </div>
      <form onSubmit={send}>
        {warning && <p role="alert" className="error">{warning}</p>}
        {busy && <p role="status">{status}</p>}
        {pending && !busy && <p>Önce Yenile ile kaydı kontrol et. Soru daha önce kaydedilmiş olabilir.</p>}
        {!draft && !busy && <button className="chat-example" type="button"
          onClick={() => setDraft(suggestion)}>{suggestion}</button>}
        <label>Sorun
          <textarea rows={3} value={draft} disabled={busy} required
            onChange={e => setDraft(e.target.value)} placeholder="Rapora ilişkin bir soru yaz" />
        </label>
        <button className="primary" type="submit" disabled={busy || !draft.trim() || !!pending}>Gönder</button>
      </form>
    </div>
  </dialog>;
}
