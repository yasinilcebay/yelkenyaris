// Tek bir teknenin fiziği. Sunucu (Race) ve istemci (kendi teknesinin tahmini) aynı kodu kullanır.
import { UP, bvec, clamp, norm180, norm360 } from './math.js';
import { polar, hullSpeed } from './polar.js';

// Otomatik tiramola (|TWA| < 90) ya da kavança.
export function startTurn(b) {
  const twa = b.twa, s = twa >= 0 ? 1 : -1;
  if (Math.abs(twa) < 90) b.auto = { dir: -s, rem: Math.abs(twa) + Math.max(Math.abs(twa), UP), kind: 'tack' };
  else b.auto = { dir: s, rem: 2 * (180 - Math.abs(twa)), kind: 'gybe' };
}

// Ceza dönüşü: turns = 1 (360°) ya da 2 (720°). Önce rüzgâraltına (boşa) dönülür.
export function startPenalty(b, turns, inc) {
  b.auto = { dir: b.twa >= 0 ? 1 : -1, rem: 360 * turns, kind: 'pen', pen: true, inc };
}

// Oyuncu girdisini tekneye uygular. Ceza dönüşü dümenle iptal edilemez.
export function applyHumanInput(b, inp) {
  if (inp.rud) { b.rud = inp.rud; if (!(b.auto && b.auto.pen)) b.auto = null; } else b.rud = 0;
  if (inp.turn) { inp.turn = false; if (!b.auto) startTurn(b); }
}

// Görsel yatma açısı (derece, yalnızca çizim için; fiziği etkilemez).
// Pozitif = sancak tarafı aşağı (rüzgâr soldan, iskele kontra). Optimist için 0–25°.
// Yanal kuvvet orsada en büyük, pupada en küçük; rüzgâr şiddetinin karesiyle artar; ölü bölgede yelken boşalır.
export function heelOf(b) {
  const a = Math.abs(b.twa), side = b.twa >= 0 ? 1 : -1;
  if (a < 30) return 0;
  const lateral = a < 45 ? (a - 30) / 15 : a <= 100 ? 1 - (a - 45) / 110 : Math.max(0.08, 0.5 - (a - 100) / 160);
  const force = Math.min(1.6, (b.ws / 14) ** 2);
  return side * Math.min(25, 22 * lateral * force);
}

// Bir fizik adımı. dir/spd: teknenin bulunduğu yerdeki rüzgâr. wave: waveEffect() sonucu ya da null.
// Ceza dönüşü bu adımda bittiyse 'pen' döner.
export function stepBoat(b, dir, spd, dt, rud, wave) {
  b.wd = dir; b.ws = spd;
  const twa = norm180(b.hdg - dir); b.twa = twa;
  const r = b.auto ? b.auto.dir : rud;
  let rate = 16 + 34 * clamp(b.spd / 1.8, 0, 1);
  if (b.auto && b.auto.pen && rate < 30) rate = 30;
  const turn = r * rate * dt;
  b.hdg = norm360(b.hdg + turn);
  if (wave) b.hdg = norm360(b.hdg + wave.yaw * dt);
  let res = null;
  if (b.auto) {
    b.auto.rem -= Math.abs(turn);
    if (b.auto.rem <= 0) { if (b.auto.pen) { res = 'pen'; b.penInc = b.auto.inc; } b.auto = null; }
  }
  let tgt = b.fin ? polar(twa) * hullSpeed(spd) * 0.35 : polar(twa) * hullSpeed(spd) * b.skill * b.shadow;
  if (wave) tgt *= wave.f;
  const tau = tgt > b.spd ? 2.6 : 3.6;
  b.spd += (tgt - b.spd) * (1 - Math.exp(-dt / tau));
  b.spd *= 1 - 0.22 * Math.abs(r) * dt;
  const v = bvec(b.hdg);
  b.px = b.x; b.py = b.y; b.x += v.x * b.spd * dt; b.y += v.y * b.spd * dt;
  if (wave) { b.x += wave.dx * dt; b.y += wave.dy * dt; }
  return res;
}
