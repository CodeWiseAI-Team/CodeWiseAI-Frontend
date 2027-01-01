# Ortak API ile yerel çalışma

Günlük kullanım ve yeni bilgisayarlar için [Docker ve Ollama kılavuzunu](ollama.md) izle. Aşağıdaki komut yalnızca arayüz kodu değiştiğinde gereklidir. Web konteyneri yenilenirse yeniden giriş yapman gerekir.

Üç depo aynı üst klasörde `web`, `api` ve `analiz` adlarıyla durur. Aşağıdaki komutu mevcut T17 kurulumunda, diğer servisler çalışırken `web` dizininde çalıştır. Yalnızca web imajı yenilenir.

```powershell
docker compose -p cw-t17-56 --env-file ../yerel.env -f ../api/docker-compose.yml -f ./t17/compose.ek.yaml -f ./t17/compose.ollama.yaml up -d --no-deps --build cw-web
```

- Docker için [yerel uygulamayı](http://127.0.0.1:8098/) aç. `cw-web` içinde Node.js hem derlenmiş arayüzü sunar hem de `/cw-api/` isteklerini `http://api:8080/` adresine iletir. Önceki Nginx yapılandırması `web.conf` kullanılmaz.
- Yerel geliştirmede Node.js 24 ile `npm.cmd ci` ve `npm.cmd run dev` çalıştır. Vite'ın verdiği adresi aç. Derlemeyi ayrıca denemek için `npm.cmd run build` ve `node server/web.mjs` çalıştır. Varsayılan 8098 portu doluysa önce farklı bir `PORT` belirle. Yerel API adresi varsayılan olarak `http://127.0.0.1:8080/` olur.
- Testleri `npm.cmd test` ile çalıştır. Gerçek oturum için yerel proje hesabını kullan. Giriş ekranındaki demo bağlantısı yalnızca örnek verileri gösterir.

## Yenileme ve çıkış

1. Giriş yap, proje listesinde F5'e bas. Sonra bir proje aç ve aynı sekmede tekrar F5'e bas. Uygulama API'den erişimini kontrol eder. Erişimin devam ediyorsa açık projene, proje artık listede yoksa tüm projelere dönersin.
2. Analiz geçmişinden bir kaydı aç. Geçici bağlantı hatasında **Yeniden dene** ile oturumu kontrol edebilirsin. Gönderilmeyen kod ve mesaj taslakları yenilemede korunmaz.
3. Çıkış yapıp F5'e bas. Giriş ekranında kalmalısın. Tema tercihin korunur.

.NET erişim anahtarı web sunucusunun belleğinde kalır. Web oturumu en çok 60 dakika sürer ve API anahtarı daha erken biterse o süre esas alınır. F5 süreyi uzatmaz. Sunucunun yeniden başlaması veya API'den 401 alınması tekrar giriş gerektirir. Proje ve analiz kayıtları veritabanında kalır.

Tarayıcı, oturum için `HttpOnly` ve `SameSite=Strict` özellikli bir çerez kullanır. Sekme deposundaki `codewise.screen` yalnızca proje kimliğini veya `home` değerini taşır. Çerezlere ve sekme depolamasına izin ver. Geliştirme sunucusu ile Docker oturumları ayrıdır. Parola, çerez, istek başlıkları ve `yerel.env` içeriğini paylaşma.

Bu kurulum tek web süreci içindir. Yalnızca `dist/` klasörünü statik olarak yayımlamak oturum hizmetini çalıştırmaz. HTTPS yayını planlanırsa `CW_PUBLIC_ORIGIN` tam site kökenini, `CW_API_ORIGIN` güvenilen API adresini belirtir. Ters vekil gelen Host başlığını korumalıdır. Yerel kullanımda bu ayarları değiştirmek gerekmez.

## Bir proje içinde ZIP ve analiz geçmişi

1. Projeyi aç. Yalnız test kodu içeren bir ZIP seç. `POST /projects/{projectId}/upload` isteğinde FormData alanı `file` olur. .NET kullanıcıyı doğrular ve Python servisini çağırır.
2. İstek beklerken arayüz bekleme mesajı gösterir. Bu sözleşmede sonuç aynı yanıtta gelir. Kimlik `analysisId`, ölçümler JSON metni olan `analysisResult` içindedir. Uydurma yüzde veya süre kullanılmaz.
3. Geçmiş için `GET /projects/{projectId}/analyses`, kayıt için sonuna `/{analysisId}` eklenmiş adres kullanılır. İşlenen kayıt için listeyi yenileyip kaydı aç. Bağlantı koparsa yeniden göndermeden önce kaydı kontrol et.
4. Dosya ve dil seç, uyarıları filtrele, karmaşıklığa göre sırala. Metotta sayısal `ml_risk_score` (0–100) gelirse model puanı sütunu ve sıralaması da açılır. Değerin bulunmaması sıfır puandan farklıdır.
5. İki ayrı ZIP yükle. Çıkış yapıp tekrar gir ve önceki kaydın ilk ölçümü gösterdiğini doğrula. Son tamamlanan raporu aç, asistana bir soru sor ve kaydedilen konuşmayı kontrol et.

## Proje sohbetlerine ulaşma

1. Önceden sohbet ettiğin bir projede son tamamlanan raporu aç. **Asistanı aç** ile sağ paneli açıp geçmiş simgesinden bir sohbet seç. Bir taslak yaz ve **Genişlet** düğmesine bas.
2. Geniş görünümün üstündeki **Sohbetler** düğmesiyle başka bir sohbeti aç. İlkine döndüğünde kendi taslağı görünmeli. Sol menüyü daraltıp tekrar dene. **Sohbete dön** veya Esc, listeyi kapatır.
3. Sol menüden **Asistan** seçeneğini aç. Aynı projenin konuşmalarını **Sohbetler** üzerinden açabilmelisin. Başka bir projeye geçince önceki projenin sohbetleri listelenmemeli.

## Chrome'da Geri ve İleri

1. Projelerim ekranında **Analizleri aç** düğmesine bas. Tamamlanmış bir analiz varsa **Risk raporu** seçeneğine tıkla. Chrome'da ilk **Geri** projeye, ikincisi proje listesine döner. İki defa **İleri** ile aynı rapora ulaş.
2. **Geçmiş** üzerinden iki farklı kayıt aç. **Geri** ve **İleri** ile rapor kimliklerini kontrol et. Gezinme sırasında yeni bir analiz veya mesaj gönderilmez.
3. Geniş asistanda **Sohbetler** listesini aç. **Geri** ile yazışmaya dön. F5 ile sayfayı yenilediğinde oturum geçerliyse proje ve erişilebilir rapor yeniden açılır. Gerekiyorsa kayıtlı sohbetini listeden tekrar seç.
4. Çıkış yap, ardından **Geri** ve F5'i dene. Önceki proje ve sohbetler açılmamalı.

Tarayıcı geçmişi, açık bölümü ve proje ile rapor kimliklerini girişe özgü bir değerle eşleştirir. Mesajlar, kod taslakları ve giriş bilgileri geçmişe yazılmaz. Taslaklar yalnızca açık çalışma alanının belleğinde kalır.
