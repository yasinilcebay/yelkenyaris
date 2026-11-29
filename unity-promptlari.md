# Opti Regata Online: Unity istemcisi için VS Code promptları

Bu dosya, daha önceki [vscode-promptlari.md](vscode-promptlari.md) ile birlikte kullanılır.

## İki dosya nasıl birleşiyor

| Parça | Nerede | Hangi prompt |
|---|---|---|
| Yarış fiziği (polar, rüzgâr, dalga, botlar) | Node.js sunucusu, `shared/` | eski dosya: Prompt 2 ve 6 |
| Odalar, davet kodu, hakem yetkisi, oyun döngüsü | Node.js sunucusu, `server/` | eski dosya: Prompt 3 |
| Hakem paneli (parkur editörü, canlı rüzgâr ve dalga) | Tarayıcı, `public/` | eski dosya: Prompt 4 (sadece hakem ve davet kısmı) ve 5 |
| Yarış yerleri verisi | `shared/venues.js` | eski dosya: Prompt 7 |
| **Oyuncunun gördüğü 3D oyun** | **Unity, `unity/`** | **bu dosya: U1 - U9** |
| Yayın | games.ilcebay.com | eski dosya: Prompt 8 ve bu dosya: U9 |

**Önerilen sıra:** Eski dosyadan Prompt 1, 2, 3 (sunucu çalışır hâle gelir) → bu dosyadan U0 (protokol) → eski dosyadan Prompt 5 (hakem paneli) → bu dosyadan U1 - U9 → eski dosyadan Prompt 6, 7, 8.
Eski dosyadaki Prompt 4'te tarayıcı istemcisinin tamamını yazdırmana gerek yok. Sadece hakem ekranı, davet ekranı ve test için basit bir 2D izleme ekranı yeterli.

**Temel ilke:** Fizik tek bir yerde, sunucuda koşar. Unity hesap yapmaz, sunucudan gelen konumları güzel çizer: tekne yatması, yelken, dalga, su sıçraması, kamera. Böylece telefondaki oyuncu ile dizüstündeki oyuncu aynı yarışı görür.

