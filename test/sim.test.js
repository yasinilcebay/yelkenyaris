import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Race } from '../shared/race.js';
import { Wind } from '../shared/wind.js';
import { polar, hullSpeed } from '../shared/polar.js';
import { waveEffect, waveInfo } from '../shared/waves.js';
import { startTurn, stepBoat } from '../shared/physics.js';
import { makePreset, defaultCourse, encodeCourse, decodeCourse, routeError, sanitizeCond } from '../shared/course.js';
import { DT, KN, bvec, norm180, mid } from '../shared/math.js';

function course(extra = {}) {
  const c = { v: 1, seed: 42, windFrom: 0, tws: 10, shiftAmp: 0, shiftPeriod: 90, gust: 0, bots: 0, level: 1, countdown: 30, speed: 1, helpers: true, leg: 200, fleet: 10, venue: null, waveH: 0, waveFrom: 0, rules: true, ...extra };
  Object.assign(c, makePreset(extra.preset || 'wl', c.windFrom, 200));
  return c;
}
const run = (r, sec, inputs) => { for (let i = 0; i < sec * 60; i++) r.step(DT, inputs); };

// ---------- polar ----------
test('polar: ölü bölgede sıfır, apazda en hızlı, simetrik', () => {
  assert.equal(polar(0), 0); assert.equal(polar(30), 0);
  assert.equal(polar(90), 1); assert.equal(polar(180), 0.8);
  assert.equal(polar(-60), polar(60));
  assert.ok(polar(41) > 0.3 && polar(41) < 0.7, 'ara değer');
  assert.ok(Math.abs(hullSpeed(11) - 5.2 * KN) < 1e-12);
  assert.ok(hullSpeed(6) < hullSpeed(11));
});

// ---------- rüzgâr ----------
test('rüzgâr: aynı tohum aynı desen, farklı tohum farklı desen', () => {
  const a = new Wind(course({ seed: 7, gust: 6, shiftAmp: 10 })), b = new Wind(course({ seed: 7, gust: 6, shiftAmp: 10 })), c = new Wind(course({ seed: 8, gust: 6, shiftAmp: 10 }));
  for (let i = 0; i < 600; i++) { a.update(DT, i * DT); b.update(DT, i * DT); c.update(DT, i * DT); }
  assert.deepEqual(a.at(10, -50, 10), b.at(10, -50, 10));
  assert.notDeepEqual(a.puffs.map(p => p.x), c.puffs.map(p => p.x));
  assert.equal(a.puffs.length, Math.round(6 * 1.4));
});

test('rüzgâr: puf yokken hız sabit, yön salınım genliği içinde', () => {
  const w = new Wind(course({ windFrom: 45, tws: 12, shiftAmp: 10, gust: 0 }));
  for (let t = 0; t < 300; t += 3) {
    const v = w.at(0, 0, t);
    assert.equal(v.spd, 12);
    assert.ok(Math.abs(norm180(v.dir - 45)) <= 10 + 1e-9);
  }
});

test('rüzgâr: canlı değişiklik hedefe yumuşakça yaklaşır', () => {
  const c = course({ windFrom: 0, tws: 8 }), w = new Wind(c);
  w.setTarget({ windFrom: 40, tws: 14 }, 0);
  w.update(1, 1);
  assert.equal(c.windFrom, 4); assert.equal(c.tws, 9);
  for (let i = 0; i < 20; i++) w.update(1, 2 + i);
  assert.equal(c.windFrom, 40); assert.equal(c.tws, 14); assert.equal(w.target, null);
  // 350'den 10'a en kısa yoldan (kuzeyden) geçer
  c.windFrom = 350; w.setTarget({ windFrom: 10 }, 30); w.update(1, 31);
  assert.equal(c.windFrom, 354);
});

test('rüzgâr: salınım periyodu değişince yön sıçramaz', () => {
  const c = course({ windFrom: 0, shiftAmp: 15, shiftPeriod: 60 }), w = new Wind(c);
  const before = w.baseDir(37);
  w.setTarget({ shiftPeriod: 200 }, 37);
  assert.ok(Math.abs(w.baseDir(37) - before) < 1e-9);
});

test('rüzgâr: puf yoğunluğu canlı artar ve azalır', () => {
  const c = course({ gust: 2 }), w = new Wind(c);
  assert.equal(w.puffs.length, 3);
  w.setTarget({ gust: 10 }); w.update(DT, DT);
  assert.equal(w.puffs.length, 14);
  w.setTarget({ gust: 0 });
  for (let i = 0; i < 60 * 12; i++) w.update(DT, i * DT);
  assert.equal(w.puffs.length, 0);
});

