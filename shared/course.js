// Parkur: şablonlar, varsayılanlar, paylaşım kodu ve doğrulama.
import { bvec, rightOf, clamp, dist, norm360 } from './math.js';
import { DEFAULT_VENUE, getVenue, venueLand, onLand } from './geo.js';

export const WIND_NAMES = ['Yıldız', 'Poyraz', 'Gündoğusu', 'Keşişleme', 'Kıble', 'Lodos', 'Günbatısı', 'Karayel'];
export const COMPASS = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
export function windName(d) { return WIND_NAMES[Math.round(norm360(d) / 45) % 8]; }
export function compassName(d) { return COMPASS[Math.round(norm360(d) / 45) % 8]; }

export const MAX_FLEET = 20;

export function coursePoints(c) { return [...c.marks, c.start.p, c.start.c, c.finish.a, c.finish.b]; }
export function courseBounds(c, pad) {
  const p = coursePoints(c); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const q of p) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
}

// Şablonlar rüzgâra göre kurulur (legacy ile aynı).
export function makePreset(type, windFrom, L) {
  const u = bvec(windFrom), r = rightOf(u);
  const P = (a, b) => ({ x: Math.round(a * u.x + b * r.x), y: Math.round(a * u.y + b * r.y) });
  let marks, route, start, finish;
  if (type === 'wl') {
    start = { p: P(0, -25), c: P(0, 65) };
    marks = [P(L, 0), P(45, -45)]; route = [0, 1, 0];
    finish = { a: P(L * 0.45, 25), b: P(L * 0.45, 85) };
  } else if (type === 'tri') {
    start = { p: P(0, -45), c: P(0, 45) };
    marks = [P(L, 0), P(L * 0.5, -L * 0.5), P(L * 0.12, -L * 0.12)]; route = [0, 1, 2, 0];
    finish = { a: P(L * 0.45, L * 0.12), b: P(L * 0.45, L * 0.42) };
  } else {
    start = { p: P(0, -45), c: P(0, 45) };
    marks = [P(L, 0), P(L * 0.8, -L * 0.6), P(L * 0.15, -L * 0.6)]; route = [0, 1, 2];
    finish = { a: P(L * 0.08, L * 0.3), b: P(L * 0.38, L * 0.3) };
  }
  return { marks: marks.map(m => ({ x: m.x, y: m.y, side: 1 })), route, start, finish };
}

// Yarış yerinin tipik koşullarını parkura uygular.
export function applyVenue(c, id) {
  const v = getVenue(id) || getVenue(DEFAULT_VENUE);
  c.venue = v.id;
  c.windFrom = v.wind.from; c.tws = v.wind.tws;
  c.shiftAmp = v.wind.shiftAmp; c.shiftPeriod = v.wind.shiftPeriod; c.gust = v.wind.gust;
  c.waveH = v.waves.h; c.waveFrom = v.waves.from;
  return c;
}

export function defaultCourse(venueId = DEFAULT_VENUE) {
  const c = {
    v: 1, seed: (Math.random() * 1e9) | 0, windFrom: 45, tws: 10, shiftAmp: 8, shiftPeriod: 90, gust: 5,
    bots: 5, level: 1, countdown: 60, speed: 1.5, helpers: true, leg: 200, preset: 'trap',
    fleet: 10, venue: null, waveH: 0, waveFrom: 45, rules: true, protest: 'ref'
  };
  applyVenue(c, venueId);
  Object.assign(c, makePreset('trap', c.windFrom, c.leg)); c.aligned = c.windFrom;
  return c;
}

export function cloneCourse(c) { return JSON.parse(JSON.stringify(c)); }

