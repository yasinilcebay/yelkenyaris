// Oda: hakem, en fazla 10 öğrenci, botlar ve sunucuda koşan yarış simülasyonu.
import crypto from 'node:crypto';
import { Race, HUMAN_COLORS } from '../shared/race.js';
import { DT } from '../shared/math.js';
import { encodeCourse, decodeCourse, cloneCourse, sanitizeCond, condOf, routeError, protestMode, setProtestMode, MAX_FLEET } from '../shared/course.js';
import { SNAP_HZ, MAX_PLAYERS, raceMeta, snapshot, eventsMsg, incidentsMsg, courseData, venueData } from '../shared/protocol.js';

export const token = () => crypto.randomBytes(16).toString('hex');

export function cleanName(s) {
  return String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
}

const send = (ws, obj) => { if (ws && ws.readyState === 1) ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); };

export class Room {
  constructor(code, course, fleet, link, qr) {
    this.code = code; this.course = course; this.fleet = fleet; this.link = link; this.qr = qr;
    this.refToken = token(); this.refs = new Set();
    this.players = new Map();       // pid → { pid, name, token, ws, color, boatId, input }
    this.seq = 0; this.phase = 'lobby'; this.race = null; this.raceNo = 0;
    this.practice = false;   // antrenman odası: tek oyuncu + botlar, hakem yok, protestolara sistem karar verir
    this.acc = 0; this.snapAcc = 0; this.lastActive = Date.now(); this.lastHumanFin = null; this.final = null;
  }
  // ---------- yayın ----------
  sockets() { const s = [...this.refs]; for (const p of this.players.values()) if (p.ws) s.push(p.ws); return s; }
  broadcast(obj) { const msg = JSON.stringify(obj); for (const ws of this.sockets()) send(ws, msg); }
  online() { return [...this.players.values()].filter(p => p.ws); }
  state() {
    return {
      type: 'room', code: this.code, phase: this.phase, fleet: this.fleet, raceNo: this.raceNo, link: this.link,
      playLink: this.playLinkFn ? this.playLinkFn() : null,
      course: encodeCourse(this.course), courseData: courseData(this.course), venue: venueData(this.course.venue),
      cond: condOf(this.course), maxPlayers: MAX_PLAYERS, refOnline: this.refs.size > 0, practice: this.practice,
      protest: this.practice ? 'auto' : protestMode(this.course),
      postponed: !!(this.race && this.race.postponed), racePhase: this.race ? this.race.phase : null,
      players: [...this.players.values()].map(p => ({ pid: p.pid, name: p.name, online: !!p.ws, color: p.color, boatId: p.boatId, client: p.client }))
    };
  }
  pushState() { this.broadcast(this.state()); }
  // Yeni bağlanan birine o anki her şeyi gönder.
  syncTo(ws) {
    send(ws, this.state());
    if (this.race) {
      send(ws, raceMeta(this.race)); send(ws, snapshot(this.race)); send(ws, incidentsMsg(this.race));
      if (this.phase === 'results') send(ws, { type: 'results', list: this.final || this.race.results(), done: true });
    }
  }
  // ---------- katılım ----------
  addRef(ws) { this.refs.add(ws); this.lastActive = Date.now(); this.syncTo(ws); this.pushState(); }
  join(ws, name, tok, client = 'web') {
    name = cleanName(name);
    if (!name) return { error: 'Önce adını yaz.' };
    let p = tok ? [...this.players.values()].find(x => x.token === tok) : null;
    // Aynı cihazda token kaybolduysa: bağlantısı kopmuş ve aynı adı taşıyan oyuncuyu geri ver.
    if (!p) p = [...this.players.values()].find(x => !x.ws && x.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr')) || null;
    if (p) {
      if (p.ws && p.ws !== ws) { send(p.ws, { type: 'error', code: 'replaced', msg: 'Bu oyuncuyla başka bir cihazdan bağlanıldı.' }); try { p.ws.close(4001); } catch (e) { } }
      p.ws = ws;
    } else {
      if (this.players.size >= MAX_PLAYERS) return { error: `Oda dolu: en fazla ${MAX_PLAYERS} öğrenci katılabilir.` };
      let nm = name, k = 2;
      const taken = n => [...this.players.values()].some(x => x.name.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr'));
      while (taken(nm)) nm = name.slice(0, 12) + ' ' + k++;
      const used = new Set([...this.players.values()].map(x => x.color));
      p = { pid: ++this.seq, name: nm, token: token(), ws, color: HUMAN_COLORS.find(c => !used.has(c)) || HUMAN_COLORS[this.seq % HUMAN_COLORS.length], boatId: null, input: { rud: 0 } };
      this.players.set(p.pid, p);
    }
    p.input = { rud: 0 };
    p.client = client === 'unity' ? 'unity' : 'web';
    this.lastActive = Date.now();
    this.attach(p);
    return { player: p };
  }
  // Oyuncuyu teknesine bağla. Start öncesindeyse ve teknesi yoksa bir botun yerine geçer.
  attach(p) {
    const r = this.race; if (!r || this.phase !== 'running') return;
    let b = p.boatId != null ? r.boats[p.boatId] : null;
    if (!b && r.phase === 'pre') {
      b = r.boats.find(x => !x.human);
      if (b) {
        Object.assign(b, { human: true, pid: p.pid, name: p.name, color: p.color, sailNo: 'TUR ' + (b.id + 1), skill: 1 });
        p.boatId = b.id; this.broadcast(raceMeta(r));
      }
    }
    if (b) { b.ctrl = 'human'; b.rud = 0; }
  }
  leave(ws, forget) {
    if (this.refs.delete(ws)) { this.pushState(); return; }
    for (const p of this.players.values()) {
      if (p.ws !== ws) continue;
      p.ws = null;
      // Bağlantı koptu: tekne otomatik pilota geçer, oyuncu aynı kodla dönünce geri alır.
      if (this.race && p.boatId != null) { const b = this.race.boats[p.boatId]; if (b) b.ctrl = 'bot'; }
      if (forget && !this.race) this.players.delete(p.pid);
      this.lastActive = Date.now(); this.pushState(); return;
    }
  }
  input(ws, m) {
    const p = [...this.players.values()].find(x => x.ws === ws);
    if (!p || p.boatId == null || !this.race || this.phase !== 'running') return;
    if (m.rud !== undefined) { const v = Number(m.rud); p.input.rud = v > 0 ? 1 : v < 0 ? -1 : 0; }
    if (m.turn === true) p.input.turn = true;
    if (m.penalty === true) p.input.penalty = true;
    if (m.protest === true) p.input.protest = true;
  }
  // ---------- yarış ----------
  startRace() {
    const humans = this.online().slice(0, MAX_PLAYERS);
    for (const p of this.players.values()) p.boatId = null;
    const course = cloneCourse(this.course);
    this.race = new Race(course, {
      humans: humans.map(p => ({ name: p.name, pid: p.pid, color: p.color })),
      bots: Math.max(0, this.fleet - humans.length), autoHearing: this.practice || protestMode(course) === 'auto'
    });
    for (const b of this.race.boats) if (b.pid != null) this.players.get(b.pid).boatId = b.id;
    this.phase = 'running'; this.raceNo++; this.acc = 0; this.snapAcc = 0; this.lastHumanFin = null; this.final = null;
    this.broadcast(raceMeta(this.race)); this.broadcast(snapshot(this.race)); this.broadcast(incidentsMsg(this.race));
    this.pushState();
  }
  finishRace() {
    if (!this.race) return;
    this.phase = 'results'; this.final = this.race.results();
    this.broadcast({ type: 'results', list: this.final, done: true }); this.broadcast(incidentsMsg(this.race));
    this.pushState();
  }
  tick(realDt) {
    if (this.phase !== 'running' || !this.race) return;
    const r = this.race;
    this.acc += realDt * r.c.speed;
    let n = 0;
    const inputs = {};
    for (const p of this.players.values()) if (p.ws && p.boatId != null) inputs[p.boatId] = p.input;
    while (this.acc >= DT && n < 60) { r.step(DT, inputs); this.acc -= DT; n++; }
    if (n >= 60) this.acc = 0;
    if (r.events.length) {
      const ev = eventsMsg(r.events);
      const incChanged = r.events.some(e => ['incident', 'protest', 'penaltyStart', 'penaltyDone', 'hearing', 'decision', 'recall'].includes(e.type));
      const phaseChanged = r.events.some(e => ['gun', 'postpone', 'sequence', 'recall'].includes(e.type));
      if (r.events.some(e => e.type === 'finish' && e.b && e.b.human)) this.lastHumanFin = r.t;
      r.events.length = 0;
      if (ev) this.broadcast(ev);
      if (incChanged) this.broadcast(incidentsMsg(r));
      if (phaseChanged) this.pushState();
    }
    this.snapAcc += realDt;
    if (this.snapAcc >= 1 / SNAP_HZ) { this.snapAcc = Math.min(this.snapAcc - 1 / SNAP_HZ, 1 / SNAP_HZ); this.broadcast(snapshot(r)); }
    // Bitiş koşulu: herkes bitirdi, ya da tüm öğrenciler bitirdi ve 2 dk geçti, ya da 30 dk doldu.
    const humans = r.boats.filter(b => b.human);
    const allFin = r.boats.every(b => b.fin);
    const wait = this.practice ? 20 : 120;   // antrenmanda oyuncu bitirince 20 sn sonra sonuçlar
    const humansFin = humans.length > 0 && humans.every(b => b.fin) && this.lastHumanFin != null && r.t - this.lastHumanFin > wait;
    const timeout = r.phase === 'race' && r.t - r.gun > 1800;
    if (allFin || humansFin || timeout) this.finishRace();
  }
  // ---------- hakem ----------
  refAction(m) {
    const r = this.race, a = m.action;
    this.lastActive = Date.now();
    switch (a) {
      case 'start':
        if (this.phase === 'running') return 'Yarış zaten sürüyor.';
        if (routeError(this.course)) return routeError(this.course);
        this.startRace(); return null;
      case 'postpone': if (!r || !r.postpone()) return 'Erteleme yalnızca start sayımı sırasında yapılabilir.'; break;
      case 'resume': if (!r || !r.resume()) return 'Ertelenmiş bir sayım yok.'; break;
      case 'recall': if (!r || this.phase !== 'running' || !r.generalRecall()) return 'Genel geri çağırma yalnızca starttan sonra yapılabilir.'; break;
      case 'finish': if (this.phase !== 'running') return 'Süren bir yarış yok.'; this.finishRace(); return null;
      case 'lobby': if (this.phase === 'running') return 'Önce yarışı bitir.'; this.phase = 'lobby'; this.race = null; for (const p of this.players.values()) p.boatId = null; break;
      case 'setCond': {
        const p = sanitizeCond(m.cond);
        Object.assign(this.course, p);
        if (r && this.phase === 'running') r.setConditions(p);
        this.broadcast({ type: 'cond', cond: condOf(this.course) });
        return null;
      }
      case 'setFleet': this.fleet = Math.max(1, Math.min(MAX_FLEET, Number(m.fleet) | 0)); break;
      case 'setProtest': {
        const mode = ['ref', 'auto', 'off'].includes(m.mode) ? m.mode : null;
        if (!mode) return 'Geçersiz protesto modu.';
        setProtestMode(this.course, mode);
        if (r) {
          r.setProtestMode(mode);
          const ev = eventsMsg(r.events); r.events.length = 0;
          if (ev) this.broadcast(ev);
          this.broadcast(incidentsMsg(r));
          if (this.phase === 'results') { this.final = r.results(); this.broadcast({ type: 'results', list: this.final, done: true }); }
        }
        break;
      }
      case 'setCourse': {
        if (this.phase === 'running') return 'Yarış sürerken parkur değiştirilemez.';
        const c = decodeCourse(m.course); if (!c) return 'Parkur okunamadı.';
        const err = routeError(c); if (err) return err;
        this.course = c; if (c.fleet) this.fleet = c.fleet; break;
      }
      case 'decide':
        if (!r || !r.decide(Number(m.id), m.verdict === 'dsq' ? 'dsq' : 'rejected')) return 'Bu olay için karar verilemez.';
        this.broadcast(incidentsMsg(r));
        if (this.phase === 'results') { this.final = r.results(); this.broadcast({ type: 'results', list: this.final, done: true }); }
        break;
      default: return 'Bilinmeyen komut.';
    }
    this.pushState(); return null;
  }
}

export class RoomManager {
  constructor() { this.rooms = new Map(); }
  newCode() {
    for (let i = 0; i < 1000; i++) {
      const code = String(crypto.randomInt(100000, 1000000));
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Oda kodu üretilemedi');
  }
  create(course, fleet, linkFor, qr) {
    const code = this.newCode();
    const room = new Room(code, course, fleet, linkFor(code), null);
    this.rooms.set(code, room);
    return room;
  }
  get(code) { return this.rooms.get(String(code || '').replace(/\D/g, '')) || null; }
  tick(dt) { for (const r of this.rooms.values()) r.tick(dt); }
  // Kimse bağlı değilse 30 dakika sonra oda silinir.
  sweep(now = Date.now(), idleMs = 30 * 60 * 1000) {
    for (const [code, r] of this.rooms) if (r.sockets().length === 0 && now - r.lastActive > idleMs) this.rooms.delete(code);
  }
}
