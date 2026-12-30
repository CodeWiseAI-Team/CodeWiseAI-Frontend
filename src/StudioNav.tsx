import { useState, type ReactNode } from 'react';
import ThemeSwitch from './ThemeSwitch';
import type { Entry } from './api/analysis';

const paths = {
  sidebar: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M9 4v16',
  add: 'M5 12h14m-7-7v14',
  find: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M8 5h13M3 5h.5M8 12h13M3 12h.5M8 19h13M3 19h.5',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  signout: 'M9 4H4v16h5m5-13 5 5-5 5m5-5H8',
  projects: 'M3 6h7l2 2h9v12H3zM3 6V4h6l2 2',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18',
  zip: 'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
  history: 'M4 10a8 8 0 1 1 1 7M4 5v5h5m3-2v5l3 2',
  report: 'M4 3v18h16M9 16v-5m5 5V5m5 11V9',
  chat: 'M4 3h16v14H9l-5 4V3zm4 5h8m-8 4h5',
  file: 'M6 3h8l4 4v14H6zm7 0v5h5M9 12h6m-6 4h4',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  shrink: 'M10 4v6H4m10-6v6h6m-6 10v-6h6M4 14h6v6',
  close: 'M6 6l12 12M6 18 18 6',
  copy: 'M9 9h11v12H9zM5 15H3V3h11v2',
  send: 'M12 19V5m-6 6 6-6 6 6',
  refresh: 'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
  sparkle: 'm10 4 2.4 6.6L19 13l-6.6 2.4L10 22l-2.4-6.6L1 13l6.6-2.4L10 4zm9-2v6m-3-3h6',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

// Daraltma yalnız yerleşimi değiştirir. Çalışma alanı ve taslaklar açık kalır.
export function WorkspaceNav({ children }: { children: ReactNode }) {
  const [compact, setCompact] = useState(false);
  const label = compact ? 'Menüyü genişlet' : 'Menüyü daralt';
  return <aside className={'studio-nav' + (compact ? ' compact' : '')}>
    <div className="nav-head">
      <div className="brand"><div className="brand-icon"><Icon name="code" /></div><strong>CodeWise <em>AI</em></strong></div>
      <button type="button" className="nav-fold" aria-label={label} title={label}
        aria-expanded={!compact} onClick={() => setCompact(!compact)}><Icon name="sidebar" /></button>
    </div>
    {children}
    <div className="sidebar-theme"><ThemeSwitch /></div>
  </aside>;
}

const menu = { zip: 'Proje analizi', code: 'Kod analizi', report: 'Risk raporu', history: 'Geçmiş', chat: 'Asistan' };
export type Destination = keyof typeof menu;

type Props = {
  onBack?: () => void;
  onChoose: (dest: Destination) => void;
  selected: Destination;
  rows: Entry[] | null;
  currentId?: string;
  onRead: (entry: Entry) => void;
  busy: boolean;
  canChat: boolean;
  conversationRef?: (host: HTMLDivElement | null) => void;
};

export default function StudioNav({ onBack, onChoose, selected, rows, currentId, onRead, busy, canChat, conversationRef }: Props) {
  return <WorkspaceNav>
    <nav aria-label="Proje menüsü">
      {onBack && <button title="Tüm projeler" onClick={onBack}><Icon name="projects" />Tüm projeler</button>}
      <span className="studio-kicker">Çalışma alanı</span>
      {(Object.keys(menu) as Destination[]).map(dest =>
        <button key={dest} title={menu[dest]} aria-current={dest === selected ? 'location' : undefined}
          aria-label={dest === 'history' && rows ? `${menu[dest]} ${rows.length}` : undefined}
          disabled={busy || (dest === 'chat' && !canChat)}
          onClick={() => onChoose(dest)}>
          <Icon name={dest} />{menu[dest]}
          {dest === 'history' && rows && <span className="studio-count">{rows.length}</span>}
        </button>)}
    </nav>
    {conversationRef ? <div className="conversation-slot" ref={conversationRef} />
      : rows && rows.length > 0 && <div className="studio-recent">
      <span className="studio-kicker">Son analizler</span>
      {rows.slice(0, 5).map(row => <button key={row.analysisId}
        aria-label={row.originalFileName + ' analizini göster ' + row.analysisId.slice(0, 8)}
        disabled={busy} aria-current={currentId === row.analysisId ? 'true' : undefined}
        onClick={() => onRead(row)} title={row.originalFileName}>
        <Icon name="file" />
        <span><strong>{row.originalFileName}</strong>
          <small>{new Date(row.createdAt).toLocaleString('tr-TR', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' })}
            {' · '}{row.analysisId.slice(0, 8)}</small>
        </span>
      </button>)}
    </div>}
  </WorkspaceNav>;
}
