// Legacy oyundaki simülasyon ile ayrıştırılmış shared/ simülasyonu birebir aynı sonucu vermeli
// (kurallar kapalı, dalga ve kara yokken). legacy/index.html içindeki SIM bölümü doğrudan çalıştırılır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { Race } from '../shared/race.js';
import { makePreset } from '../shared/course.js';
import { DT } from '../shared/math.js';

function loadLegacy() {
  const html = fs.readFileSync(new URL('../legacy/index.html', import.meta.url), 'utf8');
  const a = html.indexOf('// ================= SIM ================='), b = html.indexOf('// ================= /SIM =================');
  assert.ok(a > 0 && b > a, 'legacy SIM bölümü bulunamadı');
  const ctx = { btoa, atob };
  vm.createContext(ctx);
  vm.runInContext(html.slice(a, b) + '\n;globalThis.L = { Race, Wind, polar, hullSpeed, makePreset };', ctx);
  return ctx.L;
}

function course(seed, extra = {}) {
  const c = { v: 1, seed, windFrom: 45, tws: 10, shiftAmp: 8, shiftPeriod: 90, gust: 6, bots: 6, level: 1, countdown: 30, speed: 1, helpers: true, leg: 200, ...extra };
  Object.assign(c, makePreset('trap', c.windFrom, 200));
  return c;
}

const clone = o => JSON.parse(JSON.stringify(o));

function compare(seed, extra, steps) {
  const L = loadLegacy();
  const c = course(seed, extra);
  const old = new L.Race(clone(c), { player: 'Test' });
  const neu = new Race(clone(c), { player: 'Test', rules: false });
  const inpOld = { rud: 0, turn: false }, inpNew = { rud: 0, turn: false };
  for (let i = 0; i < steps; i++) {
    const rud = (Math.floor(i / 140) % 3) - 1, turn = i % 900 === 450;
    inpOld.rud = inpNew.rud = rud; if (turn) inpOld.turn = inpNew.turn = true;
    old.step(DT, inpOld); inpOld.turn = false;
    neu.step(DT, { [neu.player.id]: inpNew }); inpNew.turn = false;
    if (i % 600 === 0 || i === steps - 1) {
      for (let k = 0; k < old.boats.length; k++) {
        const a = old.boats[k], b = neu.boats[k];
        for (const f of ['x', 'y', 'hdg', 'spd', 'leg', 'started', 'ocs', 'fin']) assert.equal(b[f], a[f], `adım ${i}, tekne ${k}, alan ${f}`);
      }
      assert.equal(neu.wind.baseDir(neu.t), old.wind.baseDir(old.t));
    }
  }
  return { old, neu };
}

test('legacy ile birebir aynı: oyuncu + 6 bot, 6 dakika', () => {
  const { old } = compare(12345, {}, 60 * 360);
  assert.ok(old.boats.some(b => b.started), 'en az bir tekne start almış olmalı');
});

test('legacy ile birebir aynı: farklı tohum, zor seviye, güçlü rüzgâr', () => {
  compare(987654, { level: 2, tws: 16, gust: 10, shiftAmp: 15 }, 60 * 240);
});

test('legacy polar ve tekne hızı aynı', async () => {
  const L = loadLegacy();
  const { polar, hullSpeed } = await import('../shared/polar.js');
  for (let a = -180; a <= 180; a += 7.5) assert.equal(polar(a), L.polar(a));
  for (let w = 0; w <= 25; w += 0.5) assert.equal(hullSpeed(w), L.hullSpeed(w));
});
