// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { local } from '../t17/yerel.mjs';

// CI sırasında Docker, model ve gerçek ortam dosyası gerekmez.
function fixture(options = {}) {
  const names = ['api', 'cw-web', 'cw-analiz', 'postgres', 'cw-ollama'];
  const log = vi.fn();
  const wait = vi.fn();
  const request = vi.fn(async url => url.endsWith('/swagger.json')
    ? Response.json({ paths: { '/chat': { post: {} } } }) : new Response('<div id="root"></div>'));
  const calls = [];
  const run = vi.fn((...args) => {
    const index = args.indexOf('./t17/compose.ollama.yaml');
    const command = index >= 0 ? args.slice(index + 1) : args;
    calls.push(command);
    switch (command[0]) {
      case 'config': return (options.noOverlay ? names.slice(0, -1) : names).join('\r\n');
      case 'ps': return names.map(s => 'id-' + s).join('\r\n');
      case 'inspect': return names.filter(s => s !== options.missing).map(s => {
        const network = s === 'cw-ollama' ? 'container:' + (options.api ?? 'id-api') : 'bridge';
        const mounts = s === 'cw-ollama' ? 'volume:' + (options.volume ?? 'cw-t17-56_cw_model') + ':/root/.ollama' : '';
        return ['id-' + s, s, !options.stopped, network, mounts].join('|');
      }).join('\r\n');
      case 'start': case 'stop': return '';
      case 'exec':
        if (command[2] === 'postgres') return 't';
        if (command[2] === 'cw-analiz') return 'ok';
        if (command.includes('show') && options.noModel) throw new Error('özel hata içeriği');
        return '';
      default: throw new Error('Beklenmeyen Docker komutu');
    }
  });
  return { calls, run, log, wait, request };
}

it('kontrol yalnızca depodaki üç Compose yolunu ve servis listesini kullanır', async () => {
  const f = fixture();
  await local('kontrol', f);
  expect(f.run.mock.calls).toEqual([['compose', '-p', 'cw-t17-56', '--env-file', '../yerel.env',
    '-f', '../api/docker-compose.yml', '-f', './t17/compose.ek.yaml', '-f', './t17/compose.ollama.yaml',
    'config', '--services']]);
  expect(f.request).not.toHaveBeenCalled();
});

it('mevcut konteynerleri başlatır, geç açılan API’yi tekrar dener ve modeli kontrol eder', async () => {
  const f = fixture({ stopped: true });
  f.request.mockRejectedValueOnce(new Error('bekleniyor'));
  await local('baslat', f);
  expect(f.wait).toHaveBeenCalledTimes(1);
  expect(f.calls.map(a => a[0])).toEqual(['config', 'ps', 'inspect', 'start', 'exec', 'exec', 'exec', 'exec']);
  expect(f.calls).toContainEqual(['exec', '-T', 'cw-ollama', 'ollama', 'show', 'qwen2.5:1.5b']);
  expect(f.request.mock.calls.at(-1)[0]).toBe('http://127.0.0.1:8098/');
});

it.each([
  [{ noOverlay: true }, /Beş T17/],
  [{ missing: 'cw-web' }, /Eksik konteynerler/],
  [{ api: 'onceki-api' }, /API ağına/],
  [{ volume: 'farkli_cw_model' }, /model birimi/],
])('uyumsuz kurulumda başlatmayı engeller %j', async (options, message) => {
  const f = fixture(options);
  await expect(local('baslat', f)).rejects.toThrow(message);
  expect(f.calls.every(([op]) => ['config', 'ps', 'inspect'].includes(op))).toBe(true);
});

it('eksik modeli kendiliğinden indirmez, özel hata metnini yazmaz', async () => {
  const f = fixture({ noModel: true });
  await expect(local('durum', f)).rejects.toThrow(/^qwen2\.5:1\.5b doğrulanamadı/);
  expect(f.calls.flat()).not.toContain('pull');
  expect(JSON.stringify(f.log.mock.calls)).not.toContain('özel hata içeriği');
});

it('durum, durmuş servisleri başlatmaz', async () => {
  const f = fixture({ stopped: true });
  await expect(local('durum', f)).rejects.toThrow(/Çalışmayan servisler/);
  expect(f.calls.map(a => a[0])).toEqual(['config', 'ps', 'inspect']);
});

it('durdur yalnızca stop kullanır ve desteklenmeyen seçenekleri çalıştırmaz', async () => {
  const f = fixture();
  await local('durdur', f);
  await expect(local('down', f)).rejects.toThrow(/Kullanım/);
  expect(f.calls.map(a => a[0])).toEqual(['config', 'stop']);
});
