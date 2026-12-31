# CodeWise AI · Web arayüzü

Web uygulamasında bir proje açıp ZIP yükleyebilir veya Python kodu yazabilirsin. Rapor, metot ölçümlerini ve varsa ML risk puanlarını gösterir. Proje asistanı son tamamlanan analiz hakkında soruları yanıtlar.

## Yerel uygulamayı aç

**Yeni bilgisayarda** önce [ilk kurulum kılavuzunu](t17/ollama.md#ilk-kurulum) izle. **Kurulu bilgisayarda** Docker Desktop'ı açıp `web` klasöründen çalıştır.

```powershell
node t17/yerel.mjs baslat
```

Kontroller tamamlanınca [CodeWise AI](http://127.0.0.1:8098/) adresini aç. Proje hesabı gerçek API'yi, girişteki demo bağlantısı örnek verileri kullanır. İşin bittiğinde `node t17/yerel.mjs durdur` çalıştır.

| İhtiyaç | Kılavuz |
| --- | --- |
| Ollama, Docker ve model kontrolü | [Beş servisi birlikte çalıştır](t17/ollama.md) |
| Oturum, F5 ve analiz geçmişi | [Arayüzü dene](t17/arayuz.md) |
| Geçerli ve hatalı ZIP örnekleri | [Yükleme senaryoları](docs/t29-demo.md) |

## Arayüzü geliştir

Node.js 24 ile bağımlılıkları kur, testleri çalıştır ve üretim derlemesini kontrol et.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
```

`npm.cmd run dev` ile Vite'ın verdiği adresi açabilirsin. Yerel geliştirmede gerçek oturum için API'nin de çalışması gerekir. Tarayıcı `/cw-api/` isteklerini web sunucusuna gönderir. Web sunucusu .NET API'ye bağlanır. Analiz servisini ve Ollama'yı API çağırır.

## Sonuçları yorumla

ML puanı Python metotlarını göreli riske göre sıralar. Puanın bulunmadığı durumlarda arayüz bunu ayrıca gösterir. Sayısal değerler ve uyarılar için analiz raporundaki ölçümleri esas al. Yapay zekâ açıklamaları hatalı olabilir.
