import ThemeSwitch from './ThemeSwitch';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { createProject, login, messageOf, projects, SessionExpired } from './api/team';
import ProjectAnalysis from './ProjectAnalysis';
import type { Project } from './api/team';

type Session = Awaited<ReturnType<typeof login>>;

function SignIn({ notice, onLogin }: { notice: string; onLogin: (s: Session) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      onLogin(await login(String(data.get('email')), String(data.get('password'))));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }
  return <main className="live-auth">
    <section className="panel">
      <div className="theme-heading">
        <span className="live-tag">CODEWISE AI</span>
        <ThemeSwitch />
      </div>
      <h1>Proje hesabıyla giriş</h1>
      <p>Yerel .NET servisindeki test hesabını kullan. Sayfayı yenilediğinde tekrar giriş yapman gerekir.</p>
      <form className="live-stack" onSubmit={submit}>
        <label>E-posta<input type="email" name="email" required autoComplete="username" /></label>
        <label>Şifre<input type="password" name="password" required autoComplete="current-password" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Giriş denetleniyor…' : 'Giriş yap'}</button>
      </form>
      <a className="live-link" href="?demo=1">Örnek verilerle demoyu aç</a>
    </section>
  </main>;
}

type Access = { token: string; onExpired: (reason: string) => void };

function ProjectList({ token, onExpired, onOpen }: Access & { onOpen: (p: Project) => void }) {
  const [rows, setRows] = useState<Project[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setRows(null);
    setError('');
    projects(token, signal).then(items => {
      if (!signal.aborted) setRows(items);
    }).catch(err => {
      if (signal.aborted) return;
      if (err instanceof SessionExpired) onExpired(err.message);
      else setError(messageOf(err));
    });
    return () => controller.abort();
  }, [token, revision, onExpired]);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await createProject(token, name);
      setNotice(name.trim() + ' oluşturuldu.');
      setName('');
      setRevision(n => n + 1);
    } catch (err) {
      if (err instanceof SessionExpired) onExpired(err.message);
      else setError(messageOf(err) + ' Tekrar oluşturmadan önce listeyi yenile.');
    } finally {
      setSaving(false);
    }
  }

  return <div className="live-stack">
    <form className="panel live-row" onSubmit={create}>
      <label>Yeni proje adı<input id="new-project" value={name} required disabled={saving || !rows}
        onChange={e => setName(e.target.value)} placeholder="Örn. Kargo denemesi" /></label>
      <button className="primary" disabled={!rows || !name.trim() || saving}>{saving ? 'Kaydediliyor…' : 'Proje oluştur'}</button>
    </form>
    {notice && <p role="status">{notice}</p>}
    <section className="proje-bolumu" aria-label="Hesabımdaki projeler">
      <div className="live-between"><h2>Proje listesi</h2>
        <button className="ghost" disabled={saving || (!rows && !error)} onClick={() => {
          setNotice(''); setRevision(n => n + 1);
        }}>Listeyi yenile</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!rows && !error && <p role="status">Projeler yükleniyor…</p>}
      {rows?.length === 0 && <p>Henüz proje yok. Yukarıdan ilk projeni oluşturabilirsin.</p>}
      <div className="projects-grid">
        {rows?.map(p => <article className="project-card" key={p.projectId}>
          <h3>{p.projectName || 'İsimsiz proje'}</h3>
          <p>{new Date(p.createdAt).toLocaleString('tr-TR')} · {p.projectId.slice(0, 8)}</p>
          <button className="primary" disabled={saving} onClick={() => onOpen(p)}>Analizleri aç</button>
        </article>)}
      </div>
    </section>
  </div>;
}

export default function LiveApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState('');
  const [selected, select] = useState<Project | null>(null);
  const expire = useCallback((reason: string) => {
    select(null);
    setSession(null);
    setNotice(reason);
  }, []);
  if (!session) return <SignIn notice={notice} onLogin={s => { setNotice(''); setSession(s); }} />;
  if (selected) return <ProjectAnalysis key={selected.projectId} projectId={selected.projectId}
    projectName={selected.projectName || 'İsimsiz proje'} token={session.token}
    onExpired={expire} onBack={() => select(null)} />;
  return <div className="app-shell live">
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon">&lt;/&gt;</div><strong>CodeWise <em>AI</em></strong></div>
      <span className="sidebar-caption">ÇALIŞMA ALANI</span>
      <nav aria-label="Proje menüsü">
        <span className="nav-link active">Projeler</span>
        <button className="nav-link" onClick={() => document.getElementById('new-project')?.focus()}>+ Yeni proje</button>
      </nav>
      <div className="sidebar-theme"><ThemeSwitch /></div>
    </aside>
    <main className="content">
      <header className="topbar">
        <h1>Projeler</h1>
        <div className="baslik-islemleri"><span className="top-status">.NET · {session.email}</span>
          <button className="ghost" onClick={() => expire('')}>Çıkış yap</button>
        </div>
      </header>
      <div className="page-body">
        <ProjectList token={session.token} onExpired={expire} onOpen={select} />
      </div>
    </main>
  </div>;
}