// ----- paylaşım kodu (legacy sürüm 1 ile geriye uyumlu, sona yeni alanlar eklendi) -----
function b64uEnc(s) {
  const bytes = new TextEncoder().encode(s); let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64uDec(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  const bin = atob(s), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
export function encodeCourse(c) {
  const r = Math.round;
  const lines = [c.start.p, c.start.c, c.finish.a, c.finish.b].flatMap(p => [r(p.x), r(p.y)]);
  return b64uEnc(JSON.stringify([1, c.seed, r(c.windFrom), r(c.tws), r(c.shiftAmp), r(c.shiftPeriod), r(c.gust), c.bots, c.level, c.countdown,
    r(c.speed * 10), c.helpers ? 1 : 0, c.route, lines, c.marks.map(m => [r(m.x), r(m.y), m.side]),
    c.fleet || 10, c.venue || '', r((c.waveH || 0) * 100), r(c.waveFrom || 0), c.rules === false ? 0 : 1, c.protest === 'auto' ? 1 : 0]));
}
export function decodeCourse(code) {
  try {
    if (typeof code !== 'string' || code.length > 8000) return null;
    const a = JSON.parse(b64uDec(code.trim()));
    if (!Array.isArray(a) || a[0] !== 1) return null;
    const num = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v)) ? clamp(v, lo, hi) : d;
    const marks = (Array.isArray(a[14]) ? a[14] : []).slice(0, 12).filter(Array.isArray)
      .map(m => ({ x: num(m[0], -5000, 5000, 0), y: num(m[1], -5000, 5000, 0), side: m[2] === -1 ? -1 : 1 }));
    if (!marks.length) return null;
    const route = (Array.isArray(a[12]) ? a[12] : []).filter(i => Number.isInteger(i) && i >= 0 && i < marks.length).slice(0, 20);
    if (!route.length) return null;
    const L = (Array.isArray(a[13]) ? a[13] : []).map(v => num(v, -5000, 5000, 0)); if (L.length !== 8) return null;
    const venue = typeof a[16] === 'string' && getVenue(a[16]) ? a[16] : null;
    const c = {
      v: 1, seed: num(a[1], -2e9, 2e9, 1) | 0, windFrom: num(a[2], 0, 360, 0), tws: num(a[3], 3, 25, 10), shiftAmp: num(a[4], 0, 30, 8), shiftPeriod: num(a[5], 20, 400, 90),
      gust: num(a[6], 0, 10, 5), bots: num(a[7], 0, 9, 5) | 0, level: num(a[8], 0, 2, 1) | 0, countdown: num(a[9], 10, 300, 60), speed: num(a[10], 10, 30, 15) / 10, helpers: !!a[11],
      route, marks, start: { p: { x: L[0], y: L[1] }, c: { x: L[2], y: L[3] } }, finish: { a: { x: L[4], y: L[5] }, b: { x: L[6], y: L[7] } },
      fleet: num(a[15], 1, MAX_FLEET, 10) | 0, venue, waveH: num(a[17], 0, 200, 0) / 100, waveFrom: num(a[18], 0, 360, 0), rules: a[19] !== 0,
      protest: a[20] === 1 ? 'auto' : 'ref'
    };
    c.aligned = c.windFrom; c.leg = 200; return c;
  } catch (e) { return null; }
}

export function routeError(c) {
  if (!c.marks.length) return 'En az bir şamandıra ekle.';
  if (!c.route.length) return 'Rotaya en az bir şamandıra yaz.';
  for (let i = 1; i < c.route.length; i++) if (c.route[i] === c.route[i - 1]) return 'Aynı şamandıra art arda gelemez.';
  if (dist(c.start.p, c.start.c) < 20) return 'Start hattı çok kısa, uçları biraz aç.';
  if (dist(c.finish.a, c.finish.b) < 10) return 'Bitiş hattı çok kısa.';
  const land = venueLand(c.venue);
  if (land.length) {
    const i = c.marks.findIndex(m => onLand(land, m));
    if (i >= 0) return `${i + 1} numara karada kalıyor, suya taşı.`;
    if ([c.start.p, c.start.c].some(p => onLand(land, p))) return 'Start hattının bir ucu karada.';
    if ([c.finish.a, c.finish.b].some(p => onLand(land, p))) return 'Bitiş hattının bir ucu karada.';
  }
  return '';
}

// Canlı değiştirilebilen koşullar ve sınırları (sunucu doğrulaması da bunu kullanır).
export const COND_LIMITS = {
  windFrom: [0, 359], tws: [3, 25], shiftAmp: [0, 30], shiftPeriod: [20, 400], gust: [0, 10], waveH: [0, 2], waveFrom: [0, 359]
};
export function sanitizeCond(p) {
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(COND_LIMITS)) {
    const v = p && p[k];
    if (typeof v === 'number' && isFinite(v)) out[k] = clamp(v, lo, hi);
  }
  return out;
}
// Yol hakkı ve protesto modu: 'ref' hakem karar verir, 'auto' sistem karar verir, 'off' kapalı
export function protestMode(c) { return c.rules === false ? 'off' : c.protest === 'auto' ? 'auto' : 'ref'; }
export function setProtestMode(c, mode) {
  c.rules = mode !== 'off';
  c.protest = mode === 'auto' ? 'auto' : 'ref';
}

export function condOf(c) {
  const o = {}; for (const k of Object.keys(COND_LIMITS)) o[k] = c[k] || 0; return o;
}
