// Rüzgâr modeli: temel yön iki sinüsle salınır, puflar (hamle/boşluk) rüzgâr altına sürüklenir.
// Koşullar canlı değiştirilebilir (setTarget). Yön, hız, salınım ve dalga hedefe birkaç
// saniyede yumuşakça yaklaşır. Değişiklik olmadığı sürece hesaplar legacy ile birebir aynıdır.
import { KN, bvec, clamp, approach, approachAngle, norm360, mulberry32 } from './math.js';
import { courseBounds } from './course.js';

const RATE = { windFrom: 4, tws: 1, shiftAmp: 2, waveH: 0.1, waveFrom: 6 }; // birim/sn

export class Wind {
  constructor(c) {
    this.c = c; this.rng = mulberry32(c.seed | 0);
    this.ph1 = this.rng() * 6.283; this.ph2 = this.rng() * 6.283;
    this.bounds = courseBounds(c, 220); this.puffs = [];
    this.target = null; this.lastT = 0;
    const n = Math.round(c.gust * 1.4);
    for (let i = 0; i < n; i++) { const p = this.newPuff(); p.age = this.rng() * p.life; this.puffs.push(p); }
  }
  baseDir(t) {
    const c = this.c, P = Math.max(20, c.shiftPeriod);
    return c.windFrom + c.shiftAmp * (0.65 * Math.sin(2 * Math.PI * t / P + this.ph1) + 0.35 * Math.sin(2 * Math.PI * t / (P * 0.43) + this.ph2));
  }
  newPuff() {
    const r = this.rng, b = this.bounds, lull = r() < 0.3;
    return { x: b.x0 + r() * (b.x1 - b.x0), y: b.y0 + r() * (b.y1 - b.y0), r: 26 + r() * 42, s: lull ? -(0.12 + r() * 0.14) : 0.15 + r() * 0.3, d: (r() - 0.5) * 12, age: 0, life: 50 + r() * 70 };
  }
  // Hakem koşulları değiştirdiğinde çağrılır. Yalnızca verilen alanlar değişir.
  setTarget(p, t = this.lastT) {
    const c = this.c;
    if (p.shiftPeriod != null && p.shiftPeriod !== c.shiftPeriod) {
      // Faz sürekliliği: salınım periyodu değişince yön sıçramasın.
      const P0 = Math.max(20, c.shiftPeriod), P1 = Math.max(20, p.shiftPeriod);
      this.ph1 += 2 * Math.PI * t / P0 - 2 * Math.PI * t / P1;
      this.ph2 += 2 * Math.PI * t / (P0 * 0.43) - 2 * Math.PI * t / (P1 * 0.43);
      c.shiftPeriod = p.shiftPeriod;
    }
    if (p.gust != null) c.gust = p.gust;
    this.target = Object.assign(this.target || {}, p);
    delete this.target.shiftPeriod; delete this.target.gust;
  }
  update(dt, t) {
    this.lastT = t;
    const c = this.c;
    if (this.target) {
      let done = true;
      for (const k of Object.keys(this.target)) {
        if (!(k in RATE)) continue;
        const tg = this.target[k], cur = c[k] || 0;
        const isAng = k === 'windFrom' || k === 'waveFrom';
        const nv = isAng ? approachAngle(cur, tg, RATE[k] * dt) : approach(cur, tg, RATE[k] * dt);
        c[k] = isAng ? (nv === tg ? tg : norm360(nv)) : nv;
        if (c[k] !== tg) done = false;
      }
      if (done) this.target = null;
    }
    // Puf yoğunluğu değiştiyse yeni puf doğar ya da fazlalar söner.
    const want = Math.round(c.gust * 1.4);
    let alive = 0; for (const p of this.puffs) if (!p.dying) alive++;
    if (alive < want) { for (let i = alive; i < want; i++) this.puffs.push(this.newPuff()); }
    else if (alive > want) {
      for (const p of this.puffs) { if (alive <= want) break; if (!p.dying) { p.dying = true; p.life = Math.min(p.life, p.age + 8); alive--; } }
    }
    const v = bvec(this.baseDir(t) + 180), sp = c.tws * KN * 0.45;
    let dead = false;
    for (const p of this.puffs) {
      p.x += v.x * sp * dt; p.y += v.y * sp * dt; p.age += dt;
      if (p.age > p.life) { if (p.dying) { p.dead = true; dead = true; } else Object.assign(p, this.newPuff()); }
    }
    if (dead) this.puffs = this.puffs.filter(p => !p.dead);
  }
  fade(p) { return clamp(Math.min(p.age, p.life - p.age) / 8, 0, 1); }
  at(x, y, t) {
    let s = 0, d = 0;
    for (const p of this.puffs) {
      const dx = x - p.x, dy = y - p.y, rr = p.r * p.r, q = dx * dx + dy * dy;
      if (q > rr * 5) continue;
      const w = Math.exp(-q / rr) * this.fade(p); s += w * p.s; d += w * p.d;
    }
    return { dir: this.baseDir(t) + d, spd: this.c.tws * (1 + s) };
  }
}
