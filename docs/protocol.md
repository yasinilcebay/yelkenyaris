# Opti Regata WebSocket protokolü (sürüm 1)

Sunucu (`server/`) ile istemciler arasındaki mesajlar: tarayıcı (`client/`: hakem paneli, editör, 2D oyun) ve Unity 3D oyunu (`unity/`). Kaynak kod: [shared/protocol.js](../shared/protocol.js), [server/app.js](../server/app.js), [server/room.js](../server/room.js).

## Genel

- **Adres:** `wss://<alan>/<BASE_PATH>/ws`. Örnekler:
  - `wss://games.ilcebay.com/yelken/ws`
  - yerelde `ws://localhost:3000/ws`
- **Biçim:** her mesaj tek bir JSON nesnesi. Tip alanı `type`.
- **Sürüm:**
  - Bağlanınca sunucu `hello` gönderir; içindeki `v` protokol sürümüdür.
  - İstemci mesajlarına `"v": 1` ekleyebilir (Unity her mesajda ekler). Sürüm uyuşmazsa sunucu `error` döner, `code: "version"`.
- **Simülasyon:**
  - Yalnızca sunucuda koşar: 60 Hz, sabit adım.
  - İstemciler yalnızca girdi gönderir ve gelen durumu çizer.
- **Snapshot:** saniyede **15** (`hello.snapHz`).
- **Sınırlar:** odada en fazla 10 öğrenci. Mesaj boyutu ≤ 64 KB, bağlantı başına saniyede ≤ 120 mesaj.
- **Kopma tespiti:** sunucu 20 sn'de bir WebSocket ping atar. Cevap vermeyen bağlantı kapatılır.

### Koordinatlar