// ---------- dalga ----------
test('dalga: dalgasızken etki yok, dalgaya karşı yavaşlatır, sürükler', () => {
  assert.equal(waveEffect({ waveH: 0 }, { hdg: 0, x: 0, y: 0 }, 0), null);
  const into = waveEffect({ waveH: 1, waveFrom: 0 }, { hdg: 0, x: 0, y: 0 }, 0);
  const beam = waveEffect({ waveH: 1, waveFrom: 0 }, { hdg: 90, x: 0, y: 0 }, 0);
  assert.ok(into.f < beam.f && into.f < 0.8, 'karşıdan dalga en çok yavaşlatır');
  assert.ok(into.dy > 0, 'kuzeyden gelen dalga güneye (y+) sürükler');
  assert.ok(waveInfo(1).L > waveInfo(0.3).L);
});

test('dalga: tekne hızını ve rotasını gerçekten etkiler', () => {
  const mk = () => ({ x: 0, y: 0, px: 0, py: 0, hdg: 45, spd: 2, rud: 0, auto: null, fin: false, skill: 1, shadow: 1, twa: 0 });
  const calm = mk(), rough = mk(), c = { waveH: 1.2, waveFrom: 90 };  // dalga omuzluktan
  for (let i = 0; i < 600; i++) { stepBoat(calm, 0, 10, DT, 0, null); stepBoat(rough, 0, 10, DT, 0, waveEffect(c, rough, i * DT)); }
  assert.ok(rough.spd < calm.spd, 'dalgada daha yavaş');
  assert.notEqual(rough.hdg, calm.hdg, 'dalga başı savurur');
});

// ---------- dönüşler ----------
test('tiramola ve kavança açıları', () => {
  const b = { twa: 45 }; startTurn(b); assert.deepEqual([b.auto.dir, b.auto.rem, b.auto.kind], [-1, 90, 'tack']);
  const g = { twa: -150 }; startTurn(g); assert.deepEqual([g.auto.dir, g.auto.rem, g.auto.kind], [-1, 60, 'gybe']);
});

test('yatma açısı: orsada en çok, pupada az, ölü bölgede sıfır, 25° sınırı, yön kontraya göre', async () => {
  const { heelOf } = await import('../shared/physics.js');
  assert.equal(heelOf({ twa: 10, ws: 12 }), 0);
  assert.ok(heelOf({ twa: 50, ws: 12 }) > heelOf({ twa: 170, ws: 12 }));
  assert.ok(heelOf({ twa: 50, ws: 12 }) > 0 && heelOf({ twa: -50, ws: 12 }) < 0, 'iskele kontra +, sancak kontra -');
  assert.ok(heelOf({ twa: 50, ws: 20 }) > heelOf({ twa: 50, ws: 8 }));
  assert.ok(Math.abs(heelOf({ twa: 60, ws: 40 })) <= 25);
});

// ---------- start ve OCS ----------
function soloRace(extra) {
  const r = new Race(course(extra), { humans: [{ name: 'A', pid: 1 }], bots: 0 });
  return { r, b: r.boats[0] };
}
const place = (b, p) => { b.px = b.x; b.py = b.y; b.x = p.x; b.y = p.y; };

test('OCS: silahta hattın üstündeki tekne erken çıkış sayılır, altına dönüp yeniden geçer', () => {
  const { r, b } = soloRace();
  const m = mid(r.L0, r.L1), up = r.cN;
  b.x = m.x + up.x * 5; b.y = m.y + up.y * 5; b.spd = 0;
  r.t = r.gun - DT / 2; r.step(DT, {});
  assert.equal(r.phase, 'race'); assert.equal(b.ocs, true);
  assert.ok(r.events.some(e => e.type === 'ocs' && e.b === b));
  place(b, { x: m.x - up.x * 5, y: m.y - up.y * 5 }); r.progress(b);
  assert.equal(b.ocs, false);
  place(b, { x: m.x + up.x * 2, y: m.y + up.y * 2 }); r.progress(b);
  assert.equal(b.started, true);
});

test('OCS: hattı ucundan dolanarak geçmek start sayılmaz', () => {
  const { r, b } = soloRace();
  r.phase = 'race';
  const far = { x: r.L1.x + r.dL.x * 20, y: r.L1.y + r.dL.y * 20 };
  b.x = far.x - r.cN.x * 5; b.y = far.y - r.cN.y * 5;
  place(b, { x: far.x + r.cN.x * 5, y: far.y + r.cN.y * 5 }); r.progress(b);
  assert.equal(b.started, false); assert.equal(b.ocs, true);
});

