# Opti Regata: çok oyunculu

Optimist yarış antrenmanı. Hakem parkuru çizer ve oda açar. Öğrenciler hesap açmadan, adlarını yazıp 6 haneli kodla katılır ve aynı rüzgârda canlı yarışır. Boş yerleri sanal rakipler (botlar) doldurur. Bir odaya en fazla 10 öğrenci katılabilir.

Orijinal tek dosyalık oyun [legacy/index.html](legacy/index.html) içinde ve değiştirilmeden duruyor.

## Yerelde çalıştırma

Gerekenler: Node.js 20 veya üstü.

```bash
npm install
npm start            # http://localhost:3000
```

- Sunucu açılınca aynı Wi-Fi ağındaki telefonlar için adresleri de yazar (ör. `http://192.168.1.20:3000`). Öğrenciler o adresi açıp katılabilir.
- Hakem: **Parkur hazırla, oda aç** → parkuru ayarla → **Oda aç**. Kod, bağlantı ve QR hakem panelinde çıkar.
- Öğrenci: bağlantıyı aç ya da **Odaya katıl** → kod + ad.
- Geliştirirken `npm run dev` kullan; dosya değişince sunucu yeniden başlar.

### Ortam değişkenleri

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `3000` | Dinlenecek port |
| `BASE_PATH` | (boş) | Alt yolda yayın için, ör. `/yelken`. Sayfalar `/yelken/`, WebSocket `/yelken/ws` olur. |
| `PUBLIC_URL` | (istekten) | Davet bağlantısı ve QR için dış adres, ör. `https://games.ilcebay.com/yelken` |
| `ALLOWED_ORIGINS` | (hepsi) | WebSocket'e izin verilen sayfa kaynakları, virgülle ayrılmış, ör. `https://games.ilcebay.com` |

## Testler

```bash
npm test
```

40'a yakın test `node:test` ile çalışır, ek paket gerekmez:

- **test/legacy-parity.test.js**: legacy dosyadaki simülasyon olduğu gibi çalıştırılır. Yeni `shared/` simülasyonuyla adım adım karşılaştırılır; sonuçlar bit düzeyinde aynı olmalı.
- **test/sim.test.js**: polar, rüzgâr (tohum, canlı değişiklik, faz sürekliliği, puf yoğunluğu), dalga etkisi, OCS, şamandıra dönüşü, bitiş, rüzgâr gölgesi, yol hakkı kuralları 10, 11, 12, 13 ve 31, ceza dönüşü, protesto ve DSQ, erteleme, genel geri çağırma, botların yarışı bitirmesi, determinizm, parkur kodu.
- **test/server.test.js**: gerçek sunucu açılır.
  - Oda kodu, bağlantı ve QR üretimi.
  - Botların boş yerleri doldurması.
  - Saniyede ~15 snapshot gelmesi.
  - Yalnızca dümen girdisiyle teknenin dönmesi.
  - Kopan oyuncunun token ya da adla geri dönmesi.
  - 10 öğrenci sınırı.
  - Hakemin canlı koşul değiştirmesi ve ertelemesi.
  - `BASE_PATH` desteği.

## Mimari

```
legacy/      orijinal oyun (dokunulmaz)
shared/      sunucu ve tarayıcıda AYNI çalışan simülasyon (DOM yok)
  math.js      geometri, sabitler, tohumlu RNG
  polar.js     Optimist polar eğrisi, tekne hızı
  wind.js      rüzgâr: salınım, puflar, canlı değişiklik (yumuşak geçiş)
  waves.js     dalga modeli: hız çarpanı, baş savrulması, sürüklenme
  physics.js   tek tekne fiziği (stepBoat), tiramola/kavança, ceza dönüşü
  rules.js     yol hakkı kuralları (sadeleştirilmiş RRS Bölüm 2)
  race.js      yarış: start/OCS, dönüş, bitiş, gölge, çarpışma, botlar, protesto
  course.js    şablonlar, parkur kodu (legacy kodlarıyla uyumlu), doğrulama
  geo.js       yarış yeri koordinatlarını oyun metrelerine çevirir
  data/venues.js   YARIŞ YERLERİ (kıyı, tipik rüzgâr ve dalga, kaynaklar)
  protocol.js  mesaj biçimleri, snapshot kodlama
server/      Express + ws
  app.js       HTTP, WebSocket, simülasyon döngüsü
  room.js      oda, oyuncular, hakem komutları, botlarla doldurma, yeniden bağlanma
client/      tarayıcı (derleme gerektirmez, ES modülleri)
  src/net.js   bağlantı, ara değer, kendi teknenin tahmini (shared/physics ile)
  src/render.js, editor.js, referee.js, main.js
test/        birim ve uçtan uca testler
```

