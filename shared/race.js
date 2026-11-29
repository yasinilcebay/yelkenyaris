// Yarış simülasyonu. Legacy oyundaki Race sınıfından ayrıştırıldı; tarayıcı ve Node'da aynı çalışır.
// Eklenenler: birden çok insan oyuncu, bağlantısı kopan oyuncu için otomatik pilot, yol hakkı
// kuralları ve protesto, erteleme ve genel geri çağırma, kara ve dalga.
import { UP, bvec, norm180, norm360, bearing, clamp, dist, mid, rightOf, unit, segCross, mulberry32 } from './math.js';
import { hullSpeed } from './polar.js';
import { Wind } from './wind.js';
import { waveEffect } from './waves.js';
import { stepBoat, startTurn, startPenalty, applyHumanInput } from './physics.js';
import { judge, RULES, PROTEST_WINDOW } from './rules.js';
import { venueLand, onLand } from './geo.js';

export const BOT_NAMES = ['Deniz', 'Ada', 'Efe', 'Zeynep', 'Ege', 'Defne', 'Kaan', 'Elif', 'Mert', 'Nehir'];
export const HULLS = ['#ff6b1a', '#e0413b', '#2e9bd6', '#1fa37a', '#9b5de5', '#f15bb5', '#00a6a6', '#ef8354', '#6c8ead', '#c9a227'];
export const HUMAN_COLORS = ['#ff3d7f', '#00b4ff', '#7bd94a', '#ff9f1c', '#b388ff', '#00e0b0', '#ff5e5b', '#4d7cff', '#f0f0f0', '#ffb3c6'];
export const LEVELS = [
  { upA: 48, hyst: 26, skill: 0.9, delay: [3, 9], penP: 0.7 },
  { upA: 46, hyst: 18, skill: 0.95, delay: [1, 4], penP: 0.9 },
  { upA: 45, hyst: 12, skill: 1.0, delay: [0, 1.5], penP: 1 }
];

