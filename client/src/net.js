// Ağ katmanı: WebSocket bağlantısı, yeniden bağlanma, snapshot ara değerlemesi ve
// kendi teknemiz için istemci tarafı tahmin (sunucuyla aynı stepBoat fiziği).
import { Race } from '../shared/race.js';
import { decodeCourse } from '../shared/course.js';
import { applyBoat } from '../shared/protocol.js';
import { stepBoat, applyHumanInput } from '../shared/physics.js';
import { waveEffect } from '../shared/waves.js';
import { DT, norm180, norm360 } from '../shared/math.js';

export class NetClient {
  constructor(onMessage, onStatus) {
    this.onMessage = onMessage; this.onStatus = onStatus;
    this.ws = null; this.want = false; this.retry = 0; this.rtt = 120; this.queue = [];
    this.hello = null;   // her (yeniden) bağlanışta ilk gönderilecek mesaj
  }
  url() {
    if (window.OPTI_SERVER) return window.OPTI_SERVER;
    const u = new URL('ws', location.href);
    u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return u.href;
  }
  connect() {
    this.want = true;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    const ws = new WebSocket(this.url()); this.ws = ws;
    ws.onopen = () => {
      this.retry = 0; this.onStatus(true);
      if (this.hello) ws.send(JSON.stringify(this.hello()));
      for (const m of this.queue.splice(0)) ws.send(JSON.stringify(m));
      clearInterval(this.pinger);
      this.pinger = setInterval(() => this.send({ type: 'ping', c: performance.now() }), 2000);
    };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.type === 'pong') { const r = performance.now() - m.c; this.rtt = this.rtt * 0.8 + r * 0.2; return; }
      this.onMessage(m);
    };
    ws.onclose = () => {
      clearInterval(this.pinger);
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.want) return;
      this.onStatus(false);
      const wait = Math.min(5000, 500 * 2 ** this.retry++);
      setTimeout(() => { if (this.want) this.connect(); }, wait);
    };
  }
  send(m) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
    else if (m.type !== 'ping' && m.type !== 'input') this.queue.push(m);
  }
  close() { this.want = false; clearInterval(this.pinger); if (this.ws) { const w = this.ws; this.ws = null; w.close(); } }
}

