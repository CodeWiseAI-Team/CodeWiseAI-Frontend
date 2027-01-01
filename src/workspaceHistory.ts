import type { Destination } from './StudioNav';

// Yalnız ekranı tanımlayan alanlar. Yetki bilgileri, sohbetler ve taslaklar geçmişe girmez.
export type WorkspacePage = {
  section: Exclude<Destination, 'chat'>;
  source: 'zip' | 'code';
  analysisId: string | null;
  panel: 'off' | 'side' | 'full';
  list: boolean;
};
export const firstPage: WorkspacePage = {
  section: 'zip', source: 'zip', analysisId: null, panel: 'off', list: false,
};
type Visit = { scope: string; projectId: string | null; page: WorkspacePage };
const guid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function currentVisit(): Visit | null {
  const visit = window.history.state?.codewise;
  if (!visit || typeof visit.scope !== 'string' || !visit.scope) return null;
  const { scope, projectId, page } = visit;
  if (projectId === null) return { scope, projectId, page: firstPage };
  if (typeof projectId !== 'string' || !guid.test(projectId) || !page) return null;
  const { section, source, analysisId, panel, list } = page;
  if (!['zip', 'code', 'report', 'history'].includes(section) || !['zip', 'code'].includes(source)
      || !['off', 'side', 'full'].includes(panel) || typeof list !== 'boolean'
      || (list && panel === 'off') || (!analysisId && (section === 'report' || panel !== 'off'))
      || (analysisId !== null && (typeof analysisId !== 'string' || !guid.test(analysisId)))) return null;
  return { scope, projectId, page: { section, source, analysisId, panel, list } };
}

export function samePage(a: WorkspacePage, b: WorkspacePage) {
  return a.section === b.section && a.source === b.source && a.analysisId === b.analysisId &&
    a.panel === b.panel && a.list === b.list;
}

export function saveVisit(visit: Visit | null, replace = false) {
  try {
    if (!visit || replace) window.history.replaceState(visit ? { codewise: visit } : null, '');
    else window.history.pushState({ codewise: visit }, '');
  } catch { /* Geçmişe yazılamadığında uygulama içi gezinme yine çalışır. */ }
}
