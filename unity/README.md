# Opti Regata: Unity 3D istemcisi

Oyuncunun gördüğü 3D oyun. Fizik **sunucuda** (Node.js, `shared/`) koşar. Unity hesap yapmaz; sunucudan saniyede 15 kez gelen tekne konumlarını çizer:
- tekne yatması, yelken ve bum,
- dalga, su sıçraması,
- kamera, ses.

Telefondaki oyuncuyla dizüstündeki oyuncu aynı yarışı görür. Protokol: [docs/protocol.md](../docs/protocol.md).

> **Durum:** Kod Unity editörü olmadan yazıldı.
> - Unity'ye bağlı olmayan çekirdek (`Scripts/Core`) .NET ile derleniyor ve 20 birim testinden geçiyor.
> - Tüm C# dosyaları sözdizimi denetiminden geçti.
> - Unity API'lerine dayanan kısım ilk açılışta derleme hatası verebilir. Unity kurulunca derlenip düzeltilecek; bkz. "İlk açılış".

## Hazırlık (bir kez, elle)

1. **Unity Hub'dan Unity 6 LTS** kur. Modüller: **WebGL Build Support**, **Android Build Support** (OpenJDK, Android SDK & NDK ile).
2. **Unity Hub → Add → Add project from disk** → `unity/OptiRegata` klasörünü seç.
   - Proje dosyaları depoda hazır; "New project" ile yeniden oluşturma.
   - Hub farklı bir 6000.x sürümü sorarsa yüklü olan Unity 6 LTS'yi seç. Paketler o sürüme göre güncellenir.
3. VS Code'a **Unity** eklentisini (Microsoft) kur. Unity'de **Edit → Preferences → External Tools → External Script Editor: Visual Studio Code**.
4. **Git LFS:** `git lfs install`. İleride eklenecek büyük modeller ve dokular için; .fbx, .png, .psd, .wav ve .exr dosyaları LFS'e gider.

## İlk açılış

1. Unity paketleri indirir:
   - URP,
   - Input System,
   - Cinemachine 3,
   - Newtonsoft JSON,
   - NativeWebSocket (git adresinden).

   Liste: [Packages/manifest.json](OptiRegata/Packages/manifest.json).
2. "Input System etkinleştirilsin mi?" diye sorarsa **Yes** de; editör yeniden başlar.
3. **OptiRegata → Projeyi kur** menüsü kendiliğinden çalışır (çalışmazsa menüden çalıştır). Şunları kodla oluşturur:
   - URP ayar dosyaları,
   - `Resources/GameConfig.asset` (sunucu adresleri),
   - UI Toolkit paneli ve teması,
   - malzemeler (su, gövde, yelken, partikül, arazi, gökyüzü),
   - **Boot, Menu, Lobby, Race** sahneleri ve build listesi,
   - WebGL (Brotli + Decompression Fallback), Android (IL2CPP, ARM64) ayarları.
4. Konsolda derleme hatası varsa hepsini kopyalayıp bana gönder. Ya da Unity'yi komut satırından çalıştırmama izin ver, kendim derleyip düzelteyim:
   ```
   "C:\Program Files\Unity\Hub\Editor\<sürüm>\Editor\Unity.exe" -batchmode -quit -projectPath unity/OptiRegata -executeMethod OptiRegata.EditorTools.ProjectSetup.RunBatch -logFile -
   ```

## Editörde oynama (yerel sunucuyla)

1. Depo kökünde `npm start` (sunucu `http://localhost:3000`).
2. Tarayıcıda `http://localhost:3000` → **Parkur hazırla, oda aç** → 6 haneli kodu not et.
3. Unity'de `Assets/_Project/Scenes/Boot.unity` sahnesini aç → **Play** → **Kodla katıl** → kod + ad.
   - Editör `ws://localhost:3000/ws` adresine bağlanır (`GameConfig.editorUrl`).
4. Tarayıcıdaki hakem panelinden start ver.

**Kontroller:**

| Cihaz | Dümen | Tiramola / kavança | Ceza dönüşü | Protesto | Kamera |
|---|---|---|---|---|---|
| Klavye | ←/→ ya da A/D | Boşluk/W | C | X | V (takip / taktik / serbest) |
| Telefon | ekranın sol / sağ yarısına basılı tut | ortadaki düğme | düğme | düğme | düğme |
| Gamepad | sol çubuk | A | B | Y | sağ omuz |

Yakınlaştırma: fare tekerleği ya da iki parmak.

## Klasörler

