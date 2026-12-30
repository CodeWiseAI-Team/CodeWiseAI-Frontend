import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { extname } from 'node:path';
import { sessionGateway } from './session.mjs';

const gateway = sessionGateway({
  upstream: process.env.CW_API_ORIGIN,
  publicOrigin: process.env.CW_PUBLIC_ORIGIN,
});

// Yalnızca Vite derleme çıktısını sun. Kullanıcı girdisinden dosya yolu oluşturma.
const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const dist = new URL('../dist/', import.meta.url);
const index = { type: 'text/html; charset=utf-8', data: readFileSync(new URL('index.html', dist)) };
const files = new Map([['/', index], ['/index.html', index]]);
for (const name of readdirSync(new URL('assets/', dist))) {
  const type = types[extname(name)];
  if (type) files.set('/assets/' + name, { type, data: readFileSync(new URL('assets/' + name, dist)) });
}

createServer((req, res) => gateway(req, res, () => {
  const file = files.get(req.url.split('?')[0]);
  if (!file || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    'Content-Type': file.type, 'X-Content-Type-Options': 'nosniff',
    'Cache-Control': file === index ? 'no-cache' : 'public, max-age=31536000, immutable',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  });
  res.end(file.data);
})).listen(Number(process.env.PORT || 8098), process.env.CW_HOST || '127.0.0.1');