| | Sunucu (sim) | Unity |
|---|---|---|
| Birim | metre | metre |
| Doğu | +x | +X |
| Kuzey | −y (y güneye doğru artar) | +Z |
| Dönüşüm | | `unityX = x`, `unityZ = -y` |
| Yön (hdg, rüzgâr, dalga) | derece, 0 = kuzey, saat yönünde artar; `bvec(b) = (sin b, −cos b)` | `rotation.y = hdg` (Unity'de Y ekseni etrafında saat yönü pozitif) |
| Rüzgâr ve dalga yönü | **geldiği** yön | aynı |
| Orijin (0,0) | yarış yerinin `center` noktası (enlem, boylam) | aynı |

Hızlar m/sn; 1 knot = 0,514444 m/sn.

---

## İstemci → sunucu

### `create`: hakem oda açar
```json
{ "type": "create", "course": "<parkur kodu>", "fleet": 10 }
```
`course`: tarayıcı editörünün `encodeCourse()` çıktısı. `fleet`: toplam tekne (1–20); öğrenciler bu sayıdan azsa boşlukları botlar doldurur.

### `refJoin`: hakem yeniden bağlanır
```json
{ "type": "refJoin", "code": "414648", "token": "7df1…" }
```

### `join`: oyuncu katılır ya da geri döner
```json
{ "type": "join", "code": "414648", "name": "Ayşe", "token": "c4df…", "client": "unity", "v": 1 }
```
- `token` isteğe bağlıdır. Daha önce `joined` ile alınan değer gönderilirse oyuncu aynı tekneye döner.
- Token yoksa ve bağlantısı kopmuş, aynı adlı (büyük/küçük harf duyarsız) bir oyuncu varsa onun yerine geçilir.
- `client` alanı `"unity"` ya da `"web"` (varsayılan) olabilir.

### `input`: oyuncunun tek yaptığı
```json
{ "type": "input", "rud": -1 }
{ "type": "input", "turn": true }
{ "type": "input", "penalty": true }
{ "type": "input", "protest": true }
```
| Alan | Anlamı |
|---|---|
| `rud` | Dümen: −1 sola, 0 orta, 1 sağa. Değer, yenisi gelene kadar geçerli kalır. Yalnızca değişince gönder. |
| `turn` | Tek seferlik tiramola ya da kavança. Sunucu açıya göre hangisi olduğuna kendisi karar verir. |
| `penalty` | Borçlu olunan ceza dönüşünü başlat: 720°, kural 31 için 360°. |
| `protest` | Kendisine yol verilmeyen son olayı protesto et. |

Alanlar tek bir mesajda birleştirilebilir.

### `ref`: hakem komutları (yalnızca hakem bağlantısından)
```json
{ "type": "ref", "action": "start" }
{ "type": "ref", "action": "setCond", "cond": { "windFrom": 60, "tws": 14, "waveH": 0.8 } }
```
| action | Ek alanlar | Ne zaman |
|---|---|---|
| `start` | | lobide ya da sonuçlardan sonra: start sayımı başlar |
| `postpone` | | sayım sırasında: erteleme (AP) |
| `resume` | | ertelenmişken: yeni tam sayım |
| `recall` | | starttan sonra: genel geri çağırma |
| `finish` | | yarışı bitir, sonuçlar |
| `lobby` | | sonuçlardan lobiye dön |
| `setCond` | `cond`: `windFrom` 0–359, `tws` 3–25, `shiftAmp` 0–30, `shiftPeriod` 20–400, `gust` 0–10, `waveH` 0–2, `waveFrom` 0–359 | her zaman, yarış sırasında da; değerler yumuşakça geçer |
| `setFleet` | `fleet` 1–20 | yarış dışında |
| `setProtest` | `mode`: `"ref"` hakem karar verir, `"auto"` sistem karar verir, `"off"` kurallar ve protesto kapalı | her zaman, yarış sırasında da |
| `setCourse` | `course`: parkur kodu | yarış dışında |
| `decide` | `id`, `verdict`: `"dsq"` ya da `"rejected"` | protestolu olaylar |
| `close` | | odayı kapatır |

### `practice` ve `practiceRestart`: tek başına antrenman
```json
{ "type": "practice", "name": "Ayşe", "venue": "riva", "bots": 5, "level": 1, "countdown": 30, "client": "unity", "v": 1 }
{ "type": "practiceRestart" }
```
- `practice` mesajıyla sunucu bu oyuncuya özel, hakemsiz bir oda açar ve sayımı hemen başlatır.
  - `venue`: yer kimliği; liste `hello.venues` içinde.
  - `bots`: 0–9.
  - `level`: 0 kolay, 1 orta, 2 zor.
- Yanıt olarak `joined` (`"practice": true`), ardından `race` ve `snap` mesajları gelir. Protestolara sistem karar verir.
- `practiceRestart` yarış bittikten sonra yeni bir yarış başlatır.

### `leave` ve `ping`
```json
{ "type": "leave" }
{ "type": "ping", "c": 123.4 }
```
`leave` odadan ayrılır. `ping` mesajındaki `c` aynen `pong` olarak döner; gidiş-dönüş süresini ölçmek için kullanılır.

---

## Sunucu → istemci

### `hello`: bağlantı açılınca
```json
{ "type": "hello", "v": 1, "snapHz": 15, "maxPlayers": 10, "venues": [{ "id": "mudanya", "name": "Mudanya", "region": "Bursa, Türkiye" }] }
```

### `created`: hakeme (oda açılınca ya da `refJoin` sonrası `"rejoin": true` ile)
```json
{ "type": "created", "code": "414648", "token": "7df1…", "link": "https://games.ilcebay.com/yelken/?oda=414648", "qr": "<svg …>" }
```

### `joined`: oyuncuya
```json
{ "type": "joined", "code": "414648", "pid": 1, "token": "c4df…", "name": "Ayşe", "color": "#ff3d7f" }
```
`token` cihazda saklanır; kopunca `join` ile birlikte gönderilir. `name` farklı dönebilir: aynı adda biri varsa sonuna sayı eklenir.

### `room`: oda durumu (değiştikçe herkese)
```json
{
  "type": "room", "code": "414648", "phase": "lobby", "fleet": 10, "raceNo": 0,
  "link": "https://games.ilcebay.com/yelken/?oda=414648",
  "course": "WzEsODU3…",
  "courseData": {
    "marks": [{ "x": 141, "y": -141, "side": 1 }, { "x": 28, "y": -198, "side": 1 }, { "x": -64, "y": -106, "side": 1 }],
    "route": [0, 1, 2],
    "start": { "pin": [-32, -32], "committee": [32, 32] },
    "finish": { "a": [54, 31], "b": [96, 31] },
    "venue": "mudanya", "countdown": 60, "speed": 1.5, "helpers": true, "rules": true
  },
  "venue": { "id": "mudanya", "name": "Mudanya", "region": "Bursa, Türkiye", "center": [40.4, 28.88], "note": "…",
             "land": [[[8444, 4865], [7494, 4710], [5476, 4854], "…"]] },
  "cond": { "windFrom": 45, "tws": 12, "shiftAmp": 6, "shiftPeriod": 120, "gust": 4, "waveH": 0.4, "waveFrom": 45 },
  "maxPlayers": 10, "refOnline": true, "postponed": false, "racePhase": null,
  "players": [{ "pid": 1, "name": "Ayşe", "online": true, "color": "#ff3d7f", "boatId": null, "client": "unity" }]
}
```
- **`phase`:** `lobby` | `running` | `results`.
- **`racePhase`:** `pre` (start öncesi) | `race` | `null`.
- **`protest`:** `ref` (protestolara hakem karar verir) | `auto` (sistem) | `off` (kapalı).
- **`practice`:** `true` ise tek oyunculu antrenman odası (hakem yok).
- **Şamandıra tarafı (`side`):** 1 iskelede bırak (sola dönülür), −1 sancakta bırak.
- **`route`:** `marks` dizisindeki sıra numaraları.
- **`venue.land`:** kara poligonları, oyun metresinde `[x, y]` çiftleri.
- **`course`:** aynı parkurun kodlanmış hâli (tarayıcı için). Unity `courseData` alanını kullanır.

### `cond`: hakem koşulları değiştirdi (hedef değerler)
```json
{ "type": "cond", "cond": { "windFrom": 45, "tws": 14, "shiftAmp": 6, "shiftPeriod": 120, "gust": 4, "waveH": 0.4, "waveFrom": 45 } }
```
Rüzgâr ve dalga bu değerlere birkaç saniyede yumuşakça geçer. Anlık değer snapshot'taki `env` alanındadır.

### `race`: yarış başladı (tekne listesi)
```json
{
  "type": "race", "course": "…", "courseData": { "…": "room ile aynı" },
  "boats": [
    { "id": 0, "name": "Deniz", "color": "#ff6b1a", "sailNo": "TUR 538", "human": false, "pid": null, "skill": 0.94 },
    { "id": 1, "name": "Ayşe", "color": "#ff3d7f", "sailNo": "TUR 2", "human": true, "pid": 1, "skill": 1 }
  ]
}
```
Kendi teknen: `pid` değeri `joined.pid` ile eşleşen tekne. Başlangıç öncesinde katılan oyuncu bir botun yerine geçer; bu durumda `race` mesajı yeniden gönderilir.

### `snap`: anlık durum (saniyede 15)
```json
{
  "type": "snap", "t": 12.35, "ph": "pre", "gun": 60,
  "env": [45.21, 14, 0.4, 45],
  "puffs": [[101.6, 233.5, 39.3, -0.231, 1], [321.8, -241.6, 48.3, 0.326, 1]],
  "b": [[0, -53.18, 21.18, 310, 1.2, -95.2, 45.3, 13.8, 1, 0, 0, 0, 0, 0, 0, 0.3, 0, 8.4]],
  "o": [1, 0]
}
```
- **`t`:** sunucunun oyun zamanı (sn; oyun hızı çarpanı uygulanmış).
- **`ph`:** `pre` | `race`.
- **`gun`:** start anı (oyun zamanı). Ertelemede `null`.
- **`env`:** sırasıyla temel rüzgâr yönü (°), rüzgâr şiddeti (kn), dalga yüksekliği (m), dalga yönü (°).
- **`puffs`:** her biri `[x, y, yarıçap (m), şiddet, görünürlük 0–1]`. Şiddet > 0 hamle (daha çok rüzgâr), < 0 boşluk.
- **`o`:** sıralamaya göre tekne id'leri.

**`b` dizisinin alanları:**

| # | Alan | Açıklama |
|---|---|---|
| 0 | id | tekne id |
| 1, 2 | x, y | konum (m) |
| 3 | hdg | pruva yönü (°) |
| 4 | spd | hız (m/sn) |
| 5 | twa | gerçek rüzgâr açısı (°, −180…180): **> 0 iskele kontra**, < 0 sancak kontra |
| 6, 7 | wd, ws | teknenin yerindeki rüzgâr yönü (°) ve şiddeti (kn) |
| 8 | shadow | rüzgâr gölgesi çarpanı (1 = gölge yok, en az 0,75) |
| 9 | flags | bit alanı: 1 start aldı, 2 erken çıkış (OCS), 4 bitirdi, 8 otomatik pilot (oyuncunun bağlantısı yok), 16 DSQ, 32 ceza borçlu |
| 10 | leg | tamamlanan şamandıra sayısı (sıradaki: `route[leg]`) |
| 11 | stage | şamandıra dönüş aşaması (0/1) |
| 12 | finT | bitiş süresi (sn, starttan itibaren) |
| 13 | autoDir | otomatik dönüş yönü (−1/1, yoksa 0) |
| 14 | autoRem | otomatik dönüşte kalan açı (°) |
| 15 | rud | dümen (−1…1) |
| 16 | autoKind | 0 yok, 1 tiramola, 2 kavança, 3 ceza dönüşü |
| 17 | heel | **görsel yatma açısı** (°, ±25; > 0 sancak tarafı aşağı). Yalnızca çizim içindir. |

Yeni alanlar her zaman sona eklenir; istemciler bilmediği fazladan alanları yok saymalıdır.

### `ev`: olaylar
```json
{ "type": "ev", "list": [["start", 1, {}], ["rounded", 1, { "mark": 0 }]] }
```
Her olay `[tip, tekneId | null, ekBilgi]` biçimindedir.

| Tip | Ek bilgi | Anlamı |
|---|---|---|
| `gun` | | start (tekneId null) |
| `ocs` | | silahta hattın üstünde: erken çıkış |
| `ocsClear` | | hattın altına döndü, artık start edebilir |
| `start` | | start aldı |
| `recross` | | hattı ucundan dolandı: yeniden OCS |
| `rounded` | `mark` | şamandırayı döndü |
| `wrongSide` | `mark` | yanlış taraftan geçti |
| `finish` | `place` | bitirdi |
| `incident` | `inc`, `rule`, `other`, `text` | kural ihlali (tekneId = ihlal eden, `other` = hakkı yenen) |
| `protest` | `inc`, `from` | protesto edildi (tekneId = ihlal eden) |
| `penaltyStart` | `inc` | ceza dönüşüne başladı |
| `penaltyDone` | `inc` | ceza dönüşü bitti |
| `hearing` | `inc` | olay hakeme düştü |
| `decision` | `inc`, `verdict` | hakem kararı: `dsq` ya da `rejected` |
| `postpone` | | erteleme (AP) |
| `sequence` | | yeni start sayımı |
| `recall` | | genel geri çağırma |
| `rulesMode` | `mode` | hakem protesto modunu değiştirdi |

### `inc`: olay listesi (değiştikçe)
```json
{ "type": "inc", "list": [{ "id": 1, "t": 41.2, "rule": "10", "by": 3, "other": 1, "mark": null, "turns": 2,
  "status": "open", "protest": false, "protestBy": null, "deadline": 71.2 }] }
```
`status` şu değerlerden biridir: `open`, `penalty`, `hearing`, `dsq`, `rejected`, `expired`, `void`.

### `results`: sonuçlar
```json
{ "type": "results", "done": true, "list": [
  { "id": 1, "name": "Ayşe", "color": "#ff3d7f", "human": true, "pid": 1, "sailNo": "TUR 2", "fin": true, "finT": 512.4, "code": "" },
  { "id": 0, "name": "Deniz", "color": "#ff6b1a", "human": false, "pid": null, "sailNo": "TUR 538", "fin": false, "finT": 0, "code": "DNF" } ] }
```
Liste sıralıdır. `code` alanı şunlardan biri olabilir:
- `""`: bitirdi,
- `DNF`: bitiremedi,
- `DNS`: start etmedi,
- `OCS`: erken çıkış,
- `DSQ`: diskalifiye.

### `pong`, `error`, `closed`
```json
{ "type": "pong", "c": 123.4 }
{ "type": "error", "code": "noRoom", "msg": "Bu kodla açık bir oda yok. Kodu kontrol et." }
{ "type": "closed", "msg": "Hakem odayı kapattı." }
```
Hata kodları:
- `noRoom`: oda yok,
- `join`: dolu ya da ad eksik,
- `replaced`: aynı oyuncuyla başka cihaz bağlandı,
- `version`: sürüm uyumsuz,
- `ref`: hakem komutu reddedildi,
- `bad`: diğer.

---

## Tipik akış (oyuncu)

1. Bağlan → `hello`.
2. `join` (kod, ad, varsa token, `client: "unity"`) → `joined` + `room` (+ yarış sürüyorsa `race`, `snap`, `inc`).
3. Hakem start verince → `race`, ardından saniyede 15 `snap` ve ara sıra `ev`.
4. Girdi değişince → `input`.
5. Bitişte → `results`. Hakem yeni yarışa geçince → `room` (`phase: "lobby"`) ya da doğrudan yeni bir `race`.
6. Bağlantı koparsa aynı `join` mesajını token ile yeniden gönder.
