# CodeWise AI için yerel Docker kurulumu

Bu kılavuz Windows PowerShell ve Docker Desktop'ın Linux konteynerleri içindir. `web`, `api` ve `analiz` aynı klasörün altında durur. Ortam dosyası üst klasördeki `yerel.env` dosyasıdır. Parolaları, erişim anahtarlarını, tam Compose çıktısını ve kullanıcı ZIP'lerini paylaşma.

## Mevcut kurulum

Docker Desktop açıldıktan sonra `web` klasöründe Node.js 24 ile çalıştır.

| Komut | Ne yapar? |
| --- | --- |
| `node t17/yerel.mjs kontrol` | Üç Compose dosyasını birlikte okur ve beş servis adını doğrular. Servisleri başlatmaz. |
| `node t17/yerel.mjs baslat` | Mevcut konteynerleri, API ağını ve model birimini kontrol eder. Servisleri başlatır ve erişimi sınar. |
| `node t17/yerel.mjs durum` | Çalışan servisleri aynı kontrollerden geçirir. |
| `node t17/yerel.mjs durdur` | Beş servisi durdurur. Konteynerleri ve birimleri korur. |

Günlük açılış için `baslat` yeterlidir. Ardından [uygulamayı aç](http://127.0.0.1:8098/). Web süreci durduğunda bellekteki oturumlar sona erer. Tekrar giriş yapman normaldir. [Arayüz ve oturum testlerini](arayuz.md) inceleyebilirsin.

### Önceki kurulumdan geçiş

`t17/compose.ollama.yaml` dosyası artık depoda. Eski `../gun1420/ollama-yerel.yaml` dosyasını komutlara ekleme. Mevcut dosyanı olduğu gibi bırakabilirsin. Eski konteynerlerin kurulum etiketlerinde oluşturuldukları günün dosya yolu kalabilir.

- Proje adı `cw-t17-56` olarak kalır. `cw_model` birimi `cw-t17-56_cw_model` adıyla `/root/.ollama` konumuna bağlanır.
- API, `http://localhost:11434/v1/` adresinde `qwen2.5:1.5b` arar. Ollama `service:api` ile API'nin ağını paylaşır. Ollama için bilgisayarda ek port açılmaz.
- `postgres` verileri birimdedir. API'nin `/app/Uploads` dizini bu yapılandırmada konteyner içinde kalır. API'yi silmek veya yeniden oluşturmak ZIP'leri kaybettirebilir. Günlük açıp kapatmada `down` kullanma. API değişikliklerinden önce veritabanını ve yüklenen dosyaları ayrıca yedekle.

## İlk kurulum

**Sadece boş bir bilgisayarda uygula.** Çalışan bir T17 ortamın varsa [mevcut kurulum](#mevcut-kurulum) yeterlidir. Bu bölümde yeni veritabanı ve yerel model oluşturulur. Mevcut bilgisayarındaki projeler başka bir makineye otomatik taşınmaz.

Git, Docker Desktop (Compose v2, `start --wait` desteği), Node.js 24 ve .NET 8 SDK gerekir. Komutları sırayla çalıştır. Hata alırsan ilgili adımda dur. Yerel geliştirme içindir. Temel API dosyası 8080 ve 5432 portlarını yayımlar. Güvenilir bir geliştirme ortamı kullan.

### 1. Depoları aynı üst klasöre indir

Yeni ve boş bir klasörde çalıştır. Depolar için okuma erişimi gerekir.

```powershell
git clone https://github.com/CodeWiseAI-Team/CodeWiseAI-Frontend.git web
git clone https://github.com/CodeWiseAI-Team/CodeRiskAsistant.git api
git clone https://github.com/CodeWiseAI-Team/CodeWiseAI.git analiz
Set-Location web
```

### 2. Yeni ortamı hazırla

Önce `docker ps -a` ve `docker volume ls` çalıştır. `coderisk-api`, `coderisk-postgres`, `cw-t17-56` ile başlayan bir konteyner veya birim varsa burada dur. İlk kurulum adımlarını eski veriler üzerinde çalıştırma. 8098, 8080 ve 5432 portları boş olmalı.

Aşağıdaki komut iki bağımsız rastgele değer üretir. `wx` seçeneği var olan dosyanın üzerine yazılmasını engeller. Ollama için ücretli bir servis anahtarı gerekmez.

```powershell
node -e "const key=()=>require('node:crypto').randomBytes(32).toString('hex'); require('node:fs').writeFileSync('../yerel.env',['DB_PASSWORD='+key(),'JWT_KEY='+key(),'JWT_ISSUER=CodeWiseLocal','JWT_AUDIENCE=CodeWiseWeb','OPENAI_API_KEY=','OPENWEATHER_API_KEY=',''].join('\n'),{flag:'wx',mode:0o600})"
```

Aynı PowerShell oturumunda devam et. `$cw` değişkeni üç dosyayı doğru sırada birleştirir.

```powershell
$cw = @('-p','cw-t17-56','--env-file','../yerel.env',
        '-f','../api/docker-compose.yml','-f','./t17/compose.ek.yaml',
        '-f','./t17/compose.ollama.yaml')
docker compose @cw config --services
```

`postgres`, `api`, `cw-analiz`, `cw-ollama` ve `cw-web` adlarını görmelisin. Sıra değişebilir.

### 3. Boş veritabanını hazırla

Bu adım API'nin Entity Framework Core 8.0.29 sürümünü kullanır. SQL betiği yerel kaynak kodundan üretilir ve yalnız yeni PostgreSQL konteynerindeki `coderisk_db` veritabanına uygulanır. İşlem hata verirse devam etme.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    dotnet tool install dotnet-ef --version 8.0.29 --tool-path ../cw-ef8
    if ($LASTEXITCODE) { throw 'EF kurulamadı.' }
    $sql = Join-Path $env:TEMP ("cw-" + [guid]::NewGuid() + ".sql")
    & ../cw-ef8/dotnet-ef.exe migrations script --idempotent --no-transactions --project ../api/src/Infrastructure --startup-project ../api/src/web.api --context ApplicationDbContext --output $sql
    if ($LASTEXITCODE) { throw 'SQL üretilemedi.' }
    docker compose @cw up -d --no-recreate --wait postgres
    if ($LASTEXITCODE) { throw 'PostgreSQL başlamadı.' }
    docker cp $sql coderisk-postgres:/tmp/cw-init.sql
    if ($LASTEXITCODE) { throw 'SQL kopyalanamadı.' }
    docker compose @cw exec -T postgres psql -X -U postgres -d coderisk_db -v ON_ERROR_STOP=1 -1 -f /tmp/cw-init.sql
    if ($LASTEXITCODE) { throw 'Şema hazırlanamadı.' }
}
```

### 4. Servisleri oluştur ve modeli bir kez indir

```powershell
docker compose @cw up -d --no-recreate --build --wait
docker compose @cw exec -T cw-ollama ollama list
```

Ollama henüz açılmadıysa biraz bekleyip listeyi tekrar kontrol et. Liste başarıyla açıldığında, yalnızca `qwen2.5:1.5b` eksikse çalıştır.

```powershell
docker compose @cw exec -T cw-ollama ollama pull qwen2.5:1.5b
```

`node t17/yerel.mjs durum` ile doğrula. [Yerel Swagger](http://127.0.0.1:8080/swagger/index.html) üzerinden `POST /auth/register` ile test hesabı oluştur. [Web uygulamasında](http://127.0.0.1:8098/) giriş yap. Bir proje oluştur, deneme ZIP'i yükle ve raporun tamamlanmasını bekle. Sonraki açılışlarda günlük komutları kullan.

## Canlı kontrol

Tamamlanmış son raporu aç. Bir metot seçip satır sayısını ve karmaşıklığını sor. Asistan kartındaki ölçümleri tablodaki aynı metotla karşılaştır. Yanıtın tamamlanması, geçmişte görünmesi ve sayfa yenilenince projenin açılması gerekir. Modelin serbest yorumu ölçüm kaynağı değildir. Otomatik kontroller sohbet isteği göndermez.

## Sorun giderme

| Belirti | İlk kontrol |
| --- | --- |
| Eksik servis veya bağlantı hatası | Docker Desktop'ın açık olduğuna ve üç deponun belirtilen klasörlerde olduğuna bak. `docker ps -a` ile konteynerleri kontrol et. |
| API ağı veya model birimi uyuşmuyor | Eski proje adını ve API konteynerini doğrula. Konteyner silme, API'yi yeniden oluşturma ve modeli indirme. |
| PostgreSQL veya ProjectId hatası | `coderisk-postgres` sağlığını ve API şema sürümünü kontrol et. Mevcut veritabanında ilk kurulum adımlarını tekrarlama. |
| Analiz veya API kontrolü başarısız | `docker logs --tail 30 cw-t17-56-cw-analiz-1` veya `docker logs --tail 30 coderisk-api` çıktısını yerel olarak incele. |
| Model bulunamadı | `docker exec cw-t17-56-cw-ollama-1 ollama list` ile kurulu modelleri kontrol et. |
| Web açılmıyor | `docker logs --tail 30 cw-t17-56-cw-web-1` çıktısını ve 8098 portunu kontrol et. |
