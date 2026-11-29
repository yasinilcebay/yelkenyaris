// Uçtan uca: gerçek sunucu açılır, hakem ve oyuncular WebSocket ile bağlanır.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createGameServer } from '../server/app.js';
import { defaultCourse, encodeCourse } from '../shared/course.js';

let srv, url;
before(async () => { srv = await createGameServer({ port: 0, log: () => { } }); url = `ws://127.0.0.1:${srv.port}/ws`; });
after(async () => { await srv.close(); });

function client() {
  const ws = new WebSocket(url), inbox = [], waiters = [];
  ws.on('message', d => {
    const m = JSON.parse(d);
    const w = waiters.find(x => x.pred(m));
    if (w) { waiters.splice(waiters.indexOf(w), 1); w.res(m); } else inbox.push(m);
  });
  const c = {
    ws, inbox,
    open: () => new Promise(r => ws.readyState === 1 ? r() : ws.once('open', r)),
    send: o => ws.send(JSON.stringify(o)),
    wait: (pred, ms = 3000) => {
      if (typeof pred === 'string') { const t = pred; pred = m => m.type === t; }
      const hit = inbox.find(pred); if (hit) { inbox.splice(inbox.indexOf(hit), 1); return Promise.resolve(hit); }
      return new Promise((res, rej) => { const w = { pred, res }; waiters.push(w); setTimeout(() => rej(new Error('zaman aşımı')), ms); });
    },
    close: () => new Promise(r => { ws.once('close', r); ws.close(); })
  };
  return c;
}

async function makeRoom(fleet = 6) {
  const ref = client(); await ref.open();
  const c = defaultCourse('mudanya'); c.countdown = 10;
  ref.send({ type: 'create', course: encodeCourse(c), fleet });
  const created = await ref.wait('created');
  return { ref, created };
}

test('hakem oda açar: 6 haneli kod, bağlantı ve QR', async () => {
  const { ref, created } = await makeRoom();
  assert.match(created.code, /^\d{6}$/);
  assert.ok(created.link.endsWith('/?oda=' + created.code));
  assert.ok(created.qr && created.qr.startsWith('<svg'));
  await ref.close();
});

test('oyuncu isimle katılır, botlar boşlukları doldurur, saniyede ~15 snapshot gelir', async () => {
  const { ref, created } = await makeRoom(6);
  const p = client(); await p.open();
  p.send({ type: 'join', code: created.code, name: 'Ayşe' });
  const j = await p.wait('joined');
  assert.equal(j.name, 'Ayşe');
  ref.send({ type: 'ref', action: 'start' });
  const meta = await p.wait('race');
  assert.equal(meta.boats.length, 6);
  assert.equal(meta.boats.filter(b => b.human).length, 1);
  assert.equal(meta.boats.find(b => b.human).pid, j.pid);
  await p.wait('snap');
  p.inbox.length = 0;
  await new Promise(r => setTimeout(r, 2000));
  const n = p.inbox.filter(m => m.type === 'snap').length;
  assert.ok(n >= 26 && n <= 34, `2 saniyede ${n} snapshot`);
  await p.close(); await ref.close();
});

test('oyuncu yalnızca dümen gönderir ve tekne döner', async () => {
  const { ref, created } = await makeRoom(1);
  const p = client(); await p.open();
  p.send({ type: 'join', code: created.code, name: 'Can' }); await p.wait('joined');
  ref.send({ type: 'ref', action: 'start' });
  const meta = await p.wait('race'); const id = meta.boats.find(b => b.human).id;
  const s0 = await p.wait('snap');
  p.send({ type: 'input', rud: 1 });
  await new Promise(r => setTimeout(r, 800));
  p.inbox.length = 0; const s1 = await p.wait('snap');
  const h0 = s0.b.find(a => a[0] === id)[3], h1 = s1.b.find(a => a[0] === id)[3];
  assert.notEqual(h0, h1);
  await p.close(); await ref.close();
});

test('bağlantısı kopan oyuncu aynı kodla geri döner ve teknesini geri alır', async () => {
  const { ref, created } = await makeRoom(4);
  const p = client(); await p.open();
  p.send({ type: 'join', code: created.code, name: 'Efe' });
  const j = await p.wait('joined');
  ref.send({ type: 'ref', action: 'start' });
  const meta = await p.wait('race'); const boat = meta.boats.find(b => b.pid === j.pid).id;
  await p.close();
  const st = await ref.wait(m => m.type === 'room' && m.players.some(x => x.pid === j.pid && !x.online));
  assert.ok(st);
  // token ile
  const p2 = client(); await p2.open();
  p2.send({ type: 'join', code: created.code, name: 'Efe', token: j.token });
  const j2 = await p2.wait('joined');
  assert.equal(j2.pid, j.pid);
  const meta2 = await p2.wait('race');
  assert.equal(meta2.boats.find(b => b.pid === j.pid).id, boat);
  await p2.close();
  // token kaybolduysa aynı adla
  const p3 = client(); await p3.open();
  p3.send({ type: 'join', code: created.code, name: 'efe' });
  const j3 = await p3.wait('joined');
  assert.equal(j3.pid, j.pid);
  await p3.close(); await ref.close();
});

