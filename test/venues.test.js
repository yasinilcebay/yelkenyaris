// Yarış yeri verisi doğrulaması: shared/data/venues.js'e eklenen her yer bu testlerden geçmeli.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VENUES, DEFAULT_VENUE, venueLand, onLand, getVenue } from '../shared/geo.js';
import { defaultCourse, routeError, makePreset } from '../shared/course.js';
import { Race } from '../shared/race.js';
import { DT } from '../shared/math.js';

test('varsayılan yer Mudanya ve poyraz', () => {
  assert.equal(DEFAULT_VENUE, 'mudanya');
  const v = getVenue('mudanya');
  assert.ok(v.wind.from >= 20 && v.wind.from <= 70, 'poyraz kuzeydoğudan eser');
  const c = defaultCourse();
  assert.equal(c.venue, 'mudanya'); assert.equal(c.windFrom, v.wind.from);
});

test('gerekli yerler listede', () => {
  const names = VENUES.map(v => v.id);
  for (const id of ['mudanya', 'bodrum', 'marmaris', 'cesme', 'riva', 'palamos', 'miami']) assert.ok(names.includes(id), id + ' eksik');
  assert.ok(VENUES.length >= 10, 'en az 3 ek yer');
  assert.equal(new Set(names).size, names.length, 'id tekrar etmemeli');
});

for (const v of VENUES) {
  test(`yer: ${v.name}`, () => {
    assert.match(v.id, /^[a-z0-9-]+$/);
    assert.ok(v.name && v.region);
    assert.ok(Math.abs(v.center[0]) <= 90 && Math.abs(v.center[1]) <= 180);
    const w = v.wind;
    assert.ok(w.from >= 0 && w.from < 360 && w.tws >= 3 && w.tws <= 25 && w.shiftAmp >= 0 && w.shiftAmp <= 30 && w.shiftPeriod >= 20 && w.gust >= 0 && w.gust <= 10);
    assert.ok(v.waves.h >= 0 && v.waves.h <= 2 && v.waves.from >= 0 && v.waves.from < 360);
    assert.ok(Array.isArray(v.sources) && v.sources.length > 0, 'kaynak gerekli');
    const land = venueLand(v.id);
    assert.ok(land.length > 0, 'en az bir kara poligonu');
    for (const L of land) assert.ok(L.pts.length >= 4);
    assert.equal(onLand(land, { x: 0, y: 0 }), false, 'yarış alanının merkezi suda olmalı');
    // Her şablon, o yerin tipik rüzgârında suda kalmalı.
    for (const type of ['wl', 'trap', 'tri']) {
      const c = defaultCourse(v.id); Object.assign(c, makePreset(type, c.windFrom, 200));
      assert.equal(routeError(c), '', `${type} şablonu karada kalıyor`);
    }
  });
}

test('kara: tekne karaya giremez', () => {
  const c = defaultCourse('mudanya'); const r = new Race(c, { bots: 0, humans: [{ name: 'A', pid: 1 }] });
  const b = r.boats[0], land = r.land;
  // en yakın kara noktasına doğru sür
  let best = null, bd = Infinity;
  for (const L of land) for (const p of L.pts) { const d = Math.hypot(p.x, p.y); if (d < bd) { bd = d; best = p; } }
  const steps = 60 * 1200;
  b.x = best.x * 0.9; b.y = best.y * 0.9;
  for (let i = 0; i < steps / 20; i++) { b.hdg = Math.atan2(best.x - b.x, -(best.y - b.y)) * 180 / Math.PI; b.spd = 3; r.step(DT, {}); assert.equal(onLand(land, b), false); }
});
