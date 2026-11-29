// Dalga modeli. Legacy oyunda yoktu, sonradan eklendi.
// Düzenli tek bir dalga dizisi düşünülür: yükseklik H (m), geldiği yön `from` (derece).
// Periyot ve dalga boyu yükseklikten türetilir (kısa göl/körfez dalgası yaklaşımı).
import { D2R, bvec, norm180, clamp } from './math.js';

export function waveInfo(h) {
  const T = 1.6 + 2.2 * h;                 // periyot (sn): 0,5 m → 2,7 sn
  const L = 9.81 * T * T / (2 * Math.PI);  // derin su dalga boyu (m)
  return { T, L, c: L / T };               // c: faz hızı (m/sn)
}

// (x, y) noktasında t anındaki dalga fazı (radyan). Tepe çizgileri faz = 0 olan yerlerdir.
export function wavePhase(h, from, x, y, t) {
  const { T, L } = waveInfo(h), d = bvec(from + 180);
  return 2 * Math.PI * ((x * d.x + y * d.y) / L - t / T);
}

// Dalgaların tekneye etkisi. Dalga yoksa null döner (fizik legacy ile birebir aynı kalır).
//   f   : hedef hız çarpanı (dalgaya karşı yavaşlar, arkadan dalgada sörf yapar)
//   yaw : baş savrulması (derece/sn); en çok dalgayı omuzluktan alırken olur
//   dx, dy: dalganın tekneyi ittiği sürüklenme (m/sn)
export function waveEffect(c, b, t) {
  const h = c.waveH || 0;
  if (h < 0.02) return null;
  const from = c.waveFrom || 0;
  const rel = norm180(b.hdg - from) * D2R;       // 0: dalgaya dik pruva (karşıdan)
  const head = Math.cos(rel), beam = Math.abs(Math.sin(rel));
  const ph = wavePhase(h, from, b.x, b.y, t);
  let f = 1 - 0.28 * h * Math.max(0, head) - 0.07 * h * beam;
  if (head < -0.3) f += 0.14 * h * (-head) * Math.max(0, Math.sin(ph));
  f = clamp(f, 0.5, 1.15);
  const yaw = 11 * h * Math.sin(2 * rel) * Math.cos(ph);
  const d = bvec(from + 180), drift = 0.06 * h;
  return { f, yaw, dx: d.x * drift, dy: d.y * drift };
}
