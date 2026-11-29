# venue-builder

Unity istemcisi için yarış yeri arazi verisi üretir. Yalnızca bir kez (ya da yeni bir yer eklenince) çalıştırılır; oyun sırasında internete bağlanılmaz.

```bash
cd tools/venue-builder && npm install && cd ../..
node tools/venue-builder/index.js            # tüm yerler
node tools/venue-builder/index.js mudanya    # tek yer
```

Çıktı `unity/OptiRegata/Assets/_Project/Resources/Venues/<id>/` klasörüne yazılır:

| Dosya | İçerik |
|---|---|
| `height.bytes` | 257 × 257 yükseklik haritası, 16-bit işaretsiz, little-endian. Satır 0 kuzeydir. Metre = değer / 65535 · (max − min) + min. Su seviyesi 0. |
| `meta.json` | `size`, `extent` (6000 m), `min`, `max`, `center` (enlem, boylam), `waterLevel`, `light` (ışık önayarı), `source` |
| `coast.json` | kara poligonları, oyun metresinde `[x, y]` (x doğu, y güney) |

Alan, yarış yerinin `center` noktası çevresinde 6 × 6 km'dir.

**Kıyıyla tutarlılık:** Arazi, `shared/data/venues.js` içindeki kıyı poligonuna zorlanır. Poligonun içi en az 0,8 m ile karada, dışı en fazla −3 m ile suda kalır. Sunucu tekneleri aynı poligonla karadan uzak tuttuğu için Unity'deki görüntü sunucunun gerçeğiyle örtüşür.

**Göller (Garda, Braassemermeer):** Yarış alanı merkezindeki yükseklik su seviyesi kabul edilir. Garda'da bu 61 m çıktı.

## Kaynaklar ve lisanslar

- **Kıyı çizgileri:** © OpenStreetMap katkıcıları, [ODbL](https://www.openstreetmap.org/copyright). Veri `natural=coastline` ve göl kıyısı olarak Overpass API ile alındı, ardından sadeleştirildi; ayrıntı [shared/data/venues.js](../../shared/data/venues.js) içinde.
- **Yükseklik:** [Mapzen/AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), Terrarium PNG, yakınlaştırma 13. Bu veri SRTM, GMTED2010, ETOPO1 ve ülke kaynaklarının birleşimidir. Atıf gereklilikleri: https://github.com/tilezen/joerd/blob/master/docs/attribution.md
- Oyunun "Hakkında" ekranında bu atıflar gösterilir.
