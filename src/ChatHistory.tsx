import { useState } from 'react';
import { Icon } from './StudioNav';
import type { ChatSession } from './api/chat';

type Props = {
  sessions: ChatSession[];
  titles: ReadonlyMap<string, string>;
  current: string;
  busy: boolean;
  failed: boolean;
  onChoose: (id: string) => void;
  onRefresh: () => void;
  onReturn?: () => void;
};

function when(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tarih yok';
  return date.toLocaleString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit' });
}

export default function ChatHistory({ sessions, titles, current, busy, failed, onChoose, onRefresh, onReturn }: Props) {
  const [filter, setFilter] = useState('');
  const query = filter.trim().toLocaleLowerCase('tr-TR');
  const items = sessions.map(({ sessionId, createdAt }) => ({
    id: sessionId, title: titles.get(sessionId) || 'Sohbet ' + sessionId.slice(0, 8), date: when(createdAt),
  })).filter(row => [row.title, row.id, row.date].join(' ').toLocaleLowerCase('tr-TR').includes(query));

  return <section className="conversation-list" aria-label="Proje sohbetleri"
    onKeyDown={event => { if (event.key === 'Escape' && onReturn) onReturn(); }}>
    <div className="conversation-heading">
      <h3>Sohbetler</h3>
      <button type="button" className="chat-icon" onClick={onRefresh} disabled={busy}
        title="Sohbet listesini yenile" aria-label="Sohbet listesini yenile"><Icon name="refresh" /></button>
      {onReturn && <button className="chat-icon" type="button" onClick={onReturn}
        title="Sohbete dön" aria-label="Sohbete dön"><Icon name="close" /></button>}
    </div>
    <button className="conversation-new" type="button" disabled={busy} onClick={() => onChoose('')}>
      <Icon name="add" /> Yeni sohbet
    </button>
    <label className="conversation-filter">
      <Icon name="find" /><input type="search" placeholder="Sohbetlerde ara" aria-label="Sohbetlerde ara"
        title="Görünen başlıkta, tarihte veya sohbet kimliğinde ara" autoFocus={!!onReturn} value={filter} onChange={event => setFilter(event.target.value)} />
    </label>
    <div className="conversation-rows">
      {failed && <p role="alert">Liste alınamadı. Yenilemeyi dene.</p>}
      {!items.length && !failed && <p>{sessions.length ? 'Eşleşen sohbet yok.' :
        busy ? 'Sohbetler yükleniyor…' : 'İlk sorunu gönderdiğinde sohbetin burada görünecek.'}</p>}
      {items.map(row => <button key={row.id} type="button" title={row.title} disabled={busy}
        aria-current={row.id === current ? 'true' : undefined} onClick={() => onChoose(row.id)}>
        <Icon name="chat" />
        <span><strong>{row.title}</strong><small>{row.date}{titles.has(row.id) && ' · ' + row.id.slice(0, 5)}</small></span>
      </button>)}
    </div>
  </section>;
}
