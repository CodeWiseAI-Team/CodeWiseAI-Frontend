import { useCallback, useEffect, useState } from 'react';
import { logout, messageOf, projects, resume, SessionExpired } from './api/team';
import type { login, Project } from './api/team';

type Session = Awaited<ReturnType<typeof login>>;
type State =
  | { kind: 'out'; notice: string }
  | { kind: 'checking'; target: string }
  | { kind: 'error'; target: string; error: string }
  | { kind: 'closing' }
  | { kind: 'in'; session: Session; selected: Project | null; initial?: Project[] };

// Yalnızca ekranı hatırla. Hesabı ve projeye erişimi sunucu yeniden doğrular.
const screenKey = 'codewise.screen';
const expired = 'Oturum süren doldu. Yeniden giriş yap.';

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

  const leave = useCallback((notice: string) => {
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
        remember(selected?.projectId ?? 'home');
        setState({ kind: 'in', session: account, selected, initial: selected ? undefined : rows });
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
    remember('home');
    setState({ kind: 'in', session: account, selected: null });
  }
  function open(selected: Project | null) {
    if (!session) return;
    remember(selected?.projectId ?? 'home');
    setState({ kind: 'in', session, selected });
  }
  function retry() {
    if (state.kind === 'error') setState({ kind: 'checking', target: state.target });
  }
  return { state, start, finish, open, retry, cancel: () => leave('') };
}