export class Race {
  // opts.player: tek oyunculu mod için oyuncu adı (legacy davranışı)
  // opts.humans: [{ name, pid, color }] çok oyunculu mod
  // opts.bots: bot sayısı (verilmezse course.bots)
  // opts.rules: false ise yol hakkı kuralları kapalı (legacy davranışı)
  // opts.autoHearing: protestoları sistem karara bağlar (hakem yoksa)
  // opts.trails: teknelerin iz çizgisini tut (yalnızca çizim için)
  constructor(course, opts = {}) {
    this.c = course; this.wind = new Wind(course); this.t = 0; this.gun = course.countdown; this.phase = 'pre';
    this.events = []; this.finishOrder = []; this.boats = [];
    this.trails = !!opts.trails;
    this.rules = opts.rules !== undefined ? !!opts.rules : course.rules !== false;
    this.autoHearing = opts.autoHearing !== false;
    this.incidents = []; this.incSeq = 0; this.contacts = new Map(); this.postponed = false;
    this.land = venueLand(course.venue);
    this.L0 = course.start.p; this.L1 = course.start.c; this.sMid = mid(this.L0, this.L1);
    this.route = course.route; this.marks = course.marks;
    this.F0 = course.finish.a; this.F1 = course.finish.b; this.fMid = mid(this.F0, this.F1);
    this.pts = [this.sMid, ...this.route.map(i => this.marks[i]), this.fMid];
    this.legLen = []; for (let i = 0; i < this.pts.length - 1; i++) this.legLen.push(dist(this.pts[i], this.pts[i + 1]));
    const first = this.pts[1];
    this.dL = unit({ x: this.L1.x - this.L0.x, y: this.L1.y - this.L0.y });
    let n = rightOf(this.dL);
    if ((first.x - this.L0.x) * n.x + (first.y - this.L0.y) * n.y < 0) n = { x: -n.x, y: -n.y };
    this.cN = n;
    this.geom = this.route.map((mi, li) => {
      const M = this.marks[mi], P = this.pts[li], d = unit({ x: M.x - P.x, y: M.y - P.y });
      const rr = rightOf(d), rv = (M.side || 1) === 1 ? rr : { x: -rr.x, y: -rr.y };
      return { M, d, rv };
    });
    const rng = mulberry32((course.seed ^ 0x5bd1e995) | 0); this.rng = rng;
    const humans = opts.humans || (opts.player ? [{ name: opts.player, color: '#ffd23f', sailNo: 'SEN' }] : []);
    const nBots = opts.bots != null ? opts.bots : course.bots;
    const n0 = humans.length + nBots;
    const slots = new Map();
    humans.forEach((h, i) => slots.set(humans.length === 1 ? Math.floor(n0 / 2) : Math.floor((i + 0.5) * n0 / humans.length), h));
    const lineLen = dist(this.L0, this.L1), w0 = course.windFrom;
    const L = LEVELS[course.level] || LEVELS[1];
    let bi = 0;
    for (let k = 0; k < n0; k++) {
      const h = slots.get(k), isH = !!h, frac = (k + 0.5) / n0;
      const back = 40 + rng() * 25;
      const x = this.L0.x + this.dL.x * lineLen * frac - this.cN.x * back, y = this.L0.y + this.dL.y * lineLen * frac - this.cN.y * back;
      const hdg = norm360(w0 + (rng() < 0.5 ? 95 : -95));
      const b = {
        id: k, x, y, px: x, py: y, hdg, spd: 1, rud: 0, auto: null, trail: [], trT: 0, leg: 0, stage: 0, started: false, ocs: false, fin: false, finT: 0,
        twa: 0, wd: w0, ws: course.tws, shadow: 1, isPlayer: isH && !!opts.player, human: isH, ctrl: isH ? 'human' : 'bot', pid: isH ? (h.pid ?? null) : null,
        owed: [], dsq: false, penInc: null
      };
      if (isH) {
        b.name = h.name; b.color = h.color || '#ffd23f'; b.skill = 1; b.sailNo = h.sailNo || 'TUR ' + (k + 1);
        // Bağlantı koparsa tekneyi süren otomatik pilotun ayarları (rastgelelik kullanmaz).
        b.bot = { upA: L.upA, hyst: L.hyst, delay: L.delay[0], frac: clamp(frac * 0.7 + 0.12, 0.12, 0.85), mode: 'approach', tack: 0, lastTack: -99 };
      } else {
        b.name = BOT_NAMES[bi % BOT_NAMES.length]; b.color = HULLS[bi % HULLS.length]; b.sailNo = 'TUR ' + (100 + ((course.seed >>> 0) % 800) + bi * 37);
        b.skill = L.skill * (0.985 + rng() * 0.03);
        b.bot = { upA: L.upA, hyst: L.hyst, delay: L.delay[0] + rng() * (L.delay[1] - L.delay[0]), frac: clamp(frac * 0.7 + 0.12 + (rng() - 0.5) * 0.1, 0.12, 0.85), mode: 'approach', tack: 0, lastTack: -99 };
        bi++;
      }
      this.boats.push(b);
    }
    this.player = this.boats.find(b => b.isPlayer) || null;
    this.ranked = this.boats.slice();
    this.totalLen = this.legLen.reduce((s, v) => s + v, 0);
  }
  emit(type, b, extra) { this.events.push(Object.assign({ type, b }, extra || {})); }
  lineSide(p) { return (p.x - this.L0.x) * this.cN.x + (p.y - this.L0.y) * this.cN.y; }
  target(b) {
    if (!b.started) return this.sMid;
    if (b.leg < this.route.length) return this.geom[b.leg].M;
    return this.fMid;
  }
  remaining(b) {
    if (b.fin) return 0;
    if (!b.started) return dist(b, this.sMid) + this.totalLen + 1000;
    let d = dist(b, this.pts[b.leg + 1]);
    for (let i = b.leg + 1; i < this.legLen.length; i++) d += this.legLen[i];
    return d;
  }
  startTurn(b) { startTurn(b); }