test('oda en fazla 10 öğrenci alır; yanlış kod reddedilir', async () => {
  const { ref, created } = await makeRoom();
  const ps = [];
  for (let i = 0; i < 10; i++) { const p = client(); await p.open(); p.send({ type: 'join', code: created.code, name: 'Öğr' + i }); await p.wait('joined'); ps.push(p); }
  const extra = client(); await extra.open();
  extra.send({ type: 'join', code: created.code, name: 'Fazla' });
  const e = await extra.wait('error'); assert.match(e.msg, /dolu/);
  extra.send({ type: 'join', code: '000000', name: 'X' });
  const e2 = await extra.wait('error'); assert.equal(e2.code, 'noRoom');
  for (const p of [...ps, extra]) await p.close();
  await ref.close();
});

test('hakem canlı koşul değiştirir, erteler, genel geri çağırır; herkese yansır', async () => {
  const { ref, created } = await makeRoom(3);
  const p = client(); await p.open();
  p.send({ type: 'join', code: created.code, name: 'Zeynep' }); await p.wait('joined');
  ref.send({ type: 'ref', action: 'start' }); await p.wait('race');
  ref.send({ type: 'ref', action: 'setCond', cond: { windFrom: 90, tws: 16, waveH: 0.8, waveFrom: 80 } });
  const cond = await p.wait('cond');
  assert.equal(cond.cond.windFrom, 90); assert.equal(cond.cond.waveH, 0.8);
  await new Promise(r => setTimeout(r, 1500)); p.inbox.length = 0;
  const s = await p.wait('snap');
  assert.ok(s.env[1] > 10, 'rüzgâr hızı artmaya başladı');
  assert.ok(s.env[2] > 0, 'dalga yükseliyor');
  ref.send({ type: 'ref', action: 'postpone' });
  await p.wait(m => m.type === 'ev' && m.list.some(e => e[0] === 'postpone'));
  const st = await p.wait(m => m.type === 'room' && m.postponed);
  assert.ok(st);
  ref.send({ type: 'ref', action: 'recall' });
  const err = await ref.wait('error'); assert.match(err.msg, /starttan sonra/);
  ref.send({ type: 'ref', action: 'finish' });
  const res = await p.wait('results'); assert.equal(res.list.length, 3);
  await p.close(); await ref.close();
});

test('BASE_PATH=/yelken altında sayfa, ortak modüller ve WebSocket çalışır', async () => {
  const s2 = await createGameServer({ port: 0, basePath: '/yelken', log: () => { } });
  try {
    const base = `http://127.0.0.1:${s2.port}`;
    const page = await fetch(base + '/yelken/'); assert.equal(page.status, 200); assert.match(await page.text(), /Opti Regata/);
    const mod = await fetch(base + '/yelken/shared/race.js'); assert.equal(mod.status, 200);
    const red = await fetch(base + '/yelken?oda=123456', { redirect: 'manual' }); assert.equal(red.status, 301); assert.equal(red.headers.get('location'), '/yelken/?oda=123456');
    const root = await fetch(base + '/', { redirect: 'manual' }); assert.equal(root.status, 302); assert.equal(root.headers.get('location'), '/yelken/');
    const ws = new WebSocket(`ws://127.0.0.1:${s2.port}/yelken/ws`);
    await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
    const c = defaultCourse(); ws.send(JSON.stringify({ type: 'create', course: encodeCourse(c), fleet: 3 }));
    const created = await new Promise(res => ws.on('message', d => { const m = JSON.parse(d); if (m.type === 'created') res(m); }));
    assert.match(created.link, /\/yelken\/\?oda=\d{6}$/);
    ws.close();
  } finally { await s2.close(); }
});

test('hakem olmayan biri hakem komutu veremez', async () => {
  const { ref, created } = await makeRoom();
  const p = client(); await p.open();
  p.send({ type: 'join', code: created.code, name: 'Mert' }); await p.wait('joined');
  p.send({ type: 'ref', action: 'start' });
  const e = await p.wait('error'); assert.match(e.msg, /hakem/);
  await p.close(); await ref.close();
});
