import { randomBytes, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const hour = 60 * 60 * 1000;
const maxUpload = 52 * 1024 * 1024;
const guid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
// Yalnızca arayüzün kullandığı proje ve sohbet uçları yönlendirilir.
const allowed = {
  GET: new RegExp('^/(?:projects(?:/' + guid + '/analyses(?:/' + guid + ')?)?|chat/sessions(?:/' + guid + '/messages)?)$', 'i'),
  POST: new RegExp('^/(?:projects(?:/' + guid + '/upload)?|chat(?:/sessions)?)$', 'i'),
};

function reply(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value ?? {}));
}

// JWT'yi doğrulayan taraf .NET API'sidir. exp yalnızca üst süre sınırını kısaltır.
function expiry(token, now) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return 0;
    const { exp } = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return Number.isSafeInteger(exp) ? Math.min(exp * 1000, now + hour) : 0;
  } catch { return 0; }
}

async function readLogin(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) return;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 16384) return;
    chunks.push(chunk);
  }
  try {
    const { email, password } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof email === 'string' && typeof password === 'string') return { email, password };
  } catch { /* Geçersiz gövdeyi API'ye gönderme. */ }
}

async function* limited(req) {
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > maxUpload) throw new Error('upload-limit');
    yield chunk;
  }
}

// Tek web süreci için. Yeniden başlatmada oturumlar düşer, proje verisi API'de kalır.
export function sessionGateway({ upstream, publicOrigin, now = Date.now } = {}) {
  const api = new URL(upstream || 'http://127.0.0.1:8080').origin;
  const site = publicOrigin ? new URL(publicOrigin) : null;
  if (site && site.protocol !== 'https:') throw new Error('CW_PUBLIC_ORIGIN HTTPS olmalı.');
  const sessions = new Map();
  function forget(key) {
    clearTimeout(sessions.get(key)?.timer);
    sessions.delete(key);
  }
  function info(session) {
    return { email: session.email, viewId: session.viewId, remainingMs: session.until - now() };
  }

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const host = req.headers.host || '';
    const local = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host);
    const origin = site?.origin || 'http://' + host;
    // Bu uçlar yalnızca aynı kaynaktaki web istemcisinden çağrılır. CORS açılmaz.
    if ((site ? host !== site.host : !local) ||
        req.headers['x-codewise-web'] !== '1' ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
      return reply(res, 403);
    }

    const path = req.url.slice('/cw-api'.length);
    const name = site ? '__Secure-cw_session' : 'cw_local_' + (new URL(origin).port || '80');
    const key = req.headers.cookie?.split(';').map(p => p.trim())
      .find(p => p.startsWith(name + '='))?.slice(name.length + 1);
    const cookie = (value, seconds) => res.setHeader('Set-Cookie',
      name + '=' + value + '; Path=/cw-api/; HttpOnly; SameSite=Strict; Max-Age=' + seconds + (site ? '; Secure' : ''));
    const controller = new AbortController();
    res.once('close', () => { if (!res.writableEnded) controller.abort(); });
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(150000)]);

    if (path === '/auth/login' && req.method === 'POST') {
      if (Number(req.headers['content-length']) > 16384) return reply(res, 413);
      const data = await readLogin(req);
      if (!data) return reply(res, 400);
      const response = await fetch(api + path, {
        method: 'POST', redirect: 'error', signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return reply(res, response.status);
      }
      const { accessToken, email } = await response.json();
      // Yanlış parolada mevcut API, HTTP 200 ve null accessToken döndürebilir.
      if (typeof accessToken !== 'string' || !accessToken) return reply(res, 401);
      const until = expiry(accessToken, now());
      if (until <= now()) return reply(res, 401);
      if (signal.aborted) return;
      forget(key);
      if (sessions.size >= 1024) return reply(res, 503);
      const next = randomBytes(32).toString('base64url');
      const session = {
        accessToken, email: email || data.email, viewId: randomUUID(), until,
        timer: setTimeout(() => forget(next), until - now()).unref(),
      };
      sessions.set(next, session);
      cookie(next, Math.ceil((until - now()) / 1000));
      return reply(res, 200, info(session));
    }

    let session = sessions.get(key);
    if (session && session.until <= now()) { forget(key); session = undefined; }
    if (path === '/auth/session' && req.method === 'GET') {
      return session ? reply(res, 200, info(session)) : reply(res, 401);
    }
    // Başka sekmede hesap değiştiyse eski sayfadan yeni hesaba işlem yapma.
    if (session && req.headers['x-codewise-view'] !== session.viewId) return reply(res, 401);
    if (path === '/auth/logout' && req.method === 'POST') {
      forget(key);
      cookie('', 0);
      return reply(res, 200);
    }
    if (!session) return reply(res, 401);
    if (!Object.hasOwn(allowed, req.method) || !allowed[req.method].test(path)) return reply(res, 404);
    if (Number(req.headers['content-length']) > maxUpload) return reply(res, 413);
    const headers = new Headers({ Authorization: 'Bearer ' + session.accessToken });
    for (const h of ['accept', 'content-type', 'content-length']) {
      if (req.headers[h]) headers.set(h, req.headers[h]);
    }
    // Multipart yüklemesini ve asistanın SSE yanıtını bellekte biriktirme.
    const response = await fetch(api + path, {
      method: req.method, headers, redirect: 'error', signal,
      ...(req.method === 'POST' ? { body: limited(req), duplex: 'half' } : {}),
    });
    if (response.status === 401) forget(key);
    if (!response.ok) {
      await response.body?.cancel();
      return reply(res, response.status);
    }
    res.writeHead(response.status, { 'Content-Type': response.headers.get('content-type') || 'application/json' });
    if (response.body) await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  }

  return (req, res, next) => {
    if (!req.url.startsWith('/cw-api/')) return next();
    handle(req, res).catch(error => {
      if (res.headersSent || res.destroyed) return res.destroy();
      const status = error?.cause?.message === 'upload-limit' ? 413 : error?.name === 'TimeoutError' ? 504 : 502;
      reply(res, status);
    });
  };
}
