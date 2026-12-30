// @vitest-environment node
import { createServer } from 'node:http';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { sessionGateway } from '../server/session.mjs';

const servers = [];
const email = 'test@example.org';
const start = Date.UTC(2026, 10, 1);
let now, root, apiCalls, signedIn, valid, minutes;

async function serve(handler) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  servers.push(server);
  return 'http://127.0.0.1:' + server.address().port;
}

beforeEach(async () => {
  now = start;
  minutes = 15;
  apiCalls = [];
  signedIn = true;
  valid = true;
  const upstream = await serve(async (req, res) => {
    for await (const _ of req) { /* İstek gövdesini tüket. */ }
    apiCalls.push({ path: req.url, headers: req.headers });
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/auth/login') {
      // Yalnızca taklit API'nin süre verisi.
      const meta = Buffer.from(JSON.stringify({ exp: start / 1000 + minutes * 60 })).toString('base64url');
      const accessToken = signedIn ? 'test.' + meta + '.fixture' : null;
      return res.end(JSON.stringify({ email, accessToken }));
    }
    if (!valid) return res.writeHead(401).end();
    res.end('[]');
  });
  const gateway = sessionGateway({ upstream, now: () => now });
  root = await serve((req, res) => gateway(req, res, () => res.writeHead(404).end()));
});

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  })));
});

function call(path, headers = {}, body) {
  return fetch(root + '/cw-api' + path, {
    method: body ? 'POST' : 'GET', headers: { 'X-CodeWise-Web': '1', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function signIn() {
  const login = await call('/auth/login', { 'Content-Type': 'application/json' }, { email, password: 'ornek' });
  const cookie = login.headers.get('set-cookie');
  const account = await login.json();
  const headers = { cookie: cookie?.split(';')[0], 'X-CodeWise-View': account.viewId };
  return { login, account, cookie, headers };
}

it('JWT sunucuda kalır, proje çağrısı yalnız API için yetkilendirilir', async () => {
  const { login, account, cookie, headers } = await signIn();
  expect(login.status).toBe(200);
  expect(account).toEqual({ email, viewId: expect.any(String), remainingMs: 900000 });
  expect(cookie).toContain('HttpOnly; SameSite=Strict; Max-Age=900');
  expect(cookie).not.toContain('.fixture');
  const list = await call('/projects', headers);
  expect(list.status).toBe(200);
  expect(list.headers.get('cache-control')).toBe('no-store');
  expect(apiCalls[1].path).toBe('/projects');
  expect(apiCalls[1].headers.authorization).toMatch(/^Bearer test\./);
  expect(apiCalls[1].headers.cookie).toBeUndefined();
  expect(apiCalls[1].headers['x-codewise-view']).toBeUndefined();
});

it('API daha uzun süre verse bile 60 dakikayı aşmaz, F5 süreyi uzatmaz', async () => {
  minutes = 180;
  const { account, headers } = await signIn();
  expect(account.remainingMs).toBe(3600000);
  now += 3500000;
  const info = await call('/auth/session', headers);
  expect(await info.json()).toEqual({ ...account, remainingMs: 100000 });
  expect(info.headers.has('set-cookie')).toBe(false);
  now += 100000;
  expect((await call('/projects', headers)).status).toBe(401);
  expect(apiCalls.length).toBe(1);
});

it('geçersiz ya da süresi dolmuş girişe çerez vermez', async () => {
  signedIn = false;
  const denied = await signIn();
  expect(denied.login.status).toBe(401);
  expect(denied.cookie).toBeNull();
  signedIn = true;
  minutes = 0;
  expect((await signIn()).cookie).toBeNull();
});

it('çıkıştan sonra aynı oturum geri getirilemez', async () => {
  const { headers } = await signIn();
  const out = await call('/auth/logout', headers, {});
  expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
  expect((await call('/auth/session', headers)).status).toBe(401);
  expect((await call('/projects', headers)).status).toBe(401);
});

it('korumalı bir çağrıda API 401 verirse sunucudaki oturumu siler', async () => {
  const { headers } = await signIn();
  valid = false;
  expect((await call('/projects', headers)).status).toBe(401);
  expect((await call('/auth/session', headers)).status).toBe(401);
});

it('başka bir kaynaktan veya eski sekmeden gelen işlemi API’ye iletmez', async () => {
  const { headers } = await signIn();
  expect((await call('/projects', { ...headers, origin: 'https://example.org' })).status).toBe(403);
  expect((await call('/projects', { ...headers, 'X-CodeWise-Web': '' })).status).toBe(403);
  expect((await call('/projects', { ...headers, 'X-CodeWise-View': 'eski' })).status).toBe(401);
  expect((await call('/auth/other', headers)).status).toBe(404);
  expect(apiCalls.length).toBe(1);
});
