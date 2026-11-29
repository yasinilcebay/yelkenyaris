# Opti Regata: proje kuralları

Optimist yarış antrenmanı. Node.js sunucusu (Express + ws) yarışı koşturur; tarayıcı (hakem paneli, editör, 2D oyun) ve Unity (3D oyun) istemcileri çizer. Yanıtlar ve arayüz metinleri **Türkçe**.

- `legacy/index.html`: orijinal oyun, **değiştirme**. `test/legacy-parity.test.js` yeni simülasyonun buna bit düzeyinde eşit olduğunu doğrular.
- `shared/`: sunucu ve tarayıcıda ortak simülasyon (DOM yok). Fizik yalnızca burada.
- `server/`: odalar, hakem komutları, 15 Hz snapshot. Giriş dosyası `server/index.js` içinde **üst düzey `await` kullanma**; Hostinger LiteSpeed onu `require()` ile yükler.
- `client/`: tarayıcı istemcisi (derleme yok, ES modülleri, `../shared/` göreli içe aktarma).
- Yeni yarış yeri: yalnızca `shared/data/venues.js`; `npm test` suda kaldığını doğrular. Unity arazisi için `node tools/venue-builder/index.js <id>`.
- Protokol: `docs/protocol.md`. Snapshot dizisine yeni alan yalnızca **sona** eklenir.
- Testler: `npm test` (Node) ve `dotnet test unity/CoreTests` (Unity çekirdeği).

## Unity istemcisi

- Unity istemcisi **fizik hesaplamaz**; sunucudan gelen snapshot'ları 100 ms geriden ara değerle çizer. Kendi teknede yalnızca görsel tahmin vardır (`VisualPredictor`). Protokol: `docs/protocol.md`.
- Proje: `unity/OptiRegata` (Unity 6 LTS, URP). Sahneler, URP ayarları, malzemeler ve PanelSettings elle değil **OptiRegata → Projeyi kur** (`Editor/ProjectSetup.cs`) ile üretilir.
- Klasörler: `Assets/_Project/{Scripts/{Core,Net,App,UI,Water,Boat,Race,Camera,Venue},Shaders,Editor,Resources}`. Shaders ve Resources dışındaki asset türleri (Materials, Prefabs, Scenes, Art) Projeyi kur ile ya da ileride elle eklenir.
- `Scripts/Core` UnityEngine kullanmaz (`noEngineReferences`); burada C# 9 ile yaz ve `unity/CoreTests`'e test ekle.
- Hedefler WebGL, Android ve masaüstü. Telefonda 30 fps altına düşmeyecek şekilde düşük poligon ve basit shader'lar kullan; kalite ayarı `AppSettings.Quality`.
- Arayüz UI Toolkit ile kodla kurulur (`Ui` yardımcıları, `Resources/UI/Theme.uss`). Arayüz metinleri Türkçe.
- MonoBehaviour sınıfları kendi adını taşıyan dosyada olmalı.
- Runtime'da `Shader.Find` kullanma (derlemede shader budanır). Malzemeleri `Resources/Materials`'tan yükle.
