# T29 · ZIP yükleme ve hata ekranları

## Hazırlık

Test hesabıyla bir proje aç. ZIP yükle sekmesinde görünen son kaydı not et. Örnek arşiv olarak iki dosyalı `CodeWise-ML-Test.zip` kullan. Bir metin dosyası, boş bir dosya ve metin dosyasının uzantısı `.zip` yapılmış bir kopyasını hazırla. Test dosyalarını depo dışında tut.

## Sınıfta gösterim

1. Metin dosyasını ZIP alanına sürükle. “Dosya gönderilmedi” uyarısı görünür, yükleme düğmesi kapalı kalır.
2. Sırayla boş bir `.zip` ve adı `.zip` ile biten metin dosyasını dene. İlki boş dosya, ikincisi biçim uyarısı verir. Geçmişte yeni kayıt oluşmaz.
3. Örnek arşivi seç. Dosya adı, boyutu ve “Yüklemeye hazır” yazısını göster. “Kaldır” seçimi temizler. Aynı ZIP’i tekrar seçip “Yükle ve analiz et” düğmesine bir kez bas.
4. Raporda 2 dosya ve 2 metot bulunur. Örnek modelle `bolge_kodu` için 22 satır, 11 karmaşıklık, karmaşık metot uyarısı ve 82/100 göreli risk puanı beklenir. `toplam` için karmaşıklık 1 olur. Çizgi, JavaScript için model puanı bulunmadığını gösterir.
5. Son raporda asistanı aç, göndermeden kısa bir soru yaz. ZIP alanına yeniden metin dosyasını bırak. Açık rapor ve soru taslağı korunur. Geçmişte yalnızca geçerli yükleme için bir yeni kayıt bulunur.
6. Sayfayı yenile. Gerekirse yeniden giriş yapıp aynı projeyi aç. Geçmişteki yeni kaydın analiz kimliğini ve ölçümlerini kontrol et.

## Hata durumunda

Bağlantı koparsa veya sunucu geç yanıt verirse tekrar göndermeden önce geçmişi yenile. Form kendiliğinden ikinci bir istek göndermez. Otomatik denemeler için `npm.cmd test -- tests/zip-upload.test.tsx` çalıştır. Boş dosya, 50 MB sınırı, bağlantı kesintisi ve API hataları bu testlere dahildir.

Tarayıcı uzantıyı, boyutu ve standart ZIP başlangıç ve bitiş kayıtlarını kontrol eder. Arşivin içeriğini açmaz. Güvenli açma, içerik ve kaynak sınırları sunucuda ayrıca doğrulanmalıdır.
