// Canvas çizimi (legacy çizim kodu + kara, dalga ve çok oyunculu görünüm).
import { S, G, cv, ctx, FONT_D, reduceMotion } from './state.js';
import { D2R, KN, UP, bvec, bearing, clamp, dist, mid, norm180, rightOf } from '../shared/math.js';
import { courseBounds, windName, compassName } from '../shared/course.js';
import { venueLand } from '../shared/geo.js';
import { waveInfo } from '../shared/waves.js';

const VIS = 2.4;  // teknelerin ekranda görünür büyütme oranı

// ---------- görünüm / kamera ----------
export function viewRect() {
  const { W, H } = G;
  if (S.mode === 'editor' || S.mode === 'ref') return W <= 760 ? { x: 0, y: 60, w: W, h: H * 0.5 - 60 } : { x: 0, y: 0, w: W - 360, h: H };
  if (S.mode === 'lobby' || S.mode === 'menu' || S.mode === 'wait') return W > 900 ? { x: W * 0.36, y: 0, w: W * 0.64, h: H } : { x: 0, y: 0, w: W, h: H * 0.5 };
  return { x: 0, y: 0, w: W, h: H };
}
export function w2s(x, y) { const VR = G.VR; return [(x - S.cam.x) * S.cam.s + VR.x + VR.w / 2, (y - S.cam.y) * S.cam.s + VR.y + VR.h / 2]; }
export function s2w(sx, sy) { const VR = G.VR; return { x: (sx - VR.x - VR.w / 2) / S.cam.s + S.cam.x, y: (sy - VR.y - VR.h / 2) / S.cam.s + S.cam.y }; }
export function fitBounds(b) {
  G.VR = viewRect(); const VR = G.VR;
  S.cam.x = (b.x0 + b.x1) / 2; S.cam.y = (b.y0 + b.y1) / 2;
  S.cam.s = Math.min(VR.w / (b.x1 - b.x0), VR.h / (b.y1 - b.y0));
}
export function fitCourse(pad = 45) { if (S.course) fitBounds(courseBounds(S.course, pad)); }
// Parkur + yakındaki kıyı (en fazla ~3 km) görünsün.
export function fitMap() {
  if (!S.course) return;
  const b = courseBounds(S.course, 80);
  for (const L of venueLand(S.course.venue)) for (const p of L.pts) {
    if (Math.hypot(p.x, p.y) > 3000) continue;
    b.x0 = Math.min(b.x0, p.x); b.y0 = Math.min(b.y0, p.y); b.x1 = Math.max(b.x1, p.x); b.y1 = Math.max(b.y1, p.y);
  }
  fitBounds(b);
}
export function baseScale() { const m = Math.min(G.W, G.H); return clamp(m / (m < 600 ? 72 : 105), 3.2, 8.5); }

function hash2(i, j) { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; }

