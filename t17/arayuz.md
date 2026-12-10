# Yerel .NET bağlantısı

Mevcut T17 düzeninde üç depo aynı üst klasörde `web`, `api`, `analiz` adıyla durur. İlk kurulum ve veritabanı için bu dizindeki README'yi kullan. Oradaki demo notları 5–6 Aralık sürümüne ait.

Çalışan T17 servisleriyle `api` dizininden yalnız web imajını yenile.

```powershell
docker compose -p cw-t17-56 --env-file ../yerel.env -f docker-compose.yml -f ../web/t17/compose.ek.yaml up -d --no-deps --build cw-web
```

- Docker için http://127.0.0.1:8098/ adresini aç. Nginx, tarayıcının `/cw-api/` isteklerini aynı Compose ağındaki `http://api:8080/` adresine aktarır. API konteyneri farklı IP ile yeniden oluşturulursa cw-web servisini yeniden başlat.
- Geliştirme sırasında `web` içinde `npm.cmd ci`, ardından `npm.cmd run dev` çalıştır. Terminalde yazan adreste Vite aynı istekleri bilgisayardaki `http://127.0.0.1:8080/` servisine aktarır. Eski tek başına web imajında bu yönlendirme bulunmaz.
- Swagger'da oluşturduğun yerel test hesabını kullan. Giriş için accessToken gerekir. Oturum bellektedir. Yenileme ve çıkış sonrası tekrar giriş yap. Proje oluşturma projectName alır ve kimlik döndürür. Ekran listeyi sunucudan yeniden okur.
- Eski tasarımları görmek için girişte demo bağlantısını kullan. Örnek kayıtlar yalnız bu görünümde bulunur. Gerçek hesap bilgilerini demoya girme.
- Bu kurulum yerel deneme içindir. Parolaları, anahtarları, istek başlıklarını ve yerel.env dosyasını paylaşma. Testler `npm.cmd test`, derleme `npm.cmd run build`.