// ---------- şamandıra dönüşü ve bitiş ----------
test('şamandıra doğru taraftan dönülünce sayılır, yanlış taraf uyarı verir', () => {
  const { r, b } = soloRace(); r.phase = 'race'; b.started = true;
  const { M, d, rv } = r.geom[0];
  const P = (a, c) => ({ x: M.x + d.x * a + rv.x * c, y: M.y + d.y * a + rv.y * c });
  const w = soloRace(); w.r.phase = 'race'; w.b.started = true;
  w.b.x = P(-10, -10).x; w.b.y = P(-10, -10).y; place(w.b, P(10, -10)); w.r.progress(w.b);
  assert.ok(w.r.events.some(e => e.type === 'wrongSide'));
  b.x = P(-10, 10).x; b.y = P(-10, 10).y;
  place(b, P(10, 10)); r.progress(b); assert.equal(b.stage, 1);
  place(b, P(10, -10)); r.progress(b); assert.equal(b.leg, 1);
});

test('bitiş çizgisi geçilince bitirir ve süre kaydedilir', () => {
  const { r, b } = soloRace(); r.phase = 'race'; b.started = true; b.leg = r.route.length; r.t = r.gun + 100;
  const f = mid(r.F0, r.F1), n = { x: -(r.F1.y - r.F0.y), y: r.F1.x - r.F0.x }, l = Math.hypot(n.x, n.y);
  b.x = f.x + n.x / l * 3; b.y = f.y + n.y / l * 3; place(b, { x: f.x - n.x / l * 3, y: f.y - n.y / l * 3 }); r.progress(b);
  assert.equal(b.fin, true); assert.ok(Math.abs(b.finT - 100) < 1e-9);
});

// ---------- rüzgâr gölgesi ----------
test('rüzgâr gölgesi: rüzgârüstündeki tekne hızı düşürür, en fazla %25', () => {
  const r = new Race(course(), { humans: [{ name: 'A', pid: 1 }, { name: 'B', pid: 2 }], bots: 0, rules: false });
  const [a, b] = r.boats, dw = bvec(0 + 180);
  a.x = 0; a.y = 0; a.wd = 0; b.wd = 0; b.x = -dw.x * 6; b.y = -dw.y * 6; // b, a'nın 6 m rüzgârüstünde
  r.step(DT, {});
  assert.ok(a.shadow < 1 && a.shadow >= 0.75, `gölge ${a.shadow}`);
  assert.equal(b.shadow, 1);
});