// Sunucudaki yarışın istemcideki görüntüsü. Çizim kodu bunu yerel Race gibi kullanır.
export class NetGame {
  constructor(meta, myPid) {
    const c = decodeCourse(meta.course);
    const r = new Race(c, { bots: 0, rules: false });
    r.boats = meta.boats.map(m => ({
      ...m, x: 0, y: 0, px: 0, py: 0, hdg: 0, spd: 0, twa: 0, wd: c.windFrom, ws: c.tws, shadow: 1, rud: 0, auto: null,
      started: false, ocs: false, fin: false, finT: 0, leg: 0, stage: 0, trail: [], trT: 0, owed: [], dsq: false
    }));
    r.player = myPid != null ? r.boats.find(b => b.pid === myPid) || null : null;
    r.ranked = r.boats.slice();
    this.envDir = c.windFrom;
    r.wind = { puffs: [], fade: p => p.f, baseDir: () => this.envDir };
    r.incidents = []; r.postponed = false;
    this.r = r; this.snaps = []; this.off = null; this.history = []; this.disp = null; this.last = null;
  }
  setIncidents(list) { this.r.incidents = list; }
  onSnap(s, nowMs) {
    const recv = nowMs / 1000, speed = this.r.c.speed;
    const o = s.t - recv * speed;
    if (this.off == null || o > this.off) this.off = o; else this.off += (o - this.off) * 0.02;
    this.snaps.push(s); if (this.snaps.length > 40) this.snaps.shift();
    this.last = s;
    const r = this.r;
    r.phase = s.ph; r.gun = s.gun == null ? Infinity : s.gun; r.postponed = s.gun == null && s.ph === 'pre';
    this.envDir = s.env[0]; r.c.tws = s.env[1]; r.c.waveH = s.env[2]; r.c.waveFrom = s.env[3];
    r.wind.puffs = s.puffs.map(p => ({ x: p[0], y: p[1], r: p[2], s: p[3], f: p[4] }));
    const byId = new Map(r.boats.map(b => [b.id, b]));
    r.ranked = s.o.map(id => byId.get(id)).filter(Boolean);
    // Ayrık durumlar (start, bitiş, bacak) en yeni snapshot'tan gelir.
    for (const a of s.b) {
      const b = byId.get(a[0]); if (!b) continue;
      const tmp = {}; applyBoat(tmp, a);
      for (const k of ['started', 'ocs', 'fin', 'finT', 'leg', 'stage', 'autopilot', 'dsq', 'owes']) b[k] = tmp[k];
    }
  }
  simNow(nowMs) { return nowMs / 1000 * this.r.c.speed + (this.off || 0); }
  // Oyuncu girdisini kaydet (tahmin için zaman damgalı).
  record(nowMs, inp) {
    this.history.push({ L: nowMs, rud: inp.rud, turn: !!inp.turn });
    const cut = nowMs - 5000; while (this.history.length > 2 && this.history[1].L < cut) this.history.shift();
  }
  update(nowMs, dt, rttMs) {
    const r = this.r; if (!this.last) return;
    const speed = r.c.speed, now = this.simNow(nowMs);
    r.t = now;
    const delay = 1.8 / 15 * speed, rt = now - delay;
    // tamponda rt'yi kuşatan iki snapshot
    let a = null, b = null;
    for (let i = this.snaps.length - 1; i >= 0; i--) { if (this.snaps[i].t <= rt) { a = this.snaps[i]; b = this.snaps[i + 1] || null; break; } }
    if (!a) a = this.snaps[0];
    const alpha = b ? Math.min(1, (rt - a.t) / Math.max(1e-6, b.t - a.t)) : 0;
    const bMap = b ? new Map(b.b.map(x => [x[0], x])) : null;
    for (const arr of a.b) {
      const boat = r.boats.find(x => x.id === arr[0]); if (!boat || boat === r.player) continue;
      const nb = bMap && bMap.get(arr[0]);
      const A = {}, B = {}; applyBoat(A, arr);
      if (nb) applyBoat(B, nb); else Object.assign(B, A);
      boat.x = A.x + (B.x - A.x) * alpha; boat.y = A.y + (B.y - A.y) * alpha;
      boat.hdg = norm360(A.hdg + norm180(B.hdg - A.hdg) * alpha); boat.twa = A.twa + norm180(B.twa - A.twa) * alpha;
      boat.spd = A.spd + (B.spd - A.spd) * alpha; boat.wd = B.wd; boat.ws = B.ws; boat.auto = B.auto;
    }
    if (r.player) this.predict(nowMs, dt, rttMs);
    for (const boat of r.boats) {
      boat.trT += dt * speed;
      if (boat.trT > 0.3) { boat.trT = 0; boat.trail.push({ x: boat.x, y: boat.y }); if (boat.trail.length > 70) boat.trail.shift(); }
    }
  }
  // Son sunucu durumundan başlayıp gönderilmiş girdileri yeniden oynatarak "şimdi"yi tahmin et.
  predict(nowMs, dt, rttMs) {
    const r = this.r, P = r.player, s = this.last, speed = r.c.speed;
    const arr = s.b.find(x => x[0] === P.id); if (!arr) return;
    const b = { id: P.id, skill: P.skill || 1, trail: [], owed: [] }; applyBoat(b, arr);
    if (P.autopilot || b.fin) { Object.assign(P, b, { trail: P.trail, trT: P.trT, name: P.name, color: P.color }); this.disp = null; return; }
    const rtt = rttMs / 1000, tEnd = this.simNow(nowMs) + rtt * speed;
    const n = Math.max(0, Math.min(150, Math.round((tEnd - s.t) / DT)));
    const toLocal = tau => ((tau - this.off) / speed - rtt) * 1000;
    let prevL = toLocal(s.t);
    let hi = 0; while (hi < this.history.length && this.history[hi].L <= prevL) hi++;
    let rud = hi > 0 ? this.history[hi - 1].rud : b.rud;
    for (let k = 0; k < n; k++) {
      const tau = s.t + (k + 1) * DT, L = toLocal(tau);
      let turn = false;
      while (hi < this.history.length && this.history[hi].L <= L) { const h = this.history[hi++]; rud = h.rud; if (h.turn) turn = true; }
      applyHumanInput(b, { rud, turn });
      stepBoat(b, b.wd, b.ws, DT, b.rud, waveEffect(r.c, b, tau));
    }
    // Düzeltmeleri yumuşat (ani sıçrama olmasın).
    if (!this.disp) this.disp = { x: b.x, y: b.y, hdg: b.hdg };
    const k = 1 - Math.exp(-dt * 14), d = this.disp;
    if (Math.hypot(b.x - d.x, b.y - d.y) > 25) { d.x = b.x; d.y = b.y; d.hdg = b.hdg; }
    d.x += (b.x - d.x) * k; d.y += (b.y - d.y) * k; d.hdg = norm360(d.hdg + norm180(b.hdg - d.hdg) * Math.min(1, k * 1.5));
    Object.assign(P, { x: d.x, y: d.y, hdg: d.hdg, spd: b.spd, twa: b.twa, wd: b.wd, ws: b.ws, auto: b.auto, rud: b.rud, shadow: b.shadow });
  }
}
