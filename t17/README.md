# CodeWise AI · T17 yerel kurulum

Aynı üst klasörde arayüzü web, .NET projesini api, analiz projesini analiz adıyla bulundur. Kodlar ayrı depolarda kalır. Komutları api klasöründe çalıştır. Bu dosya bir kurulum taslağıdır. Test sonucunu denedikten sonra ekle.

API deposunun yerel ortam değişkenlerini ve ilk veritabanı kurulumunu README’ye göre hazırla. Compose değişkenleri için üst klasörde yerel.env kullan. Parola ve anahtarları depoya ekleme. Bu denemede yalnızca ayrı bir test veritabanı kullan.

API servisi api, PostgreSQL postgres, analiz cw-analiz, arayüz cw-web. API için analiz adresi http://cw-analiz:8000 olarak ayarlandı. Ayarın güncel kodda okunduğunu ve doğru yolun çağrıldığını dene. Tarayıcıda http://127.0.0.1:8098 adresini aç. API’nin yayımlanan portunu ps çıktısından kontrol et.

## Doğrulama

    docker compose -p cw-t17-56 --env-file ../yerel.env -f docker-compose.yml -f ../web/t17/compose.ek.yaml config -q
    docker compose -p cw-t17-56 --env-file ../yerel.env -f docker-compose.yml -f ../web/t17/compose.ek.yaml config --services

## Tek komutla çalıştırma

    docker compose -p cw-t17-56 --env-file ../yerel.env -f docker-compose.yml -f ../web/t17/compose.ek.yaml up -d --build

## Durum ve verileri koruyarak durdurma

    docker compose -p cw-t17-56 --env-file ../yerel.env -f docker-compose.yml -f ../web/t17/compose.ek.yaml ps -a
    docker compose -p cw-t17-56 --env-file ../yerel.env -f docker-compose.yml -f ../web/t17/compose.ek.yaml stop

Swagger üzerinden deneme hesabıyla bir proje oluştur, ZIP yükle, sonucu ve geçmişe kaydını doğrula. Arayüzün API ile çalıştığını ancak aynı ZIP arayüzden yüklenip doğru rapor açıldığında kaydet.

## Yerel deneme notları

- **Denenen tarih ve sürümler (5–6 Aralık 2026):**
  - `CodeWiseAI-Frontend` (`web`, dal: `feature/t17-ortak-kurulum`): `bb0cdf0`
  - `CodeRiskAsistant` (`api`, dal: `main`): `b89e1e4`
  - `CodeWiseAI` (`analiz`, dal: `main`): `a36213f`
- **Gereken ayar adları, ilk şema kurulumu ve adresler:**
  - Üst klasördeki `yerel.env` dosyasında yerel test değerleriyle tanımlanması gereken değişkenler: `DB_PASSWORD`, `JWT_KEY`, `JWT_ISSUER`, `JWT_AUDIENCE`, `OPENAI_API_KEY`, `OPENWEATHER_API_KEY` (gerçek şifre/anahtar paylaşılmaz; API'nin Python adresi `compose.ek.yaml` içinde `http://cw-analiz:8000` olarak verilir).
  - İlk kurulumda API otomatik migration çalıştırmadığı için tabloların bir kez EF Core migration ile oluşturulması gerekir. Ayrıca API Compose dosyasında `coderisk-api` ve `coderisk-postgres` sabit konteyner adları kullanıldığından eski çakışan konteyner olmamalıdır.
  - Swagger: `http://localhost:8080/swagger` | Arayüz: `http://127.0.0.1:8098`
- **Başlayan servisler ve test sonucu:**
  - Tek komutla 4 servis birlikte ayağa kalktı: `api` (`8080`), `postgres` (`5432`, `healthy`), `cw-analiz` (iç ağ `8000`) ve `cw-web` (`127.0.0.1:8098`).
  - Arayüzde `npm ci`, 26 otomatik test (`vitest`) ve üretim derlemesi (`vite build`) hatasız geçti; tarayıcıda demo girişi ve uyarı filtresi doğrulandı.
  - Swagger üzerinden kayıt/giriş, proje oluşturma (`POST /projects`) ve ZIP yükleme (`POST /projects/{projectId}/upload`) denendi: `kargo-v1.zip` (1 metot, karmaşıklık `1`), `kargo-v2.zip` (1 metot, karmaşıklık `2`) ve `fonksiyonsuz.zip` (0 metot) analiz edilip PostgreSQL'e kaydedildi.
  - Servisler `stop` ile durdurulup tekrar başlatıldıktan sonra aynı kullanıcıyla `GET /projects/{projectId}/analyses/{analysisId}` üzerinden ilk rapor tekrar açıldı.
- **Açık kalan işler:**
  - React arayüzü henüz demo verisiyle çalışıyor; gerçek giriş, proje listeleme, ZIP yükleme ve rapor gösterimi T24 adımında bağlanacak.
  - Arayüzün canlı API'ye bağlanması için CORS (veya Nginx proxy) ayarı, sıfır kurulum için otomatik migration ve analiz deposunda kendi `Dockerfile` dosyası sonraki adımlarda netleştirilecek.