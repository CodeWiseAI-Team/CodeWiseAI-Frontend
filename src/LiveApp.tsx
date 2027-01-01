import ThemeSwitch from './ThemeSwitch';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createProject, login, messageOf, projects, SessionExpired } from './api/team';
import ProjectAnalysis from './ProjectAnalysis';
import { useLiveSession } from './useLiveSession';
import { Icon, WorkspaceNav } from './StudioNav';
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
      <p>Oturumun geçerliyken bu sekmeyi yenilediğinde açık projenle devam edebilirsin.</p>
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

function projectTitle(p: Project) {
  return p.projectName.trim() || 'İsimsiz proje';
}

function created(p: Project) {
  return Date.parse(p.createdAt) || 0;
}

// Projenin kısa kimliğini kartlarda ve hızlı erişim menüsünde aynı desenle göster.
function ProjectMark({ id }: { id: string }) {
  const bits = parseInt(id.slice(0, 8), 16);
  return <svg className="project-mark" viewBox="0 0 5 5" aria-hidden="true" fill="currentColor">
    {Array.from({ length: 25 }, (_, i) => {
      const x = i % 5, y = Math.floor(i / 5);
      return (i === 12 || (bits & (1 << (3 * y + Math.min(x, 4 - x)))))
        ? <rect key={i} x={x} y={y} width="1" height="1" /> : null;
    })}
  </svg>;
}

