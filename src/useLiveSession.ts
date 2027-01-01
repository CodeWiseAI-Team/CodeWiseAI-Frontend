import { useCallback, useEffect, useRef, useState } from 'react';
import { logout, messageOf, projects, resume, SessionExpired } from './api/team';
import type { login, Project } from './api/team';
import { currentVisit, firstPage, samePage, saveVisit, type WorkspacePage } from './workspaceHistory';

type Session = Awaited<ReturnType<typeof login>>;
type State =
  | { kind: 'out'; notice: string }
  | { kind: 'checking'; target: string }
  | { kind: 'error'; target: string; error: string }
  | { kind: 'closing' }
  | { kind: 'in'; session: Session; selected: Project | null; initial?: Project[]; page: WorkspacePage };

// Yalnızca ekranı hatırla. Hesabı ve projeye erişimi sunucu yeniden doğrular.
const screenKey = 'codewise.screen';
const expired = 'Oturum süren doldu. Yeniden giriş yap.';

// Her giriş için ayrı gezinme zinciri. Bu değer API'ye gönderilmez.
function newScope() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-');
}

function remember(target: string | null) {
  try {
    if (target) window.sessionStorage.setItem(screenKey, target);
    else window.sessionStorage.removeItem(screenKey);
  } catch { /* Depolama kapalıyken sekme açık kaldığı sürece çalışır. */ }
}

function initialState(): State {
  try {
    const target = window.sessionStorage.getItem(screenKey);
    if (target) return { kind: 'checking', target };
  } catch { /* Depolama kapalı. */ }
  return { kind: 'out', notice: '' };
}

export function useLiveSession() {
  const [state, setState] = useState<State>(initialState);
  const session = state.kind === 'in' ? state.session : null;
  const scope = useRef('');

  const leave = useCallback((notice: string) => {
    scope.current = '';
    saveVisit(null);
    remember(null);
    setState({ kind: 'out', notice });
  }, []);

  useEffect(() => {
    if (state.kind !== 'checking') return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 20000);
    let active = true;
    async function restore(target: string) {
      try {
        const account = await resume(signal);
        const rows = await projects(account.viewId, signal);
        if (!active) return;
        if (account.expiresAt <= Date.now()) return leave(expired);
        const selected = rows.find(row => row.projectId === target) ?? null;
        const visit = currentVisit();
        scope.current ||= visit?.scope ?? newScope();
        const projectId = selected?.projectId ?? null;
        const page = visit?.scope === scope.current && visit.projectId === projectId ? visit.page : firstPage;
        saveVisit({ scope: scope.current, projectId, page }, true);
        remember(selected?.projectId ?? 'home');
        setState({ kind: 'in', session: account, selected, page, initial: selected ? undefined : rows });
      } catch (err) {
        if (!active) return;
        if (err instanceof SessionExpired) return leave(err.message);
        setState({ kind: 'error', target, error: signal.aborted ? 'Sunucu zamanında yanıt vermedi.' : messageOf(err) });
      } finally {
        clearTimeout(timer);
      }
    }
    void restore(state.target);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [state, leave]);

  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useEffect(() => {
    if (state.kind === 'out' || state.kind === 'closing') return;
    function traverse() {
      if (session && Date.now() >= session.expiresAt) return leave(expired);
      const visit = currentVisit();
      const match = visit && (!scope.current || visit.scope === scope.current);
      const projectId = match ? visit.projectId : null;
      const page = match ? visit.page : firstPage;
      if (state.kind !== 'in' || (projectId && projectId !== state.selected?.projectId)) {
        // Diğer projeye geçişte, F5'te olduğu gibi erişimi güncel listeden doğrula.
        setState({ kind: 'checking', target: projectId ?? 'home' });
        return;
      }
      remember(projectId ?? 'home');
      if (!projectId) {
        if (!match) saveVisit({ scope: scope.current, projectId: null, page: firstPage }, true);
        setState({ kind: 'in', session: state.session, selected: null, page: firstPage });
        document.documentElement.scrollTop = 0;
        return;
      }
      // Aynı proje içinde bileşeni sökmeden gez. Taslaklar bellekte kalır.
      setState({ ...state, page });
    }
    window.addEventListener('popstate', traverse);
    return () => window.removeEventListener('popstate', traverse);
  }, [state, session, leave]);

  useEffect(() => {
    if (!session) return;
    const check = () => { if (Date.now() >= session.expiresAt) leave(expired); };
    const timer = setTimeout(() => leave(expired), Math.max(0, session.expiresAt - Date.now()));
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) setState(initialState());
      else check();
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', show);
    window.addEventListener('focus', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', show);
      window.removeEventListener('focus', check);
    };
  }, [session, leave]);

  const finish = useCallback((reason: string) => {
    if (!session) return;
    if (reason) return leave(reason);
    remember(null);
    setState({ kind: 'closing' });
    void logout(session.viewId).then(() => leave(''), err => {
      leave(err instanceof SessionExpired ? '' :
        'Sunucudan çıkış onayı alınamadı. Bu sekmeyi kapat ve bağlantını kontrol et.');
    });
  }, [session, leave]);

  function start(account: Session) {
    scope.current = newScope();
    saveVisit({ scope: scope.current, projectId: null, page: firstPage }, true);
    remember('home');
    setState({ kind: 'in', session: account, selected: null, page: firstPage });
  }
  function open(selected: Project | null) {
    if (!session) return;
    saveVisit({ scope: scope.current, projectId: selected?.projectId ?? null, page: firstPage });
    remember(selected?.projectId ?? 'home');
    document.documentElement.scrollTop = 0;
    setState({ kind: 'in', session, selected, page: firstPage });
  }
  function navigate(page: WorkspacePage, replace = false) {
    if (state.kind !== 'in' || !state.selected) return;
    if (!samePage(state.page, page)) {
      saveVisit({ scope: scope.current, projectId: state.selected.projectId, page }, replace);
    }
    setState({ ...state, page });
  }
  function retry() {
    if (state.kind === 'error') setState({ kind: 'checking', target: state.target });
  }
  return { state, start, finish, open, navigate, retry, cancel: () => leave('') };
}