- **Sunucu yetkili.** Yarış yalnızca sunucuda koşar: 60 Hz sabit adım, oyun hızı çarpanı uygulanır. Oyuncular yalnızca dümen (-1/0/1), tiramola/kavança, ceza dönüşü ve protesto komutu gönderir.
- Sunucu tüm tekne konumlarını, rüzgârı, dalgayı ve pufları saniyede 15 kez yayınlar.
- **İstemci:**
  - Diğer tekneleri iki snapshot arasında ara değerle (~120 ms gecikmeyle) çizer.
  - Kendi teknesini son sunucu durumundan başlayıp gönderdiği girdileri aynı `stepBoat` fiziğiyle yeniden oynatarak tahmin eder. Böylece dümen anında tepki verir.
- **Bağlantı kopunca:**
  - Tekne otomatik pilota geçer: bot mantığı teknenin yarışmasını sürdürür.
  - Oyuncu aynı kodu girince, ya da sayfayı yenileyince, teknesini geri alır. Eşleştirme cihazdaki token ile yapılır; token kaybolduysa aynı adla.
- **Hakem paneli:** start, erteleme (AP), genel geri çağırma, yarışı bitirme, protestolar için DSQ ya da ret kararı. Rüzgâr yönü, şiddeti, salınımı, pufları ile dalga yüksekliği ve yönü starttan önce de yarış sırasında da değiştirilebilir. Değişiklik tüm oyunculara anında gider; rüzgâr ve dalga yeni değere birkaç saniyede yumuşakça geçer.

### Yol hakkı ve protesto (sadeleştirilmiş)

İki tekne temas edince sistem ihlal edeni belirler:

| Kural | Kim yol verir |
|---|---|
| 10 | İskele kontradaki tekne, sancak kontradakine |
| 11 | Bindirmeliyken rüzgârüstündeki tekne |
| 12 | Arkadan gelen tekne |
| 13 | Tiramola atan tekne |
| 18 | Şamandıra bölgesinde (3 boy) dışarıdaki tekne |
| 22 | Ceza dönüşü atan tekne |

Kural 31: şamandıraya dokunan tekne 360° ceza dönüşü borçlanır.

1. İhlal eden 30 sn içinde **C** ile ceza dönüşü atar: Bölüm 2 ihlali için 720°, kural 31 için 360°.
2. Atmazsa diğer tekne **X** ile protesto eder.
3. Protesto edilen olay hakeme düşer; hakem DSQ ya da ret kararı verir.

Botlar da kurallara uyar, ceza atar ve protesto eder. Tek başına modda kararı sistem verir.

## Yeni yarış yeri ekleme

[shared/data/venues.js](shared/data/venues.js) dosyasına bir nesne ekle:

- `center`: yarış alanının ortası [enlem, boylam].
- `wind`: yön, şiddet, salınım, puf.
- `waves`: yükseklik, yön.
- `land`: kara poligonları [enlem, boylam] listesi.
- `sources`: kaynaklar.

Başka bir dosyaya dokunmak gerekmez. `npm test` yeni yerin merkezinin ve varsayılan parkurunun suda kaldığını da kontrol eder.

## 3D oyun (Unity)

Oyuncunun 3D gördüğü istemci `unity/OptiRegata` içindedir (Unity 6 LTS, URP; WebGL, Android, masaüstü). Fizik yine sunucuda koşar, Unity yalnızca çizer. Kurulum, derleme ve yayın: [unity/README.md](unity/README.md). Protokol: [docs/protocol.md](docs/protocol.md).

## Yayın

Ayrıntılı rehber: [DEPLOY.md](DEPLOY.md).
