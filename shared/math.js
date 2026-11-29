// Ortak matematik yardımcıları. Koordinatlar metre, y aşağı doğru artar.
// Yön (bearing) 0 = kuzey, saat yönünde artar.
export const D2R = Math.PI / 180;
export const KN = 0.514444;      // 1 knot = 0.514444 m/s
export const UP = 45;            // ölü bölge yarı açısı (derece)
export const DT = 1 / 60;        // sabit simülasyon adımı (sn)
export const HULL = 2.31;        // Optimist tekne boyu (m)

export function norm180(a) { a = ((a + 180) % 360 + 360) % 360; return a - 180; }
export function norm360(a) { return ((a % 360) + 360) % 360; }
export function bvec(b) { return { x: Math.sin(b * D2R), y: -Math.cos(b * D2R) }; }
export function bearing(dx, dy) { return norm360(Math.atan2(dx, -dy) / D2R); }
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
export function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
export function rightOf(v) { return { x: -v.y, y: v.x }; }
export function unit(v) { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; }
export function cross(a, b) { return a.x * b.y - a.y * b.x; }
export function segCross(a, b, p, q) {
  const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: q.x - p.x, y: q.y - p.y };
  const den = cross(r, s); if (Math.abs(den) < 1e-9) return false;
  const ap = { x: p.x - a.x, y: p.y - a.y };
  const t = cross(ap, s) / den, u = cross(ap, r) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// Bir değeri hedefe en fazla `step` kadar yaklaştırır.
export function approach(cur, target, step) {
  const d = target - cur;
  return Math.abs(d) <= step ? target : cur + Math.sign(d) * step;
}
// Açıyı hedefe en kısa yoldan, en fazla `step` derece yaklaştırır.
export function approachAngle(cur, target, step) {
  const d = norm180(target - cur);
  return Math.abs(d) <= step ? target : cur + Math.sign(d) * step;
}
// Nokta poligonun içinde mi (ışın atma). poly: [{x,y}, ...]
export function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
