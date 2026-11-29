// Sunucu ile istemci arasındaki mesaj biçimleri (JSON, WebSocket üzerinden).
//
// İstemci → sunucu
//   create   { course, fleet }                  hakem oda açar (course: encodeCourse çıktısı)
//   refJoin  { code, token }                    hakem yeniden bağlanır
//   join     { code, name, token? }             oyuncu katılır / geri döner
//   input    { rud?, turn?, penalty?, protest? } yalnızca dümen ve komutlar
//   ref      { action, ... }                    hakem komutu (start, postpone, resume, recall,
//                                               finish, lobby, setCond, setFleet, setCourse, decide, close)
//   leave    {}                                 odadan ayrıl
//   ping     { c }                              gecikme ölçümü
// Sunucu → istemci
//   created / joined / refJoined, room, race, snap (15 Hz), ev, inc, results, error, closed, pong
import { encodeCourse } from './course.js';
import { heelOf } from './physics.js';
import { getVenue, venueLand } from './geo.js';

export const PROTO = 1;
export const SNAP_HZ = 15;
export const MAX_PLAYERS = 10;

const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

// Bayraklar
export const F_STARTED = 1, F_OCS = 2, F_FIN = 4, F_AUTOPILOT = 8, F_DSQ = 16, F_OWES = 32;

function flags(b) {
  return (b.started ? F_STARTED : 0) | (b.ocs ? F_OCS : 0) | (b.fin ? F_FIN : 0) |
    (b.human && b.ctrl === 'bot' ? F_AUTOPILOT : 0) | (b.dsq ? F_DSQ : 0) | (b.owed.length ? F_OWES : 0);
}

// Parkurun açık hâli (Unity gibi base64 parkur kodunu çözmek istemeyen istemciler için).
export function courseData(c) {
  const P = p => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
  return {
    marks: c.marks.map(m => ({ x: m.x, y: m.y, side: m.side })), route: c.route.slice(),
    start: { pin: P(c.start.p), committee: P(c.start.c) }, finish: { a: P(c.finish.a), b: P(c.finish.b) },
    venue: c.venue || null, countdown: c.countdown, speed: c.speed, helpers: !!c.helpers, rules: c.rules !== false
  };
}
// Yarış yeri: ad, merkez ve kara poligonları oyun metrelerinde ([x, y] çiftleri).
export function venueData(id) {
  const v = getVenue(id); if (!v) return null;
  return {
    id: v.id, name: v.name, region: v.region, center: v.center, note: v.note || '',
    land: venueLand(id).map(L => L.pts.map(p => [Math.round(p.x), Math.round(p.y)]))
  };
}

export function raceMeta(race) {
  return {
    type: 'race', course: encodeCourse(race.c), courseData: courseData(race.c),
    boats: race.boats.map(b => ({ id: b.id, name: b.name, color: b.color, sailNo: b.sailNo, human: b.human, pid: b.pid, skill: b.skill }))
  };
}

export function snapshot(race) {
  const c = race.c, w = race.wind;
  return {
    type: 'snap', t: r3(race.t), ph: race.phase, gun: isFinite(race.gun) ? r3(race.gun) : null,
    env: [r2(w.baseDir(race.t)), r2(c.tws), r2(c.waveH || 0), r2(c.waveFrom || 0)],
    puffs: w.puffs.map(p => [r1(p.x), r1(p.y), r1(p.r), r3(p.s), r2(w.fade(p))]),
    b: race.boats.map(b => [b.id, r2(b.x), r2(b.y), r2(b.hdg), r3(b.spd), r2(b.twa), r2(b.wd), r2(b.ws), r3(b.shadow), flags(b),
      b.leg, b.stage, r2(b.finT), b.auto ? b.auto.dir : 0, b.auto ? r2(b.auto.rem) : 0, r2(b.rud), b.auto ? (b.auto.pen ? 3 : b.auto.kind === 'gybe' ? 2 : 1) : 0,
      r1(heelOf(b))]),
    o: race.ranked.map(b => b.id)
  };
}

// Snapshot dizisini tekne nesnesine uygular.
export function applyBoat(b, a) {
  b.x = a[1]; b.y = a[2]; b.hdg = a[3]; b.spd = a[4]; b.twa = a[5]; b.wd = a[6]; b.ws = a[7]; b.shadow = a[8];
  const f = a[9];
  b.started = !!(f & F_STARTED); b.ocs = !!(f & F_OCS); b.fin = !!(f & F_FIN); b.autopilot = !!(f & F_AUTOPILOT);
  b.dsq = !!(f & F_DSQ); b.owes = !!(f & F_OWES);
  b.leg = a[10]; b.stage = a[11]; b.finT = a[12]; b.rud = a[15];
  const k = a[16];
  b.auto = k ? { dir: a[13], rem: a[14], kind: k === 3 ? 'pen' : k === 2 ? 'gybe' : 'tack', pen: k === 3 } : null;
  b.heel = a[17] || 0;
}

export function incidentsMsg(race) {
  return {
    type: 'inc', list: race.incidents.map(i => ({
      id: i.id, t: r1(i.t), rule: i.rule, by: i.by, other: i.other, mark: i.mark, turns: i.turns, status: i.status,
      protest: i.protest, protestBy: i.protestBy, deadline: r1(i.deadline)
    }))
  };
}

const EVENT_TYPES = new Set(['gun', 'ocs', 'ocsClear', 'start', 'recross', 'rounded', 'wrongSide', 'finish', 'incident', 'protest',
  'penaltyStart', 'penaltyDone', 'hearing', 'decision', 'postpone', 'sequence', 'recall', 'rulesMode']);
export function eventsMsg(events) {
  const list = [];
  for (const e of events) {
    if (!EVENT_TYPES.has(e.type)) continue;
    const { type, b, ...rest } = e;
    list.push([type, b ? b.id : null, rest]);
  }
  return list.length ? { type: 'ev', list } : null;
}
