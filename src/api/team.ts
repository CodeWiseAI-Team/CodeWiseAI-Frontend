// React -> aynı adresteki /cw-api -> Zehra'nın .NET API'si.
// Web sunucusu JWT'yi .NET isteğine ekler. Bileşenlerin token parametresi
// yalnızca açık ekranın hangi oturuma ait olduğunu gösteren viewId değeridir.
export class SessionExpired extends Error {}

export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'İşlem tamamlanamadı. Yeniden dene.';
}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Sunucunun gönderdiği kayıt okunamadı.');
  return value as Record<string, unknown>;
}

export function id(value: unknown) {
  if (typeof value !== 'string' ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))
    throw new Error('Beklenen kayıt kimliği bulunamadı.');
  return value.toLowerCase();
}

export function field(value: unknown) {
  if (typeof value !== 'string') throw new Error('Kayıtta beklenen bir metin alanı eksik.');
  return value;
}

export function json(data: object): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
}

export async function teamResponse(path: string, token?: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  headers.set('X-CodeWise-Web', '1');
  if (token) headers.set('X-CodeWise-View', token);

  let response: Response;
  try {
    response = await fetch('/cw-api' + path, {
      ...options, headers, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    });
  } catch (err) {
    if (options.signal?.aborted) throw err;
    throw new Error('Bağlantı kurulamadı. Docker ve .NET servisini kontrol et.');
  }

  if (response.status === 401 && (token || path === '/auth/session'))
    throw new SessionExpired('Oturum geçersiz veya süresi doldu. Yeniden giriş yap.');
  if (!response.ok) {
    const hints: Record<number, string> = {
      400: path.endsWith('/upload')
        ? 'Sunucu yüklemeyi kabul etmedi. ZIP içinde desteklenen kaynak dosyaları olduğundan emin ol.'
        : 'İstek tamamlanamadı. Girdiyi kontrol et.',
      401: 'E-posta veya şifre hatalı.',
      403: 'Bu işlem için yetkin yok.',
      404: 'Kayıt veya servis yolu bulunamadı. Listeyi yenile.',
      413: 'Dosya boyutu izin verilen sınırı aşıyor.',
      415: 'Dosya biçimi desteklenmiyor. ZIP arşivini kontrol et.',
      422: 'Gönderilen içerik işlenemedi. Seçtiğin dosyaları kontrol et.',
      500: 'Sunucuda bir hata oluştu. Biraz sonra tekrar dene.',
      502: 'Arayüz API’ye ulaşamadı. Servislerin durumunu kontrol et.',
      503: 'Servis şu anda kullanılamıyor. Biraz sonra tekrar dene.',
      504: 'Sunucudan zamanında yanıt alınamadı.',
    };
    throw new Error((hints[response.status] || 'Servis isteği tamamlayamadı.') + ' (HTTP ' + response.status + ')');
  }
  return response;
}

export async function request(path: string, token?: string, options: RequestInit = {}): Promise<unknown> {
  const response = await teamResponse(path, token, options);
  try {
    return await response.json();
  } catch {
    throw new Error('API geçerli JSON döndürmedi. Arayüzün .NET yönlendirmesini kontrol et.');
  }
}

function webSession(value: unknown) {
  const result = record(value);
  const remaining = result.remainingMs;
  if (typeof result.viewId !== 'string' || !result.viewId || typeof result.email !== 'string' ||
      !Number.isFinite(remaining) || typeof remaining !== 'number' || remaining <= 0 || remaining > 3600000)
    throw new Error('Oturum açılamadı. E-posta ve şifreni kontrol et.');
  return { viewId: result.viewId, email: result.email, expiresAt: Date.now() + remaining };
}

export async function login(email: string, password: string) {
  return webSession(await request('/auth/login', undefined, json({ email: email.trim(), password })));
}

export async function resume(signal: AbortSignal) {
  return webSession(await request('/auth/session', undefined, { signal }));
}

export async function logout(viewId: string) {
  await teamResponse('/auth/logout', viewId, { method: 'POST', signal: AbortSignal.timeout(5000) });
}

export type Project = { projectId: string; projectName: string; createdAt: string };

export async function projects(token: string, signal?: AbortSignal): Promise<Project[]> {
  const rows = await request('/projects', token, { signal });
  if (!Array.isArray(rows)) throw new Error('Proje listesi okunamadı.');
  return rows.map(item => {
    const row = record(item);
    return { projectId: id(row.projectId), projectName: field(row.projectName), createdAt: field(row.createdAt) };
  });
}

export async function createProject(token: string, name: string) {
  const projectName = name.trim();
  if (!projectName) throw new Error('Proje adını yaz.');
  // POST /projects doğrudan yeni projenin GUID değerini döndürüyor.
  return id(await request('/projects', token, json({ projectName })));
}
