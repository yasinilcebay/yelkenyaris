// Express (statik dosyalar) + ws (oyun) sunucusu.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { RoomManager } from './room.js';
import { decodeCourse, defaultCourse, routeError, MAX_FLEET } from '../shared/course.js';
import { VENUES, DEFAULT_VENUE } from '../shared/geo.js';
import { PROTO, SNAP_HZ, MAX_PLAYERS } from '../shared/protocol.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Unity WebGL derlemesi var mı? (client/play/index.html) 10 sn önbellekli.
let playChecked = 0, playExists = false;
export function resetPlayCache() { playChecked = 0; }
export function hasPlay() {
  if (Date.now() - playChecked > 10000) { playChecked = Date.now(); playExists = fs.existsSync(path.join(ROOT, 'client', 'play', 'index.html')); }
  return playExists;
}

// BASE_PATH: uygulama bir alt yolda yayınlanıyorsa (ör. /yelken). Boş = kök.
export function normBase(p) { p = String(p || '').trim().replace(/\/+$/, ''); return p && !p.startsWith('/') ? '/' + p : p; }

function baseUrl(req, base) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.socket.encrypted ? 'https' : 'http');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  return `${proto}://${host}${base}`;
}

export function createGameServer({ port = 3000, host, tickMs = 1000 / 60, log = console.log, basePath = process.env.BASE_PATH } = {}) {
  const base = normBase(basePath);
  // ALLOWED_ORIGINS: virgülle ayrılmış izinli sayfa kaynakları (ör. https://games.ilcebay.com). Boş = hepsi.
  const origins = String(process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const rooms = new RoomManager();

  const r = express.Router();
  r.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.rooms.size, proto: PROTO, play: hasPlay() }));
  // Unity WebGL derlemesi (client/play/): önceden sıkıştırılmış .br/.gz dosyaları doğru başlıklarla sunulur.
  // (Unity'de "Decompression Fallback" açıksa .unityweb dosyaları başlıksız da çalışır.)
  r.use('/play', (req, res, next) => {
    const m = req.path.match(/\.(br|gz)$/);
    if (!m) return next();
    const inner = req.path.slice(0, -m[0].length);
    res.set('Content-Encoding', m[1] === 'br' ? 'br' : 'gzip');
    res.set('Vary', 'Accept-Encoding');
    res.type(inner.endsWith('.js') ? 'application/javascript' : inner.endsWith('.wasm') ? 'application/wasm'
      : inner.endsWith('.json') ? 'application/json' : 'application/octet-stream');
    next();
  });
  r.use('/shared', express.static(path.join(ROOT, 'shared'), { maxAge: '5m' }));
  r.use(express.static(path.join(ROOT, 'client'), { maxAge: '5m' }));
  if (base) app.use((req, res, next) => {
    const q = req.originalUrl.indexOf('?'), p = q < 0 ? req.originalUrl : req.originalUrl.slice(0, q);
    if (p === base || p === '/') return res.redirect(p === '/' ? 302 : 301, base + '/' + (q < 0 ? '' : req.originalUrl.slice(q)));
    next();
  });
  app.use(base || '/', r);

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server, path: base + '/ws', maxPayload: 64 * 1024,
    // Origin kontrolü başka sitelerdeki sayfaları engeller. Origin başlığı göndermeyen uygulama istemcileri
    // (Unity exe / Android) kabul edilir.
    verifyClient: info => !origins.length || !info.origin || origins.includes(info.origin)
  });

  wss.on('connection', (ws, req) => {
    const s = { ws, room: null, role: null, msgs: 0, creates: 0, base: baseUrl(req, base) };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    const reply = obj => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); };
    const fail = (msg, code = 'bad') => reply({ type: 'error', code, msg });
    reply({ type: 'hello', v: PROTO, snapHz: SNAP_HZ, maxPlayers: MAX_PLAYERS, venues: VENUES.map(v => ({ id: v.id, name: v.name, region: v.region })) });

    ws.on('message', async raw => {
      if (++s.msgs > 120) return;              // saniyede en fazla 120 mesaj
      let m; try { m = JSON.parse(raw); } catch (e) { return; }
      if (!m || typeof m.type !== 'string') return;
      if (m.v !== undefined && m.v !== PROTO) return fail(`Oyun sürümü uyumsuz (istemci ${m.v}, sunucu ${PROTO}). Oyunu güncelle.`, 'version');
      switch (m.type) {
        case 'ping': reply({ type: 'pong', c: m.c }); return;
        case 'create': {
          if (++s.creates > 5) return fail('Çok fazla oda açma denemesi.');
          const c = decodeCourse(m.course);
          if (!c) return fail('Parkur okunamadı.');
          const err = routeError(c); if (err) return fail(err);
          const fleet = Math.max(1, Math.min(MAX_FLEET, Number(m.fleet) || c.fleet || 10));
          if (s.room) s.room.leave(ws);
          const room = rooms.create(c, fleet, code => `${s.base}/?oda=${code}`);
          room.playLinkFn = () => hasPlay() ? `${s.base}/play/?oda=${room.code}` : null;
          try { room.qr = await QRCode.toString(room.link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }); } catch (e) { room.qr = null; }
          s.room = room; s.role = 'ref';
          reply({ type: 'created', code: room.code, token: room.refToken, link: room.link, playLink: room.playLinkFn(), qr: room.qr });
          room.addRef(ws);
          log(`oda açıldı ${room.code}`);
          return;
        }
        case 'refJoin': {
          const room = rooms.get(m.code);
          if (!room || room.refToken !== m.token) return fail('Hakem oturumu bulunamadı.', 'noRoom');
          if (s.room && s.room !== room) s.room.leave(ws);
          s.room = room; s.role = 'ref';
          reply({ type: 'created', code: room.code, token: room.refToken, link: room.link, playLink: room.playLinkFn ? room.playLinkFn() : null, qr: room.qr, rejoin: true });
          room.addRef(ws);
          return;
        }
        case 'join': {
          const room = rooms.get(m.code);
          if (!room) return fail('Bu kodla açık bir oda yok. Kodu kontrol et.', 'noRoom');
          if (s.room && s.room !== room) s.room.leave(ws);
          const res = room.join(ws, m.name, typeof m.token === 'string' ? m.token : null, m.client);
          if (res.error) return fail(res.error, 'join');
          s.room = room; s.role = 'player';
          const p = res.player;
          reply({ type: 'joined', code: room.code, pid: p.pid, token: p.token, name: p.name, color: p.color });
          room.syncTo(ws); room.pushState();
          return;
        }
        case 'practice': {
          // Tek başına antrenman: oyuncuya özel oda, botlar, hakemsiz; sayım hemen başlar.
          if (++s.creates > 10) return fail('Çok fazla antrenman denemesi.');
          const c = defaultCourse(VENUES.some(v => v.id === m.venue) ? m.venue : DEFAULT_VENUE);
          const num = (v, lo, hi, d) => Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d;
          c.bots = num(m.bots, 0, 9, 5); c.level = num(m.level, 0, 2, 1); c.countdown = num(m.countdown, 10, 180, 30);
          if (s.room) s.room.leave(ws, true);
          const room = rooms.create(c, c.bots + 1, code => `${s.base}/?oda=${code}`);
          room.practice = true;
          const res = room.join(ws, m.name || 'Sen', null, m.client);
          if (res.error) { rooms.rooms.delete(room.code); return fail(res.error, 'join'); }
          s.room = room; s.role = 'player';
          const p = res.player;
          reply({ type: 'joined', code: room.code, pid: p.pid, token: p.token, name: p.name, color: p.color, practice: true });
          room.startRace();
          return;
        }
        case 'practiceRestart':
          if (s.room && s.room.practice && s.role === 'player' && s.room.phase !== 'running') s.room.startRace();
          return;
        case 'input': if (s.room && s.role === 'player') s.room.input(ws, m); return;
        case 'ref': {
          if (!s.room || s.role !== 'ref') return fail('Bu komut yalnızca hakem içindir.');
          if (m.action === 'close') {
            s.room.broadcast({ type: 'closed', msg: 'Hakem odayı kapattı.' });
            rooms.rooms.delete(s.room.code); s.room = null; return;
          }
          const err = s.room.refAction(m);
          if (err) fail(err, 'ref');
          return;
        }
        case 'leave': if (s.room) { s.room.leave(ws, true); s.room = null; } return;
      }
    });
    ws.on('close', () => { if (s.room) s.room.leave(ws); });
    s.reset = setInterval(() => { s.msgs = 0; }, 1000);
    ws.on('close', () => clearInterval(s.reset));
  });

  // Simülasyon döngüsü: oyun zamanı sabit 1/60 sn adımlarla ilerler (Room.tick içinde).
  let last = performance.now();
  const loop = setInterval(() => { const now = performance.now(); rooms.tick(Math.min(0.25, (now - last) / 1000)); last = now; }, tickMs);
  // Kopan bağlantıları yakala (proxy'ler boşta bağlantıyı kesmesin diye de ping atılır).
  const hb = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch (e) { } }
  }, 20000);
  const sweep = setInterval(() => rooms.sweep(), 60000);

  return new Promise(resolve => {
    server.listen(port, host, () => {
      const close = () => new Promise(r => { clearInterval(loop); clearInterval(hb); clearInterval(sweep); for (const c of wss.clients) c.terminate(); wss.close(); server.close(() => r()); });
      resolve({ server, rooms, port: server.address().port, close });
    });
  });
}
