// Parkur editörü (legacy editör + yarış yeri, dalga, filo ve kurallar).
import { S, $, cv, store, toast, el } from './state.js';
import { w2s, s2w, fitCourse, fitMap } from './render.js';
import { D2R, norm180, mid } from '../shared/math.js';
import { makePreset, defaultCourse, encodeCourse, decodeCourse, routeError, courseBounds, windName, compassName, applyVenue, protestMode, setProtestMode } from '../shared/course.js';
import { VENUES, getVenue } from '../shared/geo.js';
import { Wind } from '../shared/wind.js';

let hooks = { onBack() { }, onTest() { }, onOpen() { } };
export function setEditorHooks(h) { hooks = h; }

const ed = {};
export function saveCoach() { clearTimeout(ed.t); ed.t = setTimeout(() => store.set('opti.coach', encodeCourse(S.coachCourse)), 400); }
export function rebuildPreviewWind() { S.previewWind = new Wind(S.course); S.previewT = 0; }

export function openEditor() {
  if (!S.coachCourse) { const saved = store.get('opti.coach'); S.coachCourse = (saved && decodeCourse(saved)) || defaultCourse(); }
  if (!S.coachCourse.venue) applyVenue(S.coachCourse, 'mudanya');
  S.course = S.coachCourse; rebuildPreviewWind(); hooks.show('editor'); refreshEditor();
}