```
unity/OptiRegata/Assets/_Project/
  Scripts/Core/     Unity'siz saf C#: protokol, snapshot tamponu, Gerstner dalgası, girdi kuralları, parkur
  Scripts/Net/      NetClient (NativeWebSocket, yeniden bağlanma, ping), RoomSession (oturum, olaylar)
  Scripts/App/      GameConfig, ayarlar (kalite, ses), sahne yükleyici, Boot
  Scripts/UI/       UI Toolkit ekranları: menü, katıl, ayarlar, lobi, mini harita, rüzgâr göstergesi
  Scripts/Water/    WaterSurface (kamerayı izleyen ızgara, shader verisi)
  Scripts/Boat/     BoatBuilder (kodla Optimist modeli), BoatView (ara değer, yatma, yelken), BoatFx
  Scripts/Race/     RaceScene, CourseView, RaceHud, BoatInput, RaceAudio
  Scripts/Camera/   CameraRig (Cinemachine 3: takip, taktik, serbest)
  Scripts/Venue/    VenueLoader (arazi, kıyı, ev ve ağaç, yerin ışığı)
  Shaders/          Water.shader (Gerstner, puflar, köpük), VertexColorLit.shader
  Editor/           ProjectSetup (kurulum), BuildTools (derleme menüsü)
  Resources/        GameConfig, UI teması, yazı tipleri, malzemeler, Venues/<id> arazi verisi
unity/CoreTests/    Scripts/Core için xUnit testleri: dotnet test unity/CoreTests
```

## Testler

```bash
dotnet test unity/CoreTests     # protokol, ara değer, saat hizalama, dalga, girdi, parkur (20 test)
npm test                        # sunucu ve simülasyon (Node)
```

## Derleme ve yayın

Unity menüsü **OptiRegata**:
- **Build WebGL:** `unity/OptiRegata/Builds/WebGL` klasörüne derler ve **`client/play/`** klasörüne kopyalar.
  - Node sunucusu bunu `https://games.ilcebay.com/yelken/play/` adresinden sunar.
  - Hakem panelinde "3D oyun bağlantısı" kendiliğinden görünür, örneğin `…/yelken/play/?oda=123456`.
  - Bağlantı oyunu açar ve kodu doldurur.
- **Build Android (APK):** `Builds/Android/OptiRegata.apk`. Sunucu adresi `GameConfig.serverUrl` (varsayılan `wss://games.ilcebay.com/yelken/ws`).
- **Build Windows / Build Mac:** `Builds/Windows`, `Builds/Mac`.

WebGL çıktısı büyük olduğu için (onlarca MB) `client/play/` git'e girmez (`.gitignore`). Yayına iki yolla konur:
1. **Elle:** derle, sonra `client/play/` klasörünü sunucuya yükle. Hostinger Node.js Web App'te dağıtım GitHub'dan yapıldığı için dosya yöneticisiyle yüklenen klasör bir sonraki dağıtımda silinir.
   - Kalıcı çözüm: derlemeyi ayrı bir statik alana koy, örneğin `public_html/play`, ve hakem paneline o adresi ver.
   - Ya da 2. yolu kullan.
2. **GitHub Actions ile derleme:** GameCI (`game-ci/unity-builder`) bir Unity lisansıyla WebGL derler. Çıktıyı ya bir dala (ör. `webgl-build`) koyarak dağıtıma ekler ya da doğrudan sunucuya yükler. Unity lisans anahtarı GitHub Secrets'a girilmeli; kurulumu istersen ayrıca yaparım.

## Notlar

- **Su:** HDRP su sistemi WebGL ve telefonda çalışmadığı için kendi URP shader'ımız kullanılıyor. Shader'da şunlar var:
  - Gerstner dalgaları: 4 bileşen; ana bileşen sunucudaki dalga yüksekliği ve yönünden gelir.
  - Rüzgârla yoğunlaşan dalgacıklar.
  - **Puflar:** suyun hamle olan yeri koyu ve pürüzlü, boşluk olan yeri açık ve düz görünür.
  - Kıyıya yakın turkuaz renk.
  - Fresnel, gökyüzü yansıması, güneş parlaması ve köpük.
- **Kalite (Düşük, Orta, Yüksek):** ızgara çözünürlüğü, dalga bileşeni sayısı, gölgeler, partiküller, arazi ayrıntısı ve kare hızı hedefi değişir. Telefonda varsayılan Düşük'tür (30 fps hedefi).
- **Arazi verisi** `tools/venue-builder` ile üretildi (bkz. [README](../tools/venue-builder/README.md)). Kıyı poligonu sunucudakiyle aynıdır; teknelerin karaya girmesini sunucu engeller.
- **Unity lisansı:** Unity Personal, yıllık geliri belirli bir eşiğin altındaki kişi ve kurumlar için ücretsizdir. Güncel koşulları unity.com'dan kontrol et.