**Unity sürümü ve hedefler:** Unity 6 (LTS), URP. Hedefler: WebGL (games.ilcebay.com'da tarayıcıdan oynanır, kurulum gerekmez), Android ve sıradan dizüstü (Windows/Mac). HDRP su sistemi WebGL ve telefonda çalışmadığı için su kendi shader'ımızla yapılır.

---

## Hazırlık (elle)

1. Unity Hub'dan Unity 6 LTS kur. Modüller: WebGL Build Support, Android Build Support.
2. Unity Hub → New project → **Universal 3D (URP)** → konum: depo klasörünün içinde `unity/` (proje adı `OptiRegata`).
3. VS Code'da Unity eklentisini (Microsoft "Unity") kur. Unity'de Edit → Preferences → External Tools → Visual Studio Code seç.
4. Git LFS kur (`git lfs install`). Büyük modeller ve dokular için gerekli.

---

## Prompt U0: Ortak protokol belgesi

```
Sunucu (server/) ile istemciler (tarayıcıdaki hakem paneli ve Unity oyunu) arasındaki WebSocket mesajlarını docs/protocol.md dosyasına yaz ve server/ kodunu bu belgeye uydur.
- Tüm mesajlar JSON, her mesajda "t" alanı tip adıdır.
- İstemci → sunucu: create_room (hakem), join (kod, isim, istemci türü "unity" | "web"), input (rud: -1|0|1, turn: bool), ref_cmd (hakem anahtarıyla: start, postpone, general_recall, finish, set_wind, set_waves, set_course), ping.
- Sunucu → istemci: room_state (oyuncular, parkur, yer, rüzgâr ve dalga ayarları, faz), snapshot (her 100 ms: sunucu zamanı, her tekne için id, x, y, hdg, spd, twa, heel, leg, durum; rüzgâr yönü/şiddeti; aktif puf listesi), event (gun, ocs, mark_rounded, finish, penalty), results, error, pong.
- Koordinatlar: sim'deki gibi metre; x doğu, y güney (bvec: x = sin(b), y = -cos(b)), hdg kuzeyden saat yönünde derece. Unity tarafında dönüşüm: unityX = x, unityZ = -y, rotasyon Y = hdg.
- Sunucu her tekne için görsel amaçlı "heel" (yatma açısı, derece) hesaplayıp yollasın: rüzgâr şiddeti ve twa'ya göre, Optimist için 0-25° arası.
- Protokol sürümü alanı ekle (v: 1); uyumsuz sürümde sunucu anlaşılır bir hata dönsün.
- Belgeye her mesajın örnek JSON'unu koy. Unity tarafı bu belgeye göre yazılacak.
```

---

## Prompt U1: Unity projesi kuralları ve iskelet

```
unity/OptiRegata Unity 6 URP projesi. Şunları yap:
1. Depo köküne Unity için .gitignore ekle (Library/, Temp/, Obj/, Build/, Builds/, Logs/, UserSettings/, *.csproj, *.sln vb.) ve .gitattributes ile *.fbx, *.png, *.psd, *.wav, *.exr dosyalarını Git LFS'e yönlendir.
2. CLAUDE.md dosyasına "Unity istemcisi" bölümü ekle:
   - Unity istemcisi fizik hesaplamaz; sunucudan gelen snapshot'ları interpolasyonla çizer. Protokol: docs/protocol.md.
   - Klasörler: Assets/_Project/{Scripts/{Net,Race,Boat,Water,Camera,UI,Venue},Shaders,Materials,Prefabs,Scenes,Art}
   - Hedefler WebGL, Android, masaüstü. Telefonda 30 fps altına düşmeyecek şekilde düşük poligon ve basit shader'lar.
   - Arayüz metinleri Türkçe.
3. Sahneler: Boot (bağlantı ayarı), Menu, Lobby, Race. Basit bir SceneLoader yaz.
4. Ayar dosyası: ScriptableObject GameConfig (sunucu adresi; varsayılan wss://games.ilcebay.com/ws, Editor'da ws://localhost:3000/ws).
Sadece iskeleti kur, içerikleri sonraki adımlarda dolduracağız.
```

---

## Prompt U2: WebSocket bağlantısı

```
Unity'de sunucuya bağlanan ağ katmanını yaz (Assets/_Project/Scripts/Net):
- WebGL'de de çalışan bir WebSocket kütüphanesi kullan: NativeWebSocket (github.com/endel/NativeWebSocket, Package Manager'dan git URL ile). Kurulum adımını README'ye yaz.
- NetClient: Connect, Send, mesajları ana thread'e taşıma (DispatchMessageQueue), otomatik yeniden bağlanma (1, 2, 5, 10 sn bekleyerek), ping/pong ile gecikme ölçümü.
- Mesaj sınıfları docs/protocol.md'ye birebir uysun. JSON için Newtonsoft.Json (com.unity.nuget.newtonsoft-json) kullan.
- RoomSession: create/join, room_state ve snapshot olaylarını C# event olarak yayınlasın. Kopma sonrası aynı kod + isimle otomatik geri katılsın.
- Snapshot tamponu: son 20 snapshot'ı sunucu zamanıyla sakla; istemci saatini sunucu saatine ping ile hizala.
Sunucuyu yerelde çalıştırıp (npm start) Editor'dan bağlanan, gelen snapshot sayısını ekrana yazan küçük bir test sahnesi ekle.
```

---

## Prompt U3: Menü, katılma ve lobi arayüzü

```
UI Toolkit ile arayüzü yap (telefon dikey ve yatay, dizüstü; güvenli alan/çentik desteği):
- Menü: "Kodla katıl", "Tek başına antrenman" (şimdilik pasif), Ayarlar (grafik kalitesi: Düşük/Orta/Yüksek, ses).
- Katıl: 6 haneli kod ve isim. İsim PlayerPrefs'te hatırlansın. WebGL'de sayfa adresinde ?kod=ABC123 varsa kod otomatik dolsun (Application.absoluteURL).
- Lobi: yer adı, rüzgâr (yön adı Türkçe: Yıldız, Poyraz, Gündoğusu, Keşişleme, Kıble, Lodos, Günbatısı, Karayel), oyuncu listesi canlı, parkurun küçük üstten görünümü. Hakem başlatınca otomatik Race sahnesine geç.
- Sonuç ekranı: sıra, isim, süre; "Lobiye dön".
Görsel dil: deniz mavisi, turuncu vurgu, okunaklı büyük yazılar (eski oyundaki Bricolage Grotesque ve Atkinson Hyperlegible fontlarını kullan, ikisi de açık lisanslı).
```

---

## Prompt U4: Su ve dalgalar

```
Telefonda da çalışacak gerçekçi bir deniz yap (Assets/_Project/Water):
- URP Shader Graph veya HLSL ile Gerstner dalgaları: 4 dalga bileşeni. Ana dalganın yüksekliği, yönü ve periyodu sunucudan gelen dalga ayarlarından (set_waves / room_state) gelsin, diğer bileşenler ondan türetilsin. Rüzgâr şiddeti küçük dalgacıkların (normal map kaydırma) yoğunluğunu belirlesin.
- Görsel: derinliğe göre renk (kıyıya yakın turkuaz, açıkta lacivert), Fresnel, gökyüzü yansıması (reflection probe veya skybox), güneş parlaması, dalga tepelerinde köpük.
- Puflar: snapshot'taki puf listesine göre suyun o bölgesi daha koyu ve pürüzlü görünsün (gerçek hayatta denizcilerin rüzgârı suda gördüğü gibi). Bu oyun için önemli, oyuncu pufu görüp ona gidebilmeli.
- Aynı Gerstner fonksiyonunun C# kopyası: WaveSampler.HeightAndNormal(x, z, time). Tekneler bununla suyun üstünde sallanacak.
- Kamera etrafında hareket eden sonlu bir su ızgarası (LOD: yakında sık, uzakta seyrek).
- Kalite ayarına göre dalga sayısı ve yansıma kapatılabilsin.
```

---

## Prompt U5: Optimist teknesi

```
Optimist teknesini yap (Assets/_Project/Boat):
- Model: Optimist'in gerçek ölçüleri (boy 2.31 m, en 1.13 m, sprit yelken ~3.3 m², direk ~2.3 m). Blender modeli yoksa Unity'de ProBuilder ile basit, düşük poligonlu ama oranları doğru bir tekne kur: düz kıçlı kutu gövde, direk, sprit, bum, orza, dümen, oturan çocuk denizci (basit figür).
- BoatView: snapshot'lar arasında konum ve pruvayı 100 ms geriden interpolasyonla oynat (gecikme toleransı için). Sunucudan gelen heel ile yatma, WaveSampler ile dalgada inip kalkma ve baş-kıç vurma.
- Yelken: rüzgâra göre bumun açısı (twa'ya göre trim), tack/kavançada bum geçişi, rüzgâr çok dar açıdayken yelkenin çırpması (basit vertex animasyonu veya blend shape).
- Denizci: tack'te karşı tarafa geçsin, sert rüzgârda dışarı yatsın.
- Efektler: pruvada su sıçraması ve iz (hıza bağlı), dalgaya vurunca köpük. Particle sayısı kalite ayarına bağlı.
- Her teknenin rengi ve yelken numarası sunucudaki renk ve sailNo'dan gelsin. Kendi teknen sarı (#ffd23f).
```

---

## Prompt U6: Parkur, şamandıralar ve yarış göstergeleri

```
Parkur ve yarış arayüzünü yap (Assets/_Project/Race):
- room_state'teki parkurdan: start hattı (komite teknesi ve pin şamandırası), şamandıralar (turuncu silindir, dalgada sallanan), finiş hattı. Dönüş yönü (iskele/sancak) şamandıra yanında ok ile.
- Sıradaki şamandıraya yön oku ve mesafe; laylinlar (yardımcılar açıksa); rüzgâr göstergesi (yön, şiddet, son 30 sn salınım grafiği).
- HUD: geri sayım ve start düdüğü, sıra, sıradaki şamandıra, hız (kn), twa. OCS ve ceza uyarıları sunucu event'lerinden.
- Mini harita: tüm filo, parkur, kıyı.
- Ses: start düdüğü (5 dk/4/1/0 sinyalleri yerine geri sayıma göre), rüzgâr, dalga, yelken çırpması.
```

---

## Prompt U7: Kontroller ve kamera

```
Kontrolleri ve kamerayı yap:
- Giriş: Unity Input System. Klavye: Sol/Sağ veya A/D dümen, Boşluk/W tack veya kavança. Telefon: ekranın sol ve sağ yarısına basılı tutma dümen, ortadaki büyük düğme tack/kavança. Gamepad desteği.
- Girdi değişince hemen sunucuya input mesajı gönder (en fazla saniyede 20), değişmiyorsa gönderme.
- Kendi teknende anlık tepki için sadece görsel bir "tahmin": dümen basılıyken tekne modeli hafifçe dönmeye başlasın, sunucu konumu gelince yumuşakça düzelsin. Fiziği istemcide çoğaltma.
- Kamera (Cinemachine 3): takip (teknenin arkası ve üstü, rüzgâr yönünü gösterecek şekilde), üstten taktik görünüm, serbest izleme. İki parmakla yakınlaştırma, fare tekerleği. Kamera dalgayla hafifçe sallansın (ayarlardan kapatılabilir).
```

---

## Prompt U8: Yarış yerleri ve gerçek kıyı

```
Yarış yerlerini 3D sahneye getir (Assets/_Project/Venue). Yer listesi shared/venues.js'te (id, ad, merkez enlem/boylam, tipik rüzgâr ve dalga). Unity tarafı:
1. tools/venue-builder adında bir Node.js betiği yaz. Her yer için, yarış alanı merkezinin çevresindeki yaklaşık 6 x 6 km'lik alanı:
   - kıyı çizgisini OpenStreetMap verisinden (Overpass API, natural=coastline; göller için natural=water) indirip,
   - yükseklik verisini açık bir sayısal yükseklik modelinden (ör. Copernicus DEM GLO-30 veya SRTM; lisansını README'ye yaz) alıp,
   - Unity'nin okuyabileceği bir yükseklik haritası (16-bit RAW) ve kıyı poligonu (JSON) olarak unity/Assets/_Project/Venue/Data/<id>/ altına kaydetsin. Bu betik bir kez çalıştırılır, oyun sırasında internete bağlanmaz.
   - Kaynak atfı (© OpenStreetMap katkıcıları, DEM kaynağı) oyunun "Hakkında" ekranına eklensin.
2. Unity'de VenueLoader: yükseklik haritasından Terrain oluştursun; kıyıda kum, yamaçta yeşil, yükseklerde kaya dokusu; birkaç basit ev/zeytin ağacı (düşük poligon, GPU instancing); yerin tipik ışığı (Mudanya öğleden sonra, Bodrum parlak güneş, Garda dağ gölgesi).
3. Kıyı poligonu sunucunun shared/venues.js'teki kıyıyla aynı olsun ki teknelerin karaya girmesini sunucu engellesin.
4. Varsayılan yer Mudanya. Diğerleri: Bodrum, Marmaris, Çeşme, Riva del Garda, Palamós, Miami (Coconut Grove).
Telefonda performans için Terrain çözünürlüğünü kalite ayarına bağla.
```

---

## Prompt U9: Derleme ve yayın

```
Derleme ve yayın hazırlığı:
- WebGL: Brotli sıkıştırma ve "Decompression Fallback" açık (Hostinger'da sunucu başlığı ayarına gerek kalmasın), bellek ayarı makul, telefon tarayıcısında açılış sayfası sade bir yükleme çubuğu göstersin. Derleme çıktısı public/play/ klasörüne kopyalansın ki Node sunucusu https://games.ilcebay.com/play/ adresinden sunsun. Davet linki (https://games.ilcebay.com/play/?kod=ABC123) doğrudan oyunu açsın.
- server/index.js: /play altındaki .br ve .gz dosyalarını doğru Content-Type ve Content-Encoding ile sunsun.
- Android: IL2CPP, ARM64, sunucu adresi GameConfig'ten. (Mağazaya yükleme bu adımda yok.)
- Masaüstü: Windows ve Mac derlemeleri.
- Unity Editor menüsüne "OptiRegata/Build WebGL" ekle; tek tıkla derleyip public/play'e kopyalasın.
- README'ye derleme ve yayın adımlarını yaz. WebGL derleme çıktısı büyük olacağı için public/play/ klasörünü .gitignore'a ekle ve yayında nasıl yükleneceğini (Hostinger dosya yöneticisi veya GitHub Actions ile derleme) iki seçenek olarak açıkla.
```

---

## Notlar

- **Unity lisansı:** Unity Personal, yıllık geliri belirli bir eşiğin altındaki kişi ve kurumlar için ücretsiz. Güncel koşulları unity.com'dan kontrol et.
- **Hostinger:** Node.js uygulamasında WebSocket'in desteklendiğini yayından önce doğrula. Desteklenmiyorsa küçük bir VPS gerekir.
- **Önce dene:** U2'den sonra sunucu ile Unity arasında mesaj akışını gör, U4 ve U5'ten sonra telefonda bir WebGL denemesi yap. Performans sorunu erken çıkarsa düzeltmesi kolay olur.
