// Yarış yeri arazi verisi (Unity için). Bir kez çalıştırılır; oyun sırasında internete bağlanılmaz.
//   node tools/venue-builder/index.js            → tüm yerler
//   node tools/venue-builder/index.js mudanya    → tek yer
// Çıktı: unity/OptiRegata/Assets/_Project/Resources/Venues/<id>/{height.bytes, meta.json, coast.json}
//
// Yükseklik: Mapzen/AWS "Terrain Tiles" (Terrarium PNG, AWS Open Data; SRTM, GMTED2010, ETOPO1 vb. kaynakların birleşimi).
// Kıyı: shared/data/venues.js'teki poligonlar (© OpenStreetMap katkıcıları, ODbL). Sunucu da aynı poligonu kullanır;
// arazi bu kıyıya zorlanır: poligon içi karada (≥ 0,8 m), dışı suda (≤ -3 m) kalır.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { VENUES } from '../../shared/data/venues.js';
import { venueLand, onLand } from '../../shared/geo.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'unity', 'OptiRegata', 'Assets', '_Project', 'Resources', 'Venues');
const CACHE = path.join(path.dirname(fileURLToPath(import.meta.url)), '.cache');
const SIZE = 257, EXTENT = 6000, ZOOM = 13;
const TILE_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

// Yerin ışık önayarı (Unity VenueLoader.ApplyLighting)
const LIGHT = { mudanya: 'afternoon', riva: 'mountain', miami: 'tropical', mardelplata: 'grey', braassemermeer: 'grey' };

const tileCache = new Map();
async function tile(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (tileCache.has(key)) return tileCache.get(key);
  const file = path.join(CACHE, `${z}_${x}_${y}.png`);
  let buf;
  if (fs.existsSync(file)) buf = fs.readFileSync(file);
  else {
    const res = await fetch(TILE_URL(z, x, y));
    if (!res.ok) throw new Error(`karo indirilemedi ${key}: HTTP ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
    fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(file, buf);
  }
  const png = PNG.sync.read(buf);
  tileCache.set(key, png);
  return png;
}
// Terrarium: yükseklik = (R·256 + G + B/256) − 32768
function px(png, x, y) {
  x = Math.max(0, Math.min(255, x)); y = Math.max(0, Math.min(255, y));
  const i = (y * 256 + x) * 4, d = png.data;
  return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768;
}
async function elevation(lat, lon) {
  const n = 2 ** ZOOM;
  const fx = (lon + 180) / 360 * n, latR = lat * Math.PI / 180;
  const fy = (1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2 * n;
  const tx = Math.floor(fx), ty = Math.floor(fy), u = (fx - tx) * 256 - 0.5, v = (fy - ty) * 256 - 0.5;
  const png = await tile(ZOOM, tx, ty);
  const x0 = Math.floor(u), y0 = Math.floor(v), ax = u - x0, ay = v - y0;
  // karo kenarında komşu karoya geçmek yerine kenar pikselini kullan (≤ 1 piksel hata)
  return (px(png, x0, y0) * (1 - ax) + px(png, x0 + 1, y0) * ax) * (1 - ay) + (px(png, x0, y0 + 1) * (1 - ax) + px(png, x0 + 1, y0 + 1) * ax) * ay;
}

async function build(v) {
  const land = venueLand(v.id);
  const [lat0, lon0] = v.center, k = Math.cos(lat0 * Math.PI / 180);
  const toLatLon = (x, y) => [lat0 - y / 110574, lon0 + x / (111320 * k)];
  const water = await elevation(lat0, lon0);              // yarış alanı merkezi suda: su seviyesi (göller için önemli)
  const waterLevel = Math.abs(water) < 3 ? 0 : water;
  const h = new Float32Array(SIZE * SIZE);
  for (let r = 0; r < SIZE; r++) {                          // satır 0 = kuzey
    for (let c = 0; c < SIZE; c++) {
      const x = -EXTENT / 2 + c * EXTENT / (SIZE - 1), y = -EXTENT / 2 + r * EXTENT / (SIZE - 1);
      const [lat, lon] = toLatLon(x, y);
      let e = (await elevation(lat, lon)) - waterLevel;
      if (onLand(land, { x, y })) e = Math.max(e, 0.8);
      else e = Math.min(e, -3);
      h[r * SIZE + c] = e;
    }
  }
  let min = Infinity, max = -Infinity;
  for (const e of h) { min = Math.min(min, e); max = Math.max(max, e); }
  min = Math.floor(min) - 1; max = Math.ceil(Math.max(max, 10)) + 1;
  const raw = Buffer.alloc(SIZE * SIZE * 2);
  for (let i = 0; i < h.length; i++) raw.writeUInt16LE(Math.round((h[i] - min) / (max - min) * 65535), i * 2);
  const dir = path.join(OUT, v.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'height.bytes'), raw);
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({
    id: v.id, name: v.name, size: SIZE, extent: EXTENT, min, max, center: v.center, waterLevel: Math.round(waterLevel * 10) / 10,
    light: LIGHT[v.id] || 'bright', source: 'Mapzen/AWS Terrain Tiles (terrarium z' + ZOOM + '); kıyı: © OpenStreetMap katkıcıları (ODbL)'
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'coast.json'), JSON.stringify(land.map(L => L.pts.map(p => [Math.round(p.x), Math.round(p.y)]))));
  return { id: v.id, min, max, waterLevel };
}

const only = process.argv.slice(2);
for (const v of VENUES) {
  if (only.length && !only.includes(v.id)) continue;
  try { const r = await build(v); console.log(`${r.id}: ${r.min}…${r.max} m (su seviyesi ${r.waterLevel.toFixed(1)} m)`); }
  catch (e) { console.error(`${v.id}: HATA ${e.message}`); process.exitCode = 1; }
}