function ProjectList({ email, token, onExpired, onOpen, initial }: Access & {
  email: string; onOpen: (p: Project) => void; initial?: Project[];
}) {
  const [rows, setRows] = useState<Project[] | null>(initial ?? null);
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [order, setOrder] = useState('new');
  const [list, setList] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const finder = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (adding) input.current?.focus();
  }, [adding]);

  useEffect(() => {
    if (initial && revision === 0) return;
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
  }, [token, revision, onExpired, initial]);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (saving || !rows || !name.trim()) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await createProject(token, name);
      setNotice(name.trim() + ' oluşturuldu.');
      setName('');
      setSearch('');
      setOrder('new');
      setAdding(false);
      setRevision(n => n + 1);
    } catch (err) {
      if (err instanceof SessionExpired) onExpired(err.message);
      else setError(messageOf(err) + ' Tekrar oluşturmadan önce listeyi yenile.');
    } finally {
      setSaving(false);
    }
  }

  const recent = [...(rows ?? [])].sort((a, b) => created(b) - created(a));
  const query = search.trim().toLocaleLowerCase('tr-TR');
  const idQuery = query.replace(/^#/, '');
  const shown = recent.filter(p => projectTitle(p).toLocaleLowerCase('tr-TR').includes(query)
    || (idQuery !== '' && p.projectId.includes(idQuery)));
  if (order === 'old') shown.reverse();
  if (order === 'name') shown.sort((a, b) => projectTitle(a).localeCompare(projectTitle(b), 'tr', { numeric: true }));

  function cancel() {
    setAdding(false);
    setName('');
    launcher.current?.focus();
  }

  return <div className="app-shell live studio project-home">
    <WorkspaceNav>
      <nav aria-label="Proje menüsü">
        <span className="studio-kicker">Çalışma alanı</span>
        <button type="button" aria-current="location" title="Tüm projeler"
          onClick={() => { setSearch(''); finder.current?.scrollIntoView?.({ block: 'center' }); }}>
          <Icon name="projects" />Tüm projeler
        </button>
        <button type="button" title="Proje ara" onClick={() => finder.current?.focus()}>
          <Icon name="find" />Proje ara
        </button>
      </nav>
      {recent.length > 1 && <section className="studio-recent home-recent" aria-label="Son eklenen projeler">
        <span className="studio-kicker">Son eklenenler</span>
        {recent.slice(0, 5).map(p => <button type="button" key={p.projectId} onClick={() => onOpen(p)}
          disabled={saving} title={projectTitle(p) + ' · ' + p.projectId.slice(0, 8)}
          aria-label={projectTitle(p) + ' projesini aç ' + p.projectId.slice(0, 8)}>
          <ProjectMark id={p.projectId} /><strong>{projectTitle(p)}</strong>
        </button>)}
      </section>}
    </WorkspaceNav>
    <main className="studio-main">
      <header className="studio-bar home-bar">
        <div><Icon name="projects" />Projeler</div>
        <div className="home-account">
          <span title={email}>{email}</span>
          <button className="ghost" onClick={() => onExpired('')}><Icon name="signout" />Çıkış yap</button>
        </div>
      </header>
      <div className="home-content">
        <header className="home-heading">
          <h1>Projelerim {rows && <span>{rows.length}</span>}</h1>
          <button type="button" className="primary" ref={launcher} disabled={saving || !rows}
            onClick={() => { setAdding(true); input.current?.focus(); }}>
            <Icon name="add" />Yeni proje
          </button>
        </header>
        {(adding || rows?.length === 0) && <form className="panel live-row home-new" onSubmit={create}
          onKeyDown={e => { if (e.key === 'Escape' && !saving && rows?.length) cancel(); }}>
          <label>Yeni proje adı<input value={name} required disabled={saving || !rows} ref={input}
            onChange={e => setName(e.target.value)} placeholder="Örn. Kargo takibi" /></label>
          <button className="primary" disabled={!rows || !name.trim() || saving}>
            {saving ? 'Kaydediliyor…' : 'Proje oluştur'}
          </button>
          {rows && rows.length > 0 && <button type="button" className="ghost" disabled={saving} onClick={cancel}>Vazgeç</button>}
        </form>}
        {notice && <p role="status" className="home-status">{notice}</p>}
        <section aria-label="Hesabımdaki projeler">
          <div className="home-tools">
            <label className="home-search">
              <Icon name="find" />
              <input type="search" ref={finder} aria-label="Proje ara" placeholder="Ad veya kimlikle ara"
                value={search} onChange={e => setSearch(e.target.value)} />
            </label>
            <div className="home-options">
              <select aria-label="Projeleri sırala" value={order} onChange={e => setOrder(e.target.value)}>
                <option value="new">En yeni</option>
                <option value="old">En eski</option>
                <option value="name">Ada göre</option>
              </select>
              <div role="group" aria-label="Proje görünümü">
                <button type="button" aria-label="Kart görünümü" title="Kart görünümü" aria-pressed={!list}
                  onClick={() => setList(false)}><Icon name="grid" /></button>
                <button type="button" aria-label="Liste görünümü" title="Liste görünümü" aria-pressed={list}
                  onClick={() => setList(true)}><Icon name="list" /></button>
              </div>
              <button type="button" aria-label="Listeyi yenile" title="Listeyi yenile" disabled={saving || (!rows && !error)}
                onClick={() => { setNotice(''); setRevision(n => n + 1); }}>
                <Icon name="refresh" /><span>Listeyi yenile</span>
              </button>
            </div>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {!rows && !error && <p role="status" className="home-empty">Projeler yükleniyor…</p>}
          {rows?.length === 0 && <p className="home-empty">Henüz proje yok. Yukarıdan ilk projeni oluşturabilirsin.</p>}
          {rows && rows.length > 0 && shown.length === 0 && <div className="home-empty" role="status">
            <p>Eşleşen proje bulunamadı.</p>
            <button type="button" className="ghost" onClick={() => { setSearch(''); finder.current?.focus(); }}>Aramayı temizle</button>
          </div>}
          <div className={'home-grid' + (list ? ' as-list' : '')}>
            {shown.map(p => <article key={p.projectId} aria-label={projectTitle(p)} className="home-card">
              <ProjectMark id={p.projectId} />
              <code>#{p.projectId.slice(0, 8)}</code>
              <h2>{projectTitle(p)}</h2>
              <time dateTime={p.createdAt}>{created(p)
                ? new Date(p.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })
                : 'Tarih belirtilmemiş'}</time>
              <button type="button" disabled={saving} onClick={() => onOpen(p)}
                aria-label={projectTitle(p) + ' için analizleri aç ' + p.projectId.slice(0, 8)}>
                Analizleri aç<Icon name="arrow" />
              </button>
            </article>)}
          </div>
        </section>
      </div>
    </main>
  </div>;
}

export default function LiveApp() {
  const { state, start, finish, open, navigate, retry, cancel } = useLiveSession();
  if (state.kind === 'out') return <SignIn notice={state.notice} onLogin={start} />;
  if (state.kind !== 'in') return <main className="live-auth">
    <section className="panel live-stack" aria-label="Oturum">
      {state.kind === 'error' ? <>
        <h1>Oturum kontrol edilemedi</h1>
        <p role="alert" className="error">{state.error}</p>
        <button className="primary" onClick={retry}>Yeniden dene</button>
        <button className="ghost" onClick={cancel}>Giriş ekranına dön</button>
      </> : <p role="status">{state.kind === 'closing' ? 'Oturum kapatılıyor…' : 'Oturum kontrol ediliyor…'}</p>}
    </section>
  </main>;
  const { session, selected, initial } = state;
  if (selected) return <ProjectAnalysis key={selected.projectId} projectId={selected.projectId}
    projectName={selected.projectName || 'İsimsiz proje'} token={session.viewId}
    page={state.page} onNavigate={navigate} onExpired={finish} onBack={() => open(null)} />;
  return <ProjectList email={session.email} token={session.viewId} initial={initial} onExpired={finish} onOpen={open} />;
}