  // inputs: { [boatId]: { rud, turn, penalty, protest } }
  step(dt, inputs) {
    this.t += dt; const t = this.t;
    this.wind.update(dt, t);
    if (this.phase === 'pre' && t >= this.gun) {
      this.phase = 'race'; this.emit('gun');
      for (const b of this.boats) if (this.lineSide(b) > 0) { b.ocs = true; this.emit('ocs', b); }
    }
    for (const b of this.boats) {
      if (b.fin) { b.rud = 0; continue; }
      if (b.ctrl === 'human') {
        const inp = inputs && inputs[b.id];
        if (inp) {
          applyHumanInput(b, inp);
          if (inp.penalty) { inp.penalty = false; this.takePenalty(b); }
          if (inp.protest) { inp.protest = false; this.protest(b); }
        }
      } else {
        this.botThink(b);
        if (this.rules) this.keepClear(b);
      }
    }
    // rüzgâr gölgesi
    for (const b of this.boats) {
      let f = 1; const dw = bvec(b.wd + 180);
      for (const o of this.boats) {
        if (o === b) continue;
        const dx = b.x - o.x, dy = b.y - o.y, along = dx * dw.x + dy * dw.y;
        if (along <= 0 || along > 18) continue;
        const lat = Math.abs(dx * dw.y - dy * dw.x);
        if (lat < 2 + along * 0.25) f *= 1 - 0.16 * (1 - along / 18);
      }
      b.shadow = Math.max(0.75, f);
    }
    for (const b of this.boats) this.phys(b, dt);
    this.collide();
    for (const b of this.boats) this.progress(b);
    if (this.rules) this.rulesTick();
    this.ranked = this.boats.slice().sort((a, b) => {
      if (a.fin && b.fin) return a.finT - b.finT;
      if (a.fin) return -1; if (b.fin) return 1;
      return this.remaining(a) - this.remaining(b);
    });
  }
  phys(b, dt) {
    const w = this.wind.at(b.x, b.y, this.t);
    const res = stepBoat(b, w.dir, w.spd, dt, b.rud, waveEffect(this.c, b, this.t));
    if (res === 'pen') this.penaltyDone(b);
    if (this.trails) { b.trT += dt; if (b.trT > 0.3) { b.trT = 0; b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 70) b.trail.shift(); } }
  }
  collide() {
    const B = this.boats;
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d < 3.2 && d > 1e-6) {
        if (this.rules) this.contact(a, b);
        const p = (3.2 - d) / 2, ux = dx / d, uy = dy / d; a.x -= ux * p; a.y -= uy * p; b.x += ux * p; b.y += uy * p; a.spd *= 0.995; b.spd *= 0.995;
      }
    }
    const obs = [...this.marks.map((m, i) => ({ x: m.x, y: m.y, r: 3, mark: i })), { x: this.L0.x, y: this.L0.y, r: 2.5, mark: 'S' }, { x: this.L1.x, y: this.L1.y, r: 4, mark: 'K' }, { x: this.F0.x, y: this.F0.y, r: 2.5, mark: 'B' }, { x: this.F1.x, y: this.F1.y, r: 2.5, mark: 'B' }];
    for (const b of B) for (const o of obs) {
      const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy);
      if (d < o.r && d > 1e-6) {
        if (this.rules && o.mark !== 'K') this.markTouch(b, o.mark);
        b.x = o.x + dx / d * o.r; b.y = o.y + dy / d * o.r; b.spd *= 0.985;
      }
    }
    if (this.land.length) for (const b of B) {
      if (onLand(this.land, b)) { b.x = b.px; b.y = b.py; b.spd *= 0.3; if (onLand(this.land, b)) b.hdg = norm360(b.hdg + 180); }
    }
  }
  progress(b) {
    if (b.fin || this.phase === 'pre') return;
    const prev = { x: b.px, y: b.py };
    if (!b.started) {
      if (b.ocs) { if (this.lineSide(b) < 0) { b.ocs = false; this.emit('ocsClear', b); } return; }
      if (segCross(this.L0, this.L1, prev, b) && this.lineSide(b) > 0) { b.started = true; b.startT = this.t - this.gun; this.emit('start', b); }
      else if (this.lineSide(b) > 0.5) { b.ocs = true; this.emit('recross', b); }
      return;
    }
    if (b.leg < this.route.length) {
      const { M, d, rv } = this.geom[b.leg];
      const a0 = (b.px - M.x) * d.x + (b.py - M.y) * d.y, a1 = (b.x - M.x) * d.x + (b.y - M.y) * d.y;
      const c0 = (b.px - M.x) * rv.x + (b.py - M.y) * rv.y, c1 = (b.x - M.x) * rv.x + (b.y - M.y) * rv.y;
      if (b.stage === 0) {
        if (a0 < 0 && a1 >= 0) {
          const cc = c0 + (c1 - c0) * (-a0) / (a1 - a0);
          if (cc > 0 && cc < 400) b.stage = 1;
          else if (cc <= 0 && cc > -40) this.emit('wrongSide', b, { mark: this.route[b.leg] });
        }
      } else if (c0 > 0 && c1 <= 0) {
        const aa = a0 + (a1 - a0) * c0 / (c0 - c1);
        if (aa >= -2) { b.stage = 0; b.leg++; this.emit('rounded', b, { mark: this.route[b.leg - 1] }); }
      }
    } else if (segCross(this.F0, this.F1, prev, b)) {
      b.fin = true; b.finT = this.t - this.gun; this.finishOrder.push(b); this.emit('finish', b, { place: this.finishOrder.length });
    }
  }

  // ---------- hakem komutları ----------
  setConditions(p) { this.wind.setTarget(p, this.t); }
  // Erteleme (AP bayrağı): start sayımı durur, tekneler seyre devam eder.
  postpone() {
    if (this.phase !== 'pre' || this.postponed) return false;
    this.postponed = true; this.gun = Infinity;
    for (const b of this.boats) b.bot.mode = 'approach';
    this.emit('postpone'); return true;
  }
  resume() {
    if (!this.postponed) return false;
    this.postponed = false; this.gun = this.t + this.c.countdown;
    this.emit('sequence'); return true;
  }
  // Genel geri çağırma (1. yedek flama): herkes start öncesine döner, yeni sayım başlar.
  generalRecall() {
    if (this.phase !== 'race') return false;
    this.phase = 'pre'; this.gun = this.t + this.c.countdown; this.finishOrder = [];
    for (const b of this.boats) {
      b.started = false; b.ocs = false; b.leg = 0; b.stage = 0; b.fin = false; b.finT = 0; b.bot.mode = 'approach';
      b.owed = [];
    }
    for (const inc of this.incidents) if (inc.status === 'open') inc.status = 'void';
    this.emit('recall'); return true;
  }

  // Yol hakkı ve protesto modunu yarış sırasında değiştir: 'ref' hakem, 'auto' sistem karar verir, 'off' kapalı.
  setProtestMode(mode) {
    this.rules = mode !== 'off';
    this.c.rules = this.rules; this.c.protest = mode === 'auto' ? 'auto' : 'ref';
    this.autoHearing = mode === 'auto';
    if (mode === 'off') {
      for (const inc of this.incidents) if (inc.status === 'open' || inc.status === 'hearing') inc.status = 'void';
      for (const b of this.boats) b.owed = [];
    } else if (mode === 'auto') {
      for (const inc of this.incidents) if (inc.status === 'hearing') this.decide(inc.id, 'dsq');
    }
    this.emit('rulesMode', null, { mode });
  }

  // ---------- kurallar ve protesto ----------
  contact(a, b) {
    const key = a.id * 1000 + b.id, last = this.contacts.get(key);
    if (last != null && this.t - last < 8) return;
    this.contacts.set(key, this.t);
    const j = judge(this, a, b); if (!j) return;
    this.newIncident(j.rule, j.by, j.by === a ? b : a);
  }
  markTouch(b, mark) {
    if (b.fin) return;
    const key = 'm' + b.id + ':' + mark, last = this.contacts.get(key);
    if (last != null && this.t - last < 8) return;
    this.contacts.set(key, this.t);
    this.newIncident('31', b, null, mark);
  }
  newIncident(rule, by, other, mark) {
    const inc = {
      id: ++this.incSeq, t: this.t, rule, by: by.id, other: other ? other.id : null, mark: mark ?? null,
      turns: rule === '31' ? 1 : 2, status: 'open', protest: rule === '31', protestBy: rule === '31' ? 'komite' : null,
      deadline: this.t + PROTEST_WINDOW, botPen: null, botProt: null
    };
    by.owed.push(inc.id);
    const lv = LEVELS[this.c.level] || LEVELS[1];
    if (by.ctrl === 'bot') inc.botPen = this.rng() < lv.penP ? this.t + 0.5 + this.rng() * 2.5 : null;
    if (other && other.ctrl === 'bot') inc.botProt = this.t + 2 + this.rng() * 3;
    this.incidents.push(inc);
    this.emit('incident', by, { inc: inc.id, rule, other: inc.other, text: RULES[rule] });
    return inc;
  }
  incident(id) { return this.incidents.find(i => i.id === id) || null; }
  takePenalty(b) {
    if (b.fin || (b.auto && b.auto.pen)) return false;
    const inc = b.owed.map(id => this.incident(id)).find(i => i && i.status === 'open');
    if (!inc) return false;
    startPenalty(b, inc.turns, inc.id);
    this.emit('penaltyStart', b, { inc: inc.id });
    return true;
  }
  penaltyDone(b) {
    const inc = this.incident(b.penInc); b.penInc = null;
    if (!inc || inc.status !== 'open') return;
    inc.status = 'penalty'; b.owed = b.owed.filter(id => id !== inc.id);
    this.emit('penaltyDone', b, { inc: inc.id });
  }
  // b, kendisine yol verilmeyen teknedir; son açık olayı protesto eder.
  protest(b) {
    const inc = this.incidents.slice().reverse().find(i => i.other === b.id && i.status === 'open' && !i.protest && this.t <= i.deadline);
    if (!inc) return false;
    inc.protest = true; inc.protestBy = b.id;
    this.emit('protest', this.boats[inc.by], { inc: inc.id, from: b.id });
    return true;
  }
  decide(id, verdict) {
    const inc = this.incident(id);
    if (!inc || (inc.status !== 'hearing' && inc.status !== 'open')) return false;
    const boat = this.boats[inc.by];
    boat.owed = boat.owed.filter(x => x !== inc.id);
    inc.status = verdict === 'dsq' ? 'dsq' : 'rejected';
    if (inc.status === 'dsq') boat.dsq = true;
    this.emit('decision', boat, { inc: inc.id, verdict: inc.status });
    return true;
  }
  rulesTick() {
    for (const inc of this.incidents) {
      if (inc.status !== 'open') continue;
      const by = this.boats[inc.by];
      if (inc.botPen != null && this.t >= inc.botPen) { inc.botPen = null; if (by.ctrl === 'bot') this.takePenalty(by); }
      if (inc.botProt != null && this.t >= inc.botProt) {
        inc.botProt = null;
        const turning = by.auto && by.auto.pen && by.auto.inc === inc.id;
        const o = this.boats[inc.other];
        if (!turning && o && o.ctrl === 'bot' && !inc.protest) this.protest(o);
      }
      if (this.t > inc.deadline) {
        if (by.auto && by.auto.pen && by.auto.inc === inc.id) continue; // dönüşü bitirmesini bekle
        by.owed = by.owed.filter(x => x !== inc.id);
        if (inc.protest) {
          inc.status = 'hearing'; this.emit('hearing', by, { inc: inc.id });
          if (this.autoHearing) this.decide(inc.id, 'dsq');
        } else inc.status = 'expired';
      }
    }
  }
  // Botlar yol vermesi gereken durumda çarpışmadan kaçınır.
  keepClear(b) {
    if (b.fin || (b.auto && b.auto.pen)) return;
    const h = bvec(b.hdg);
    for (const o of this.boats) {
      if (o === b || o.fin) continue;
      const dx = o.x - b.x, dy = o.y - b.y; if (dx * dx + dy * dy > 22 * 22) continue;
      const vo = bvec(o.hdg), rvx = vo.x * o.spd - h.x * b.spd, rvy = vo.y * o.spd - h.y * b.spd, vv = rvx * rvx + rvy * rvy;
      if (vv < 1e-4) continue;
      const tc = -(dx * rvx + dy * rvy) / vv; if (tc < 0 || tc > 7) continue;
      if (Math.hypot(dx + rvx * tc, dy + rvy * tc) > 4.5) continue;
      const j = judge(this, b, o); if (!j || j.by !== b) continue;
      const away = b.twa >= 0 ? 1 : -1;  // rüzgâraltına (boşa) dönüş yönü
      b.rud = clamp(b.rud + (j.rule === '11' ? -away : away) * 1.2, -1, 1);
      return;
    }
  }
  // Sonuç listesi: bitirenler süreye göre, sonra bitiremeyenler, en sonda diskalifiye olanlar.
  results() {
    const row = b => ({
      id: b.id, name: b.name, color: b.color, human: b.human, pid: b.pid, sailNo: b.sailNo, fin: b.fin, finT: b.finT,
      code: b.dsq ? 'DSQ' : b.fin ? '' : !b.started ? (b.ocs ? 'OCS' : 'DNS') : 'DNF'
    });
    const ok = this.ranked.filter(b => !b.dsq), bad = this.ranked.filter(b => b.dsq);
    return [...ok, ...bad].map(row);
  }

  // ---------- botlar (legacy) ----------
  steer(b, desired) { b.rud = clamp(norm180(desired - b.hdg) / 10, -1, 1); }
  navigate(b, T) {
    const B = b.bot, w = b.wd, brg = bearing(T.x - b.x, T.y - b.y), twaT = norm180(brg - w);
    if (Math.abs(twaT) < B.upA + 3) {
      let tack = B.tack || (norm180(b.hdg - w) >= 0 ? 1 : -1);
      const eA = Math.abs(norm180(w + tack * B.upA - brg)), eB = Math.abs(norm180(w - tack * B.upA - brg));
      if (this.t - B.lastTack > 6 && (eB < eA - B.hyst || eB < 3)) { tack = -tack; B.lastTack = this.t; }
      B.tack = tack; this.steer(b, w + tack * B.upA);
    } else { B.tack = twaT >= 0 ? 1 : -1; this.steer(b, brg); }
  }
  avoid(b) {
    const h = bvec(b.hdg); let bias = 0;
    for (const o of this.boats) {
      if (o === b || o.fin) continue;
      const dx = o.x - b.x, dy = o.y - b.y, ahead = dx * h.x + dy * h.y;
      if (ahead <= 0 || ahead > 9) continue;
      const lat = dx * -h.y + dy * h.x; // >0: diğer tekne sağda
      if (Math.abs(lat) < 4) bias += (lat > 0 ? -1 : 1) * (1 - ahead / 9);
    }
    if (bias) b.rud = clamp(b.rud + bias * 0.8, -1, 1);
  }
  botThink(b) {
    const B = b.bot, w = b.wd;
    if (!b.started) {
      const lineLen = dist(this.L0, this.L1);
      const Lp = { x: this.L0.x + this.dL.x * lineLen * B.frac, y: this.L0.y + this.dL.y * lineLen * B.frac };
      if (b.ocs) { this.navigate(b, { x: Lp.x - this.cN.x * 14, y: Lp.y - this.cN.y * 14 }); return; }
      if (this.phase === 'pre') {
        const tg = this.gun - this.t, h = -this.lineSide(b), vt = 0.72 * hullSpeed(b.ws);
        const spot = { x: Lp.x - this.cN.x * 12 + this.dL.x * 12, y: Lp.y - this.cN.y * 12 + this.dL.y * 12 };
        const eta = Math.max(0, h) * 1.41 / vt + 2.6 * clamp(1 - b.spd / vt, 0, 1), want = tg + B.delay + 1;
        if (B.mode === 'approach') { this.navigate(b, spot); if (dist(b, spot) < 8) B.mode = 'hold'; if (want < eta + 6) B.mode = 'go'; }
        else if (B.mode === 'hold') { this.steer(b, w - 28); if (want <= eta + 1.5) B.mode = 'go'; }
        if (B.mode === 'go') {
          if (h < 3 && tg > 0.4) this.steer(b, w);
          else if (eta < want - 1) this.steer(b, w - 33);
          else this.steer(b, w - B.upA);
        }
      } else this.navigate(b, { x: Lp.x + this.cN.x * 12 + this.dL.x * 8, y: Lp.y + this.cN.y * 12 + this.dL.y * 8 });
      return;
    }
    if (b.leg < this.route.length) {
      const { M, d, rv } = this.geom[b.leg];
      const T = b.stage === 0 ? { x: M.x + rv.x * 6 + d.x * 3, y: M.y + rv.y * 6 + d.y * 3 } : { x: M.x + d.x * 6 - rv.x * 8, y: M.y + d.y * 6 - rv.y * 8 };
      this.navigate(b, T);
    } else this.navigate(b, this.fMid);
    this.avoid(b);
  }
}
