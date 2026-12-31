// Günlük kullanım. Kurulum, sürüm güncelleme ve veri silme işlemi yapmaz.
import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const project = 'cw-t17-56';
const model = 'qwen2.5:1.5b';
const services = ['postgres', 'api', 'cw-analiz', 'cw-ollama', 'cw-web'];
const options = ['compose', '-p', project, '--env-file', '../yerel.env',
  '-f', '../api/docker-compose.yml', '-f', './t17/compose.ek.yaml', '-f', './t17/compose.ollama.yaml'];

function docker(...args) {
  const r = spawnSync('docker', args, {
    cwd: web, encoding: 'utf8', timeout: args.includes('exec') ? 10000 : 150000, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (r.error?.code === 'ENOENT') throw new Error('Docker komutu bulunamadı. Docker Desktop kurulumunu kontrol et.');
  if (r.error || r.status !== 0) {
    // Ortam değişkenlerini veya çözülmüş Compose ayarlarını ekrana yazma.
    const op = args[0] === 'compose' ? args[options.length] : args[0];
    const hint = op === 'config' ? 'Klasörleri ve ../yerel.env dosyasını kontrol et.'
      : op === 'start' ? 'Docker Desktop ve Compose sürümünü kontrol et. Durumu görmek için docker ps -a çalıştır.'
      : 'Docker Desktop, Linux konteynerleri ve T17 servislerini kontrol et.';
    throw new Error('Docker (' + op + ') tamamlanamadı. ' + hint);
  }
  return r.stdout.trim();
}

function checkExisting(compose, run, requireRunning) {
  const ids = compose('ps', '--all', '--quiet', ...services).split(/\s+/).filter(Boolean);
  if (!ids.length) throw new Error('T17 konteynerleri bulunamadı. İlk kurulum için t17/ollama.md dosyasına bak.');
  // Çevre değişkenlerini okumadan yalnızca gereken alanları seç.
  const format = '{{.Id}}|{{index .Config.Labels "com.docker.compose.service"}}|{{.State.Running}}|{{.HostConfig.NetworkMode}}|' +
    '{{range .Mounts}}{{.Type}}:{{.Name}}:{{.Destination}} {{end}}';
  const containers = new Map();
  for (const line of run('inspect', '--type', 'container', '--format', format, ...ids).split(/\r?\n/)) {
    const [id, service, running, network, mounts] = line.split('|');
    if (containers.has(service)) throw new Error('Birden fazla konteyner bulundu. Servisi kontrol et (' + service + ').');
    containers.set(service, { id, running, network, mounts });
  }
  const missing = services.filter(s => !containers.has(s));
  if (missing.length) throw new Error('Eksik konteynerler (' + missing.join(', ') + '). Otomatik kurulum yapılmadı.');
  const ai = containers.get('cw-ollama');
  if (ai.network !== 'container:' + containers.get('api').id)
    throw new Error('Ollama mevcut API ağına bağlı görünmüyor. API ve Ollama kimliklerini kontrol et.');
  if (!ai.mounts?.split(/\s+/).includes('volume:' + project + '_cw_model:/root/.ollama'))
    throw new Error('Beklenen model birimi bağlı değil. Modeli yeniden indirmeden önce birimi kontrol et.');
  const stopped = services.filter(s => containers.get(s).running !== 'true');
  if (requireRunning && stopped.length)
    throw new Error('Çalışmayan servisler (' + stopped.join(', ') + '). node t17/yerel.mjs baslat komutunu kullan.');
}

async function ready(label, test, wait, log) {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      if (await test()) {
        log('OK  ' + label);
        return;
      }
    } catch { /* Servis açılırken bağlantı kısa süreliğine reddedilebilir. */ }
    if (attempt < 19) await wait(1500);
  }
  throw new Error('Kontrol başarısız (' + label + '). t17/ollama.md dosyasındaki ilgili adıma bak.');
}

export async function local(action, { run = docker, request = fetch, wait = sleep, log = console.log } = {}) {
  if (!['kontrol', 'baslat', 'durum', 'durdur'].includes(action))
    throw new Error('Kullanım → node t17/yerel.mjs kontrol | baslat | durum | durdur');
  const compose = (...args) => run(...options, ...args);
  const names = compose('config', '--services').split(/\s+/);
  if (names.length !== services.length || services.some(s => !names.includes(s)))
    throw new Error('Beş T17 servisi birlikte bulunamadı. Üç Compose dosyasını kontrol et.');
  log('Yapılandırma tamam. ' + services.join(', '));
  if (action === 'kontrol') return;
  if (action === 'durdur') {
    compose('stop', ...services);
    log('T17 servisleri durduruldu.');
    return;
  }

  checkExisting(compose, run, action === 'durum');
  log('OK  Ollama ağı ve cw-t17-56_cw_model');
  if (action === 'baslat') {
    log('Mevcut konteynerler başlatılıyor…');
    compose('start', '--wait', '--wait-timeout', '120');
  }
  const exec = (service, ...args) => compose('exec', '-T', service, ...args);
  const check = (label, test) => ready(label, test, wait, log);
  const get = url => request(url, { redirect: 'error', signal: AbortSignal.timeout(3000) });
  await check('PostgreSQL / ChatSessions.ProjectId', () =>
    exec('postgres', 'psql', '-X', '-U', 'postgres', '-d', 'coderisk_db', '-Atc',
      "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='ChatSessions' AND column_name='ProjectId')") === 't');
  await check('Analiz /api/health', () => exec('cw-analiz', 'python', '-c',
    "import json,urllib.request; print(json.load(urllib.request.urlopen('http://127.0.0.1:8000/api/health',timeout=3))['status'])") === 'ok');
  await check('API /chat', async () => {
    const doc = await get('http://127.0.0.1:8080/swagger/v1/swagger.json');
    return doc.ok && (await doc.json()).paths?.['/chat']?.post;
  });
  await check('Ollama', () => { exec('cw-ollama', 'ollama', 'list'); return true; });
  try { exec('cw-ollama', 'ollama', 'show', model); }
  catch { throw new Error(model + ' doğrulanamadı. Önce model listesini ve bağlı birimi kontrol et.'); }
  log('OK  ' + model);
  await check('Web / 8098', async () => {
    const page = await get('http://127.0.0.1:8098/');
    return page.ok && (await page.text()).includes('id="root"');
  });
  log('Servis kontrolleri geçti. http://127.0.0.1:8098/ adresinde proje sohbetini dene.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  local(process.argv.length > 3 ? '' : process.argv[2] ?? 'kontrol').catch(error => {
    console.error('DURDU • ' + error.message);
    process.exitCode = 1;
  });
}