// ---------- yol hakkı ve protesto ----------
function twoBoats(extra) {
  const r = new Race(course(extra), { humans: [{ name: 'A', pid: 1 }, { name: 'B', pid: 2 }], bots: 0, autoHearing: false });
  return { r, a: r.boats[0], b: r.boats[1] };
}
test('kural 10: temas anında iskele kontradaki tekne ihlal eder', () => {
  const { r, a, b } = twoBoats();
  a.x = 0; a.y = 0; a.twa = 45; a.hdg = 45; a.wd = 0;      // iskele kontra
  b.x = 2; b.y = 0; b.twa = -45; b.hdg = 315; b.wd = 0;    // sancak kontra
  r.contact(a, b);
  assert.equal(r.incidents.length, 1);
  assert.equal(r.incidents[0].rule, '10'); assert.equal(r.incidents[0].by, a.id); assert.equal(r.incidents[0].turns, 2);
});
test('kural 11 ve 12: aynı kontrada rüzgârüstü / arkadaki tekne ihlal eder', () => {
  let { r, a, b } = twoBoats();
  Object.assign(a, { x: 0, y: 0, twa: -50, hdg: 310, wd: 0 }); Object.assign(b, { x: 0.5, y: -2.5, twa: -50, hdg: 310, wd: 0 });
  r.contact(a, b); assert.equal(r.incidents[0].rule, '11');
  assert.equal(r.incidents[0].by, b.id, 'kuzeydeki (rüzgârüstü) tekne');
  ({ r, a, b } = twoBoats());
  Object.assign(a, { x: 0, y: 0, twa: -90, hdg: 270, wd: 0 }); Object.assign(b, { x: 2.8, y: 0, twa: -90, hdg: 270, wd: 0 });
  r.contact(a, b); assert.equal(r.incidents[0].rule, '12'); assert.equal(r.incidents[0].by, b.id, 'arkadaki tekne');
});
test('kural 13: tiramola atan tekne yol verir', () => {
  const { r, a, b } = twoBoats();
  Object.assign(a, { twa: -45, hdg: 315, wd: 0 }); Object.assign(b, { twa: 45, hdg: 45, wd: 0, auto: { dir: -1, rem: 40, kind: 'tack' } });
  r.contact(a, b); assert.equal(r.incidents[0].rule, '13'); assert.equal(r.incidents[0].by, b.id);
});
test('ceza dönüşü atılınca olay kapanır', () => {
  const { r, a, b } = twoBoats(); r.phase = 'race';
  Object.assign(a, { x: 0, y: -50, twa: 45, hdg: 45, wd: 0 }); Object.assign(b, { x: 2, y: -50, twa: -45, hdg: 315, wd: 0 });
  r.contact(a, b);
  r.step(DT, { [a.id]: { rud: 0, penalty: true } });
  assert.ok(a.auto && a.auto.pen && a.auto.rem > 600);
  run(r, 40, {});
  assert.equal(r.incidents[0].status, 'penalty'); assert.equal(a.owed.length, 0);
});
test('protesto edilip ceza atılmazsa hakem kararına düşer; DSQ sonuçta en sona yazılır', () => {
  const { r, a, b } = twoBoats(); r.phase = 'race';
  Object.assign(a, { x: 0, y: -50, twa: 45, hdg: 45, wd: 0 }); Object.assign(b, { x: 30, y: -50, twa: -45, hdg: 315, wd: 0 });
  r.contact(a, b);
  r.step(DT, { [b.id]: { rud: 0, protest: true } });
  assert.equal(r.incidents[0].protest, true);
  run(r, 31, {});
  assert.equal(r.incidents[0].status, 'hearing');
  assert.equal(r.decide(r.incidents[0].id, 'dsq'), true);
  assert.equal(a.dsq, true);
  const res = r.results();
  assert.equal(res[res.length - 1].id, a.id); assert.equal(res[res.length - 1].code, 'DSQ');
});
test('protesto edilmezse olay süre dolunca düşer', () => {
  const { r, a, b } = twoBoats(); r.phase = 'race';
  Object.assign(a, { twa: 45, hdg: 45, wd: 0 }); Object.assign(b, { x: a.x + 2, y: a.y, twa: -45, hdg: 315, wd: 0 });
  r.contact(a, b); run(r, 31, {});
  assert.equal(r.incidents[0].status, 'expired'); assert.equal(a.dsq, false);
});
test('şamandıraya dokunan tekne 360° ceza borçlanır (kural 31)', () => {
  const { r, a } = twoBoats();
  const m = r.marks[0]; a.x = m.x + 1; a.y = m.y; r.collide();
  const inc = r.incidents.find(i => i.rule === '31');
  assert.ok(inc); assert.equal(inc.turns, 1); assert.equal(inc.by, a.id);
});

test('protesto modu: kodlanır; yarışta kapatılınca olaylar düşer, sisteme geçince bekleyenler karara bağlanır', async () => {
  const { protestMode, setProtestMode } = await import('../shared/course.js');
  const c = defaultCourse('mudanya');
  for (const m of ['ref', 'auto', 'off']) { setProtestMode(c, m); assert.equal(protestMode(decodeCourse(encodeCourse(c))), m); }
  // hakeme düşmüş olay, sistem moduna geçince DSQ olur
  let { r, a, b } = twoBoats(); r.phase = 'race';
  Object.assign(a, { twa: 45, hdg: 45, wd: 0 }); Object.assign(b, { x: a.x + 30, y: a.y, twa: -45, hdg: 315, wd: 0 });
  r.contact(a, b); r.protest(b); run(r, 31, {});
  assert.equal(r.incidents[0].status, 'hearing');
  r.setProtestMode('auto');
  assert.equal(r.incidents[0].status, 'dsq'); assert.equal(a.dsq, true); assert.equal(r.autoHearing, true);
  // kapalı: açık olay düşer, ceza borcu silinir, yeni temas olay üretmez
  ({ r, a, b } = twoBoats()); r.phase = 'race';
  Object.assign(a, { twa: 45, hdg: 45, wd: 0 }); Object.assign(b, { x: a.x + 2, y: a.y, twa: -45, hdg: 315, wd: 0 });
  r.contact(a, b); assert.equal(a.owed.length, 1);
  r.setProtestMode('off');
  assert.equal(r.incidents[0].status, 'void'); assert.equal(a.owed.length, 0); assert.equal(r.rules, false);
  b.x = a.x + 1; r.collide(); assert.equal(r.incidents.length, 1);
});