function venueOptions() {
  const sel = $('#iVenue');
  if (sel.options.length) return;
  for (const v of VENUES) sel.append(el('option', { value: v.id }, `${v.name} (${v.region})`));
}
function updateVenueNote() {
  const v = getVenue(S.course.venue);
  $('#venueNote').textContent = v ? `Tipik: ${windName(v.wind.from)} ${v.wind.tws} kn${v.wind.localName ? ' (' + v.wind.localName + ')' : ''}, dalga ${String(v.waves.h).replace('.', ',')} m. ${v.note || ''}` : '';
}
export function refreshEditor() {
  const c = S.course;
  venueOptions();
  const set = (id, v) => { $(id).value = v; };
  set('#iVenue', c.venue || 'mudanya');
  set('#iLeg', c.leg || 200); set('#iDir', Math.round(c.windFrom / 5) * 5 % 360); set('#iTws', c.tws); set('#iShift', c.shiftAmp); set('#iPer', c.shiftPeriod);
  set('#iGust', c.gust); set('#iBots', c.bots); set('#iLevel', c.level); set('#iCount', c.countdown); set('#iSpeed', c.speed); $('#iHelp').checked = c.helpers;
  set('#iWaveH', c.waveH || 0); set('#iWaveDir', Math.round((c.waveFrom || 0) / 5) * 5 % 360); set('#iFleet', c.fleet || 10); set('#iProtest', protestMode(c));
  $('#iRoute').value = c.route.map(i => i + 1).join(', ');
  updateOutputs(); renderMarkList(); updateRouteHint(); updateVenueNote();
  $('#bAlign').hidden = Math.abs(norm180(c.windFrom - c.aligned)) < 1;
  for (const b of $('#presets').children) b.setAttribute('aria-pressed', String(b.dataset.p === c.preset));
  $('#bOpen').textContent = S.net && S.net.role === 'ref' ? 'Odaya uygula' : 'Oda aç';
}
function updateOutputs() {
  const c = S.course;
  $('#oLeg').textContent = (c.leg || 200) + ' m';
  $('#oDir').textContent = `${Math.round(c.windFrom)}°, ${windName(c.windFrom)}`;
  $('#oTws').textContent = c.tws + ' kn';
  $('#oShift').textContent = '±' + c.shiftAmp + '°';
  $('#oPer').textContent = c.shiftPeriod + ' sn';
  $('#oGust').textContent = c.gust === 0 ? 'yok' : c.gust + '/10';
  $('#oBots').textContent = c.bots;
  $('#oFleet').textContent = c.fleet || 10;
  $('#oWaveH').textContent = (c.waveH || 0) < 0.05 ? 'düz' : (c.waveH).toFixed(1).replace('.', ',') + ' m';
  $('#oWaveDir').textContent = `${Math.round(c.waveFrom || 0)}°, ${compassName(c.waveFrom || 0)}`;
}
function renderMarkList() {
  const c = S.course;
  const items = c.marks.map((m, i) => {
    const sel = el('select', { 'aria-label': `${i + 1} numaranın dönüş tarafı` },
      el('option', { value: '1' }, 'İskelede bırak'), el('option', { value: '-1' }, 'Sancakta bırak'));
    sel.value = String(m.side); sel.onchange = () => { m.side = +sel.value; saveCoach(); };
    const del = el('button', {}, 'Sil'); del.disabled = c.marks.length < 2; del.onclick = () => deleteMark(i);
    return el('li', {}, el('span', { class: 'num' }, String(i + 1)), sel, del);
  });
  $('#markList').replaceChildren(...items);
}
function updateRouteHint() {
  const c = S.course, err = routeError(c);
  $('#routeHint').textContent = err || ('Start → ' + c.route.map(i => i + 1).join(' → ') + ' → Bitiş');
  $('#routeHint').style.color = err ? 'var(--bad)' : '';
}
function deleteMark(i) {
  const c = S.course; if (c.marks.length < 2) return;
  c.marks.splice(i, 1);
  c.route = c.route.filter(r => r !== i).map(r => r > i ? r - 1 : r).filter((r, k, a) => k === 0 || r !== a[k - 1]);
  c.preset = null; refreshEditor(); saveCoach();
}
function addMark(w) {
  const c = S.course; if (c.marks.length >= 12) { toast('En fazla 12 şamandıra ekleyebilirsin'); return; }
  c.marks.push({ x: Math.round(w.x), y: Math.round(w.y), side: 1 });
  const idx = c.marks.length - 1; if (c.route[c.route.length - 1] !== idx) c.route.push(idx);
  c.preset = null; setAddMode(false); refreshEditor(); saveCoach();
  toast(`${idx + 1} numara eklendi ve rotanın sonuna yazıldı`);
}
export function setAddMode(on) {
  S.edit.add = on; $('#eAdd').setAttribute('aria-pressed', String(on));
  $('#eHint').textContent = on ? 'Şamandırayı koymak istediğin yere dokun.' : 'Şamandıraları, start ve bitiş uçlarını sürükleyerek taşı. Boş suyu sürükleyince harita kayar.';
  cv.style.cursor = on ? 'crosshair' : '';
}
function transformCourse(c, fn) {
  for (const m of c.marks) Object.assign(m, fn(m));
  for (const p of [c.start.p, c.start.c, c.finish.a, c.finish.b]) Object.assign(p, fn(p));
}
function rotateCourse(c, deg) {
  const o = mid(c.start.p, c.start.c), ca = Math.cos(deg * D2R), sa = Math.sin(deg * D2R);
  transformCourse(c, p => ({ x: Math.round(o.x + (p.x - o.x) * ca - (p.y - o.y) * sa), y: Math.round(o.y + (p.x - o.x) * sa + (p.y - o.y) * ca) }));
}
function scaleCourse(c, k) {
  const o = mid(c.start.p, c.start.c);
  for (const m of c.marks) { m.x = Math.round(o.x + (m.x - o.x) * k); m.y = Math.round(o.y + (m.y - o.y) * k); }
  const fm = mid(c.finish.a, c.finish.b), nf = { x: o.x + (fm.x - o.x) * k, y: o.y + (fm.y - o.y) * k }, dx = nf.x - fm.x, dy = nf.y - fm.y;
  for (const p of [c.finish.a, c.finish.b]) { p.x = Math.round(p.x + dx); p.y = Math.round(p.y + dy); }
}
function hitTest(sx, sy) {
  const c = S.course, items = [...c.marks, c.start.p, c.start.c, c.finish.a, c.finish.b];
  let best = null, bd = 22;
  for (const it of items) { const [x, y] = w2s(it.x, it.y), d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = it; } }
  return best;
}
function applyPreset(type) {
  const cc = S.course; cc.preset = type; Object.assign(cc, makePreset(type, cc.windFrom, cc.leg || 200)); cc.aligned = cc.windFrom;
}
export function bindEditor() {
  const c = () => S.course;
  const rng = (id, fn) => $(id).addEventListener('input', e => { fn(+e.target.value); updateOutputs(); saveCoach(); });
  rng('#iLeg', v => { const cc = c(), old = cc.leg || 200; cc.leg = v; scaleCourse(cc, v / old); updateRouteHint(); });
  rng('#iDir', v => { const cc = c(); cc.windFrom = v; $('#bAlign').hidden = Math.abs(norm180(v - cc.aligned)) < 1; });
  rng('#iTws', v => { c().tws = v; });
  rng('#iShift', v => { c().shiftAmp = v; });
  rng('#iPer', v => { c().shiftPeriod = v; });
  rng('#iGust', v => { c().gust = v; });
  rng('#iBots', v => { c().bots = v; });
  rng('#iFleet', v => { c().fleet = v; });
  rng('#iWaveH', v => { c().waveH = v; });
  rng('#iWaveDir', v => { c().waveFrom = v; });
  $('#iVenue').onchange = e => {
    const cc = c(); applyVenue(cc, e.target.value); applyPreset(cc.preset || 'trap');
    refreshEditor(); rebuildPreviewWind(); fitCourse(); saveCoach();
    toast(`${getVenue(cc.venue).name}: tipik rüzgâr ve dalga yüklendi`);
  };
  $('#iLevel').onchange = e => { c().level = +e.target.value; saveCoach(); };
  $('#iCount').onchange = e => { c().countdown = +e.target.value; saveCoach(); };
  $('#iSpeed').onchange = e => { c().speed = +e.target.value; saveCoach(); };
  $('#iHelp').onchange = e => { c().helpers = e.target.checked; saveCoach(); };
  $('#iProtest').onchange = e => { setProtestMode(c(), e.target.value); saveCoach(); };
  $('#bAlign').onclick = () => { const cc = c(); rotateCourse(cc, norm180(cc.windFrom - cc.aligned)); cc.aligned = cc.windFrom; $('#bAlign').hidden = true; rebuildPreviewWind(); fitCourse(); saveCoach(); };
  $('#bSeed').onclick = () => { c().seed = (Math.random() * 1e9) | 0; rebuildPreviewWind(); saveCoach(); toast('Yeni rüzgâr deseni hazır'); };
  for (const b of $('#presets').children) b.onclick = () => { applyPreset(b.dataset.p); refreshEditor(); rebuildPreviewWind(); fitCourse(); saveCoach(); };
  $('#iRoute').addEventListener('input', e => {
    const cc = c(), nums = e.target.value.split(/[^0-9]+/).filter(Boolean).map(n => +n - 1);
    if (nums.some(n => n < 0 || n >= cc.marks.length)) { $('#routeHint').textContent = `Rotada yalnızca 1 ile ${cc.marks.length} arası numaralar olabilir.`; $('#routeHint').style.color = 'var(--bad)'; return; }
    cc.route = nums; cc.preset = null; updateRouteHint(); saveCoach();
  });
  $('#eAdd').onclick = () => setAddMode(!S.edit.add);
  $('#eFit').onclick = () => fitCourse();
  $('#eMap').onclick = () => fitMap();
  $('#eBack').onclick = () => { setAddMode(false); hooks.onBack(); };
  $('#bTest').onclick = () => { const err = routeError(c()); $('#edErr').textContent = err; if (!err) hooks.onTest(); };
  $('#bOpen').onclick = () => { const err = routeError(c()); $('#edErr').textContent = err; if (!err) { store.set('opti.coach', encodeCourse(S.coachCourse)); hooks.onOpen(); } };

  // ---- canvas: sürükle, kaydır, yakınlaştır (editörde) / yalnızca kaydır (hakem ve izleme) ----
  const panModes = new Set(['editor', 'ref', 'wait', 'lobby']);
  cv.addEventListener('pointerdown', e => {
    if (!panModes.has(S.mode)) return;
    cv.setPointerCapture(e.pointerId); S.edit.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (S.edit.pointers.size === 2) {
      const [a, b] = [...S.edit.pointers.values()];
      S.edit.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: S.cam.s }; S.edit.drag = null; S.edit.pan = null; return;
    }
    const hit = S.mode === 'editor' ? hitTest(e.clientX, e.clientY) : null;
    if (S.mode === 'editor' && S.edit.add && !hit) { addMark(s2w(e.clientX, e.clientY)); return; }
    if (hit) { S.edit.drag = hit; cv.style.cursor = 'grabbing'; }
    else S.edit.pan = { sx: e.clientX, sy: e.clientY, cx: S.cam.x, cy: S.cam.y };
  });
  cv.addEventListener('pointermove', e => {
    if (!panModes.has(S.mode)) return;
    if (S.edit.pointers.has(e.pointerId)) S.edit.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (S.edit.pinch && S.edit.pointers.size === 2) {
      const [a, b] = [...S.edit.pointers.values()];
      S.cam.s = Math.max(0.05, Math.min(14, S.edit.pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / S.edit.pinch.d)); return;
    }
    if (S.edit.drag) { const w = s2w(e.clientX, e.clientY); S.edit.drag.x = Math.round(w.x); S.edit.drag.y = Math.round(w.y); S.course.preset = null; return; }
    if (S.edit.pan) { S.cam.x = S.edit.pan.cx - (e.clientX - S.edit.pan.sx) / S.cam.s; S.cam.y = S.edit.pan.cy - (e.clientY - S.edit.pan.sy) / S.cam.s; return; }
    if (S.mode === 'editor' && !S.edit.add) cv.style.cursor = hitTest(e.clientX, e.clientY) ? 'grab' : '';
  });
  const up = e => {
    if (!panModes.has(S.mode)) return;
    S.edit.pointers.delete(e.pointerId); if (S.edit.pointers.size < 2) S.edit.pinch = null;
    if (S.edit.drag) {
      S.edit.drag = null; cv.style.cursor = '';
      if (S.previewWind) S.previewWind.bounds = courseBounds(S.course, 220);
      updateRouteHint(); for (const b of $('#presets').children) b.setAttribute('aria-pressed', 'false'); saveCoach();
    }
    S.edit.pan = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    if (panModes.has(S.mode)) {
      const before = s2w(e.clientX, e.clientY); S.cam.s = Math.max(0.05, Math.min(14, S.cam.s * Math.exp(-e.deltaY * 0.0015)));
      const after = s2w(e.clientX, e.clientY); S.cam.x += before.x - after.x; S.cam.y += before.y - after.y;
    } else if (S.mode === 'race') S.zoom = Math.max(0.35, Math.min(2.5, S.zoom * Math.exp(-e.deltaY * 0.0015)));
  }, { passive: false });
}
