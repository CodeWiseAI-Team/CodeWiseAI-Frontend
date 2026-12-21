import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ask, checkReport, messages, newSession, sessions } from './api/chat';
import type { ChatMessage, ChatSession, Method } from './api/chat';
import type { Entry } from './api/analysis';
import { messageOf, SessionExpired } from './api/team';
import { Icon } from './StudioNav';
import './project-chat.css';

type Props = {
  token: string;
  projectId: string;
  analysis: Entry;
  method?: Method;
  onExpired: (message: string) => void;
  onClose: () => void;
  expanded: boolean;
  onExpand: () => void;
  onClearMethod: () => void;
};

function CodeBlock({ source }: { source: string }) {
  const [copied, setCopied] = useState('');
  const line = source.indexOf('\n');
  const hasLanguage = line >= 0 && /^[a-zA-Z0-9.+#_-]{0,24}$/.test(source.slice(0, line).trim());
  const code = hasLanguage ? source.slice(line + 1) : source;
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied('Kopyalandı');
    } catch {
      setCopied('Kodu seçip kopyala');
    }
  }
  return <div className="chat-code">
    <div><span>{(hasLanguage && source.slice(0, line)) || 'Kod'}</span>
      <button type="button" className="text-button" onClick={copy}>{copied || 'Kopyala'}</button>
    </div>
    <pre><code>{code}</code></pre>
  </div>;
}

function Answer({ text }: { text: string }) {
  // Modelin ürettiği HTML ve kod yalnızca metin olarak gösterilir.
  return <>{text.split(/(\x60{3}[\s\S]*?\x60{3})/g).map((part, i) =>
    i % 2 ? <CodeBlock source={part.slice(3, -3)} key={i} /> : part && <p key={i}>{part}</p>
  )}</>;
}

export default function ProjectChat({ token, projectId, analysis, method, onExpired, onClose,
  expanded, onExpand, onClearMethod }: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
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
    'Kaç satır ve karmaşıklığı kaç? Hangi uyarıyı aldı?',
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
            onClick={() => selectSession(sessionId)}>Yenile</button>
        </div>
        {method && <section className="chat-measure" aria-label="Kayıtlı metot ölçümleri">
          <div><b>Rapor verisi</b>
            <button type="button" className="text-button" disabled={busy} onClick={onClearMethod}>Seçimi kaldır</button>
          </div>
          <p className="chat-target">{method.file} · {method.method} · satır {method.start_line}</p>
          <p>Satırlar {method.start_line}–{method.end_line} · Karmaşıklık {method.cyclomatic_complexity}
            {' · ML '}{method.ml_risk_score == null ? 'puanı yok' : method.ml_risk_score + '/100'}</p>
          <p>{[method.complexity_warning && 'Karmaşık metot', method.long_method_warning && 'Uzun metot']
            .filter(Boolean).join(' · ') || 'Uyarı yok'}</p>
        </section>}
      </header>
      <div ref={transcript} className="chat-transcript" role="log" aria-label="Oturum mesajları">
        {!log.length && !pending && !busy && <div className="chat-welcome">
          <Icon name="sparkle" />
          <h3>{method ? method.method + ' hakkında sor' : 'Raporu birlikte inceleyelim'}</h3>
          <p>Sorular son tamamlanan analizle ilgilidir. Ölçümleri rapordan kontrol edebilirsin.</p>
          {suggestions.map(question => <button key={question} className="chat-example" type="button"
            onClick={() => { setDraft(question); input.current?.focus(); }}>{question}</button>)}
        </div>}
        {log.map((m, i) => <article key={i} data-role={m.role}><b>{m.role}</b>
          {m.role === 'Asistan' ? <Answer text={m.text} /> : <p>{m.text}</p>}
        </article>)}
        {pending && <article data-role="Sen"><b>Sen</b><p>{pending}</p></article>}
        {reply && <article><b>{busy ? 'Asistan' : 'Kayıt doğrulanmadı'}</b><Answer text={reply} /></article>}
      </div>
      <form onSubmit={send}>
        {warning && <p role="alert" className="error">{warning}</p>}
        {busy && <p role="status">{status}</p>}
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
              : <button className="primary" type="submit" disabled={busy || !draft.trim() || !!pending}>Gönder</button>}
          </div>
        </div>
      </form>
    </div>
  </aside>;
}