// ---------- hakem komutları ----------
test('erteleme sayımı durdurur, yeniden başlatınca tam sayım baştan başlar', () => {
  const { r } = soloRace();
  run(r, 10, {});
  assert.equal(r.postpone(), true); assert.equal(r.gun, Infinity);
  run(r, 60, {}); assert.equal(r.phase, 'pre');
  assert.equal(r.resume(), true); assert.ok(Math.abs(r.gun - (r.t + r.c.countdown)) < 1e-9);
});
test('genel geri çağırma herkesi start öncesine döndürür', () => {
  const r = new Race(course({ bots: 4 }), { bots: 4 });
  run(r, 45, {});
  assert.equal(r.phase, 'race');
  assert.equal(r.generalRecall(), true);
  assert.equal(r.phase, 'pre'); assert.ok(r.boats.every(b => !b.started && !b.ocs && b.leg === 0));
  assert.ok(r.gun > r.t);
});

// ---------- botlar ve determinizm ----------
test('botlar kurallar açıkken yarışı bitirir', () => {
  const c = course({ bots: 5, level: 2, preset: 'trap', windFrom: 45, gust: 5, shiftAmp: 8 });
  Object.assign(c, makePreset('trap', 45, 200));
  const r = new Race(c, { bots: 5 });
  for (let i = 0; i < 60 * 1500 && !r.boats.every(b => b.fin); i++) r.step(DT, {});
  assert.ok(r.boats.every(b => b.fin), `bitiren: ${r.boats.filter(b => b.fin).length}/5`);
});
test('aynı parkur + aynı girdiler = aynı sonuç (kurallar ve dalga açık)', () => {
  const mk = () => new Race(course({ bots: 5, gust: 7, shiftAmp: 10, waveH: 0.6, waveFrom: 20, seed: 99 }), { humans: [{ name: 'A', pid: 1 }], bots: 5 });
  const x = mk(), y = mk();
  for (let i = 0; i < 60 * 200; i++) {
    const inp = { rud: (Math.floor(i / 100) % 3) - 1, turn: i % 700 === 0 };
    x.step(DT, { 0: { ...inp } }); y.step(DT, { 0: { ...inp } });
  }
  assert.deepEqual(x.boats.map(b => [b.x, b.y, b.hdg, b.spd]), y.boats.map(b => [b.x, b.y, b.hdg, b.spd]));
  assert.deepEqual(x.incidents, y.incidents);
});
test('bağlantısı kopan oyuncunun teknesini otomatik pilot sürer', () => {
  const r = new Race(course({ preset: 'wl' }), { humans: [{ name: 'A', pid: 1 }], bots: 0 });
  r.boats[0].ctrl = 'bot';
  run(r, 120, {});
  assert.equal(r.boats[0].started, true);
});

// ---------- parkur kodu ----------
test('parkur kodu: gidiş-dönüş, yeni alanlar ve bozuk giriş', () => {
  const c = defaultCourse('mudanya'); c.waveH = 0.7; c.waveFrom = 30; c.fleet = 14;
  const d = decodeCourse(encodeCourse(c));
  assert.equal(d.venue, 'mudanya'); assert.equal(d.waveH, 0.7); assert.equal(d.waveFrom, 30); assert.equal(d.fleet, 14);
  assert.deepEqual(d.marks, c.marks); assert.deepEqual(d.route, c.route);
  assert.equal(decodeCourse('çöp'), null); assert.equal(decodeCourse(''), null); assert.equal(decodeCourse(null), null);
  assert.equal(routeError(d), '');
  assert.deepEqual(sanitizeCond({ tws: 99, windFrom: -5, gust: 'x', waveH: 3 }), { tws: 25, windFrom: 0, waveH: 2 });
});
test('legacy paylaşım kodları hâlâ açılır', () => {
  // legacy encodeCourse çıktısı (sürüm 1, yeni alanlar yok)
  const legacy = Buffer.from(JSON.stringify([1, 5, 45, 10, 8, 90, 5, 5, 1, 60, 15, 1, [0, 1, 2], [-32, -32, 32, 32, 100, 100, 120, 120], [[141, -141, 1], [0, -200, -1], [-100, -100, 1]]])).toString('base64url');
  const c = decodeCourse(legacy);
  assert.ok(c); assert.equal(c.marks[1].side, -1); assert.equal(c.venue, null); assert.equal(c.waveH, 0); assert.equal(c.rules, true);
});