// ---------- çizim parçaları ----------
function drawWater(windDir) {
  const { W, H } = G;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1f84ad'); g.addColorStop(1, '#176f96');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const sp = 24, D = S.clock * 1.4, dw = bvec(windDir + 180), pr = rightOf(dw);
  const a = s2w(0, 0), b = s2w(W, H);
  const x0 = a.x - dw.x * D, x1 = b.x - dw.x * D, y0 = a.y - dw.y * D, y1 = b.y - dw.y * D;
  const i0 = Math.floor(Math.min(x0, x1) / sp) - 1, i1 = Math.ceil(Math.max(x0, x1) / sp) + 1;
  const j0 = Math.floor(Math.min(y0, y1) / sp) - 1, j1 = Math.ceil(Math.max(y0, y1) / sp) + 1;
  if ((i1 - i0) * (j1 - j0) > 3500) return;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1.2; ctx.beginPath();
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const h = hash2(i, j), ox = (h % 997) / 997 * sp, oy = ((h >>> 10) % 991) / 991 * sp, L = 2.6 + ((h >>> 20) % 4) * 0.7;
    const [sx, sy] = w2s(i * sp + ox + dw.x * D, j * sp + oy + dw.y * D);
    const ex = pr.x * L * S.cam.s, ey = pr.y * L * S.cam.s;
    ctx.moveTo(sx - ex, sy - ey); ctx.quadraticCurveTo(sx - dw.x * S.cam.s, sy - dw.y * S.cam.s, sx + ex, sy + ey);
  }
  ctx.stroke();
}
// Dalga tepeleri: dalga yönüne dik, dalga hızıyla ilerleyen kırık beyaz çizgiler.
function drawWaves(c, t) {
  const h = c.waveH || 0; if (h < 0.03) return;
  const { W, H } = G, { L, T } = waveInfo(h), d = bvec((c.waveFrom || 0) + 180), p = rightOf(d);
  const corners = [s2w(0, 0), s2w(W, 0), s2w(0, H), s2w(W, H)];
  let s0 = Infinity, s1 = -Infinity, u0 = Infinity, u1 = -Infinity;
  for (const q of corners) { const s = q.x * d.x + q.y * d.y, u = q.x * p.x + q.y * p.y; s0 = Math.min(s0, s); s1 = Math.max(s1, s); u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
  if ((s1 - s0) / L > 160 || L * S.cam.s < 6) return;
  const k0 = Math.floor(s0 / L - t / T) - 1, k1 = Math.ceil(s1 / L - t / T) + 1, seg = 7;
  ctx.strokeStyle = `rgba(235,248,255,${Math.min(0.42, 0.1 + 0.2 * h)})`; ctx.lineWidth = clamp(1 + h * 1.5, 1, 3); ctx.lineCap = 'round';
  ctx.beginPath();
  for (let k = k0; k <= k1; k++) {
    const s = (k + t / T) * L;
    for (let u = Math.floor(u0 / seg) * seg; u < u1; u += seg) {
      const hh = hash2(k, Math.round(u / seg)); if (hh % 5 < 2) continue;
      const wob = (q) => Math.sin(q * 0.21 + k * 1.7) * L * 0.06;
      const a = { x: d.x * (s + wob(u)) + p.x * u, y: d.y * (s + wob(u)) + p.y * u };
      const b = { x: d.x * (s + wob(u + seg * 0.8)) + p.x * (u + seg * 0.8), y: d.y * (s + wob(u + seg * 0.8)) + p.y * (u + seg * 0.8) };
      const [ax, ay] = w2s(a.x, a.y), [bx, by] = w2s(b.x, b.y);
      ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
    }
  }
  ctx.stroke(); ctx.lineCap = 'butt';
}
function drawLand(venue) {
  const land = venueLand(venue); if (!land.length) return;
  ctx.beginPath();
  for (const L of land) { L.pts.forEach((p, i) => { const [x, y] = w2s(p.x, p.y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); }
  ctx.fillStyle = '#d6cba3'; ctx.fill();
  ctx.lineWidth = Math.max(2, 6 * Math.min(1, S.cam.s)); ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.stroke();
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#9c8a55'; ctx.stroke();
}
function drawPuffs(wind) {
  const { W, H } = G;
  for (const p of wind.puffs) {
    const f = wind.fade(p); if (f <= 0) continue;
    const [sx, sy] = w2s(p.x, p.y), R = p.r * 1.5 * S.cam.s;
    if (sx < -R || sx > W + R || sy < -R || sy > H + R) continue;
    const gust = p.s > 0, a = gust ? 0.32 * f * Math.min(1, p.s / 0.35) : 0.14 * f, col = gust ? '5,36,64' : '215,245,255';
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
    g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.5, `rgba(${col},${a * 0.6})`); g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fill();
  }
}
function arrowHead(x, y, ang, size, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(size, 0); ctx.lineTo(-size * 0.7, size * 0.65); ctx.lineTo(-size * 0.7, -size * 0.65); ctx.closePath(); ctx.fill(); ctx.restore();
}
function label(text, x, y, color = '#fff', size = 13, weight = 800, align = 'center') {
  ctx.font = `${weight} ${size}px ${FONT_D}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(6,34,50,.75)'; ctx.lineJoin = 'round'; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}
function drawBuoy(p, color, r0 = 1.4) {
  const [x, y] = w2s(p.x, p.y), r = Math.max(4, r0 * S.cam.s);
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.arc(x + r * 0.3, y + r * 0.35, r, 0, 7); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
}
function drawCommittee(p, dirB, flag) {
  const [x, y] = w2s(p.x, p.y), s = Math.max(1.6, S.cam.s);
  ctx.save(); ctx.translate(x, y); ctx.rotate(dirB * D2R);
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(-2 * s + 2, -4 * s + 3, 4 * s, 8 * s);
  ctx.fillStyle = '#f4f7f8'; ctx.beginPath();
  ctx.moveTo(0, -4.5 * s); ctx.quadraticCurveTo(2.2 * s, -2 * s, 2 * s, 3.5 * s); ctx.lineTo(-2 * s, 3.5 * s); ctx.quadraticCurveTo(-2.2 * s, -2 * s, 0, -4.5 * s); ctx.fill();
  ctx.strokeStyle = '#0c2b3d'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#0c2b3d'; ctx.fillRect(-1.1 * s, -0.5 * s, 2.2 * s, 2.2 * s);
  ctx.restore();
  const fy = y - 14 - 2 * s;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 3, y); ctx.lineTo(x + 3, fy); ctx.stroke();
  if (flag === 'AP') { // erteleme flaması: kırmızı-beyaz dikey çizgili
    for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#fff' : '#d9342e'; ctx.fillRect(x + 3 + i * 3.5, fy, 3.5, 9); }
    label('AP', x + 26, fy + 4, '#fff', 11, 800, 'left');
  } else if (flag === 'X') { // bireysel geri çağırma: mavi zemin beyaz haç
    ctx.fillStyle = '#fff'; ctx.fillRect(x + 3, fy, 13, 9); ctx.fillStyle = '#2f6fd8'; ctx.fillRect(x + 3, fy, 5, 3.5); ctx.fillRect(x + 11, fy, 5, 3.5); ctx.fillRect(x + 3, fy + 5.5, 5, 3.5); ctx.fillRect(x + 11, fy + 5.5, 5, 3.5);
  } else { ctx.fillStyle = '#ff6b1a'; ctx.fillRect(x + 3, fy, 11, 8); }
}
function drawLineSeg(a, b, color, dash, width) {
  const [x0, y0] = w2s(a.x, a.y), [x1, y1] = w2s(b.x, b.y);
  ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
}
function drawChecker(a, b) {
  const [x0, y0] = w2s(a.x, a.y), [x1, y1] = w2s(b.x, b.y), n = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / 9));
  ctx.lineWidth = 3;
  for (let i = 0; i < n; i++) {
    ctx.strokeStyle = i % 2 ? 'rgba(255,255,255,.9)' : 'rgba(12,43,61,.85)';
    ctx.beginPath(); ctx.moveTo(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); ctx.lineTo(x0 + (x1 - x0) * (i + 1) / n, y0 + (y1 - y0) * (i + 1) / n); ctx.stroke();
  }
}
function drawRoundingArrow(x, y, R, side) {
  const cw = side === -1, a0 = -0.35 * Math.PI, sweep = 1.35 * Math.PI, a1 = cw ? a0 + sweep : a0 - sweep;
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, R, a0, a1, !cw); ctx.stroke();
  const tx = cw ? -Math.sin(a1) : Math.sin(a1), ty = cw ? Math.cos(a1) : -Math.cos(a1);
  arrowHead(x + Math.cos(a1) * R, y + Math.sin(a1) * R, Math.atan2(ty, tx), 6, 'rgba(255,255,255,.95)');
}
function drawMark(m, i, highlight, showArrow) {
  const [x, y] = w2s(m.x, m.y), r = clamp(2.2 * S.cam.s, 9, 17);
  if (highlight) {
    const pulse = reduceMotion ? 0 : Math.sin(S.clock * 5) * 3;
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r + 7 + pulse, 0, 7); ctx.stroke();
  }
  if (showArrow) drawRoundingArrow(x, y, r + 14, m.side);
  ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.arc(x + 2, y + 3, r, 0, 7); ctx.fill();
  ctx.fillStyle = '#ff6b1a'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = `800 ${Math.round(r * 1.15)}px ${FONT_D}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(i + 1), x, y + 1);
}
function drawCourse(c, o) {
  const sMid = mid(c.start.p, c.start.c), fMid = mid(c.finish.a, c.finish.b);
  const pts = [sMid, ...c.route.map(i => c.marks[i]).filter(Boolean), fMid];
  if (o.editor) {
    ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1.5; ctx.beginPath();
    pts.forEach((p, i) => { const [x, y] = w2s(p.x, p.y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], [x0, y0] = w2s(a.x, a.y), [x1, y1] = w2s(b.x, b.y);
      const ang = Math.atan2(y1 - y0, x1 - x0), mx = x0 + (x1 - x0) * 0.5, my = y0 + (y1 - y0) * 0.5;
      if (Math.hypot(x1 - x0, y1 - y0) < 50) continue;
      arrowHead(mx, my, ang, 7, 'rgba(255,255,255,.8)');
      const nx = -Math.sin(ang) * 14, ny = Math.cos(ang) * 14;
      label(Math.round(dist(a, b)) + ' m', mx + nx, my + ny, 'rgba(255,255,255,.9)', 12, 600);
    }
  }
  drawLineSeg(c.start.p, c.start.c, 'rgba(255,255,255,.85)', [9, 7], 2);
  drawChecker(c.finish.a, c.finish.b);
  const lineB = bearing(c.start.c.x - c.start.p.x, c.start.c.y - c.start.p.y);
  drawBuoy(c.start.p, '#ff6b1a'); drawCommittee(c.start.c, lineB + 90, o.flag);
  drawBuoy(c.finish.a, '#2f6fd8'); drawBuoy(c.finish.b, '#2f6fd8');
  const [sx, sy] = w2s(c.start.c.x, c.start.c.y); label('Start', sx + 26, sy + 14, '#fff', 12, 700, 'left');
  const [fx, fy] = w2s(c.finish.b.x, c.finish.b.y); label('Bitiş', fx + 12, fy + 12, '#fff', 12, 700, 'left');
  c.marks.forEach((m, i) => drawMark(m, i, o.next === i, o.editor || o.next === i));
}
function drawBoat(b, me) {
  const { W, H } = G;
  const [sx, sy] = w2s(b.x, b.y), s = S.cam.s * VIS, L = 2.31 * s, Wd = 1.13 * s;
  if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) return;
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(b.hdg * D2R);
  ctx.fillStyle = 'rgba(0,20,35,.22)'; ctx.beginPath(); ctx.ellipse(2, 3, Wd * 0.55, L * 0.52, 0, 0, 7); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.3 * Wd, -L / 2); ctx.lineTo(0.3 * Wd, -L / 2);
  ctx.quadraticCurveTo(0.5 * Wd, -L * 0.25, 0.5 * Wd, 0); ctx.lineTo(0.46 * Wd, L / 2); ctx.lineTo(-0.46 * Wd, L / 2);
  ctx.lineTo(-0.5 * Wd, 0); ctx.quadraticCurveTo(-0.5 * Wd, -L * 0.25, -0.3 * Wd, -L / 2); ctx.closePath();
  ctx.fillStyle = me ? '#ffd23f' : b.color; ctx.fill(); ctx.strokeStyle = me ? '#0c2b3d' : 'rgba(12,43,61,.7)'; ctx.lineWidth = me ? 2 : 1.2; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(-0.34 * Wd, -L * 0.18, 0.68 * Wd, L * 0.6);
  const twa = b.twa, side = twa >= 0 ? 1 : -1, sa = clamp((Math.abs(twa) - 10) * 0.55, 4, 86) * D2R;
  const mx = 0, my = -L * 0.24, bl = L * 0.95, ex = mx + side * Math.sin(sa) * bl, ey = my + Math.cos(sa) * bl;
  const luff = Math.abs(twa) < UP - 8;
  const depth = luff ? Math.sin(S.clock * 26 + b.id) * 0.18 * bl : 0.3 * bl;
  const px = (mx + ex) / 2 + side * Math.cos(sa) * depth * (luff ? side : 1), py = (my + ey) / 2 - Math.sin(sa) * depth * (luff ? side : 1);
  ctx.beginPath(); ctx.moveTo(mx, my); ctx.quadraticCurveTo(px, py, ex, ey); ctx.closePath();
  ctx.fillStyle = 'rgba(250,253,255,.95)'; ctx.fill(); ctx.strokeStyle = 'rgba(12,43,61,.45)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.strokeStyle = '#3b4a55'; ctx.lineWidth = Math.max(1.2, s * 0.09); ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke();
  const hx = -side * 0.32 * Wd, hy = L * 0.14, hr = Math.max(2.5, Wd * 0.2);
  ctx.fillStyle = '#ff5a36'; ctx.beginPath(); ctx.arc(hx, hy, hr * 1.25, 0, 7); ctx.fill();
  ctx.fillStyle = '#123b52'; ctx.beginPath(); ctx.arc(hx, hy, hr * 0.8, 0, 7); ctx.fill();
  ctx.restore();
  const pen = b.auto && b.auto.pen;
  let name = b.name + (b.autopilot ? ' (bağlantı yok)' : '') + (b.dsq ? ' DSQ' : '');
  if (me) label(name, sx, sy - L * 0.75 - 10, '#ffd23f', 14);
  else if (S.cam.s > 2.5 || b.human) label(name, sx, sy - L * 0.7 - 8, b.human ? '#fff' : 'rgba(255,255,255,.8)', b.human ? 12 : 11, b.human ? 800 : 700);
  if (pen) label('ceza dönüşü', sx, sy + L * 0.7 + 10, '#ffd23f', 11, 800);
  else if (b.owes && S.cam.s > 1.5) label('ceza borçlu', sx, sy + L * 0.7 + 10, '#ff8f7a', 11, 700);
}
function drawTrail(b, me) {
  if (b.trail.length < 2) return;
  ctx.lineWidth = me ? 2 : 1.3; ctx.lineCap = 'round';
  for (let i = 1; i < b.trail.length; i++) {
    const a = b.trail[i - 1], c = b.trail[i], [x0, y0] = w2s(a.x, a.y), [x1, y1] = w2s(c.x, c.y);
    ctx.strokeStyle = `rgba(255,255,255,${(i / b.trail.length) * (me ? 0.5 : 0.3)})`;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  const last = b.trail[b.trail.length - 1], [x0, y0] = w2s(last.x, last.y), [x1, y1] = w2s(b.x, b.y);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.lineCap = 'butt';
}
function drawWindBadge(dir, tws, c) {
  const VR = G.VR, r = 38, x = VR.x + VR.w - r - 18, y = VR.y + VR.h - r - 54;
  ctx.fillStyle = 'rgba(8,36,52,.8)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  const v = bvec(dir), t0x = x + v.x * (r - 8), t0y = y + v.y * (r - 8), hx = x - v.x * (r - 12), hy = y - v.y * (r - 12);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(t0x, t0y); ctx.lineTo(hx, hy); ctx.stroke();
  arrowHead(hx, hy, Math.atan2(hy - t0y, hx - t0x), 9, '#fff');
  label('K', x, y - r + 9, 'rgba(255,255,255,.7)', 10, 700);
  label(`${windName(dir)}, ${Math.round(tws)} kn`, x, y + r + 14, '#fff', 13, 800);
  if (c && c.waveH >= 0.05) label(`Dalga ${c.waveH.toFixed(1).replace('.', ',')} m ${compassName(c.waveFrom)}`, x, y + r + 32, 'rgba(255,255,255,.85)', 12, 700);
}
function drawDial(P, c) {
  const { H } = G, coarse = document.body.classList.contains('coarse');
  const R = coarse ? 44 : 54, cx = 16 + R + 6, cy = H - (coarse ? 128 : 48) - R;
  ctx.fillStyle = 'rgba(8,36,52,.8)'; ctx.beginPath(); ctx.arc(cx, cy, R + 6, 0, 7); ctx.fill();
  const wd = P.wd, ang = d => (d - 90) * D2R;
  const inNoGo = Math.abs(P.twa) < UP - 3;
  ctx.fillStyle = inNoGo ? 'rgba(217,52,46,.8)' : 'rgba(217,52,46,.42)';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, ang(wd - UP), ang(wd + UP)); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
  label('K', cx, cy - R + 9, 'rgba(255,255,255,.75)', 10, 700);
  if (c.waveH >= 0.05) { // dalga yönü: mavi küçük ok
    const wv = bvec(c.waveFrom), wx = cx + wv.x * (R - 4), wy = cy + wv.y * (R - 4);
    arrowHead(wx, wy, Math.atan2(-wv.y, -wv.x), 6, '#8fd3ff');
  }
  const v = bvec(wd), ax = cx + v.x * (R + 2), ay = cy + v.y * (R + 2), bx = cx + v.x * (R * 0.45), by = cy + v.y * (R * 0.45);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  arrowHead(bx, by, Math.atan2(by - ay, bx - ax), 7, '#fff');
  const h = bvec(P.hdg);
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(cx - h.x * 8, cy - h.y * 8); ctx.lineTo(cx + h.x * (R - 6), cy + h.y * (R - 6)); ctx.stroke();
  ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 7); ctx.fill();
  const a = Math.abs(P.twa);
  const mode = a < UP - 3 ? 'Ölü bölge' : a < 62 ? 'Orsa' : a < 110 ? 'Apaz' : a < 152 ? 'Geniş apaz' : 'Pupa';
  const tx = cx + R + 16;
  label((P.spd / KN).toFixed(1) + ' kn', tx, cy - 22, '#fff', 24, 800, 'left');
  label(mode + (P.twa >= 0 ? ' · iskele kontra' : ' · sancak kontra'), tx, cy + 2, inNoGo ? '#ff8f7a' : '#ffd23f', 15, 800, 'left');
  label(`Rüzgâr ${Math.round(P.ws)} kn, ${windName(wd)}`, tx, cy + 22, 'rgba(255,255,255,.85)', 12, 600, 'left');
  if (c.waveH >= 0.05) label(`Dalga ${c.waveH.toFixed(1).replace('.', ',')} m, ${compassName(c.waveFrom)}`, tx, cy + 38, 'rgba(255,255,255,.75)', 12, 600, 'left');
}
function drawMinimap(race) {
  const { W } = G, size = W < 600 ? 104 : 150, x0 = W - 10 - size, y0 = G.hudTop;
  ctx.save();
  ctx.fillStyle = 'rgba(8,36,52,.65)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x0, y0, size, size, 12); else ctx.rect(x0, y0, size, size); ctx.fill();
  ctx.clip();
  const c = race.c, b = courseBounds(c, 30), k = Math.min((size - 14) / (b.x1 - b.x0), (size - 14) / (b.y1 - b.y0));
  const ox = x0 + size / 2 - (b.x0 + b.x1) / 2 * k, oy = y0 + size / 2 - (b.y0 + b.y1) / 2 * k, M = p => [ox + p.x * k, oy + p.y * k];
  const land = venueLand(c.venue);
  if (land.length) { ctx.fillStyle = 'rgba(214,203,163,.85)'; ctx.beginPath(); for (const L of land) { L.pts.forEach((p, i) => { const [x, y] = M(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); } ctx.fill(); }
  ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(...M(c.start.p)); ctx.lineTo(...M(c.start.c)); ctx.stroke();
  ctx.strokeStyle = '#8fb8ff'; ctx.beginPath(); ctx.moveTo(...M(c.finish.a)); ctx.lineTo(...M(c.finish.b)); ctx.stroke();
  const P = race.player, nextM = P && P.started && P.leg < race.route.length ? race.route[P.leg] : -1;
  c.marks.forEach((m, i) => { const [x, y] = M(m); ctx.fillStyle = i === nextM ? '#ffd23f' : '#ff6b1a'; ctx.beginPath(); ctx.arc(x, y, i === nextM ? 4.5 : 3.5, 0, 7); ctx.fill(); });
  const Mc = p => { const [x, y] = M(p); return [clamp(x, x0 + 5, x0 + size - 5), clamp(y, y0 + 5, y0 + size - 5)]; };
  for (const bt of race.boats) { if (bt === P) continue; const [x, y] = Mc(bt); ctx.fillStyle = bt.color; ctx.beginPath(); ctx.arc(x, y, bt.human ? 3 : 2.4, 0, 7); ctx.fill(); }
  if (P) { const [x, y] = Mc(P); ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#0c2b3d'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}
function drawOffscreen(T, text) {
  const { W, H } = G;
  const [sx, sy] = w2s(T.x, T.y), m = 46;
  if (sx > m && sx < W - m && sy > G.hudTop && sy < H - m) return;
  const cx = W / 2, cy = H / 2, ang = Math.atan2(sy - cy, sx - cx), hw = W / 2 - m, hh = H / 2 - m - 20;
  const k = Math.min(hw / Math.max(1e-6, Math.abs(Math.cos(ang))), hh / Math.max(1e-6, Math.abs(Math.sin(ang))));
  const x = cx + Math.cos(ang) * k, y = cy + Math.sin(ang) * k;
  arrowHead(x + Math.cos(ang) * 24, y + Math.sin(ang) * 24, ang, 10, '#ffd23f');
  ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(x, y, 17, 0, 7); ctx.fill();
  ctx.font = `800 14px ${FONT_D}`; ctx.fillStyle = '#0c2b3d'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 1);
}
function drawHelpers(race, P) {
  const T = race.target(P);
  if (!race.c.helpers) return;
  const [bx, by] = w2s(P.x, P.y), [tx, ty] = w2s(T.x, T.y);
  ctx.setLineDash([4, 8]); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke(); ctx.setLineDash([]);
  if (P.started && P.leg < race.route.length) {
    const g = race.geom[P.leg], legB = bearing(g.d.x, g.d.y);
    if (Math.abs(norm180(legB - P.wd)) < 65) {
      for (const sgn of [1, -1]) {
        const v = bvec(P.wd + 180 + sgn * UP), e = { x: g.M.x + v.x * 400, y: g.M.y + v.y * 400 };
        drawLineSeg(g.M, e, 'rgba(255,210,63,.7)', [10, 8], 1.8);
      }
    }
  }
}

// ---------- ana çizim ----------
// race: legacy Race (yerel) ya da ağ görünümü; çizim ikisinde de aynı alanları kullanır.
export function drawRace(race, opts = {}) {
  const t = race.t, wind = race.wind;
  drawWater(wind.baseDir(t));
  drawWaves(race.c, t);
  drawPuffs(wind);
  drawLand(race.c.venue);
  const P = opts.noPlayer ? null : race.player, next = P && P.started && P.leg < race.route.length ? race.route[P.leg] : -1;
  const flag = race.postponed ? 'AP' : race.phase === 'race' && race.boats.some(b => b.ocs) && race.t - race.gun < 240 ? 'X' : null;
  drawCourse(race.c, { next, flag });
  if (P && !P.fin) drawHelpers(race, P);
  for (const b of race.boats) drawTrail(b, b === P);
  for (const b of race.boats) if (b !== P) drawBoat(b, false);
  if (P) {
    drawBoat(P, true);
    if (!P.fin) { const T = race.target(P); drawOffscreen(T, next >= 0 ? String(next + 1) : (P.started ? 'B' : 'S')); }
    drawDial(P, race.c); drawMinimap(race);
  } else if (opts.badge) drawWindBadge(wind.baseDir(t), race.c.tws, race.c);
}
export function drawPreview(course, wind, t) {
  drawWater(wind ? wind.baseDir(t) : course.windFrom);
  drawWaves(course, t);
  if (wind) drawPuffs(wind);
  drawLand(course.venue);
  drawCourse(course, { editor: true, next: -1 });
  drawWindBadge(wind ? wind.baseDir(t) : course.windFrom, course.tws, course);
}
export function drawEmpty() { drawWater(45); }
export function resizeCanvas() {
  G.DPR = Math.min(2, window.devicePixelRatio || 1); G.W = innerWidth; G.H = innerHeight;
  cv.width = Math.round(G.W * G.DPR); cv.height = Math.round(G.H * G.DPR);
}
export function beginFrame() { ctx.setTransform(G.DPR, 0, 0, G.DPR, 0, 0); G.VR = viewRect(); }
