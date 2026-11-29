// İstemci giriş noktası: ekranlar, tek başına yarış, çok oyunculu oturum, girdiler, HUD.
import { S, G, $, store, toast, fmt, sideWord, el } from './state.js';
import { beginFrame, resizeCanvas, drawRace, drawPreview, drawEmpty, fitCourse, baseScale } from './render.js';
import { bindEditor, openEditor, setEditorHooks, rebuildPreviewWind, refreshEditor } from './editor.js';
import { bindReferee, renderRefRoom, renderCond, refStatusText, renderIncidents, renderRefTable, refAction } from './referee.js';
import { NetClient, NetGame } from './net.js';
import { Race } from '../shared/race.js';
import { defaultCourse, makePreset, decodeCourse, encodeCourse, windName, compassName, protestMode } from '../shared/course.js';
import { getVenue } from '../shared/geo.js';
import { DT, UP, bvec, clamp, dist } from '../shared/math.js';

// ================= ekranlar =================
const SCREENS = ['menu', 'editor', 'lobby', 'hud', 'results', 'ref', 'wait'];
function show(mode) {
  S.mode = mode;
  for (const id of SCREENS) $('#' + id).hidden = true;
  const map = { menu: 'menu', editor: 'editor', lobby: 'lobby', race: 'hud', ref: 'ref', wait: 'wait' };
  $('#' + map[mode]).hidden = false;
  if (mode === 'race') $('#results').hidden = !S.resultsShown;
  if (mode === 'editor' || mode === 'lobby' || mode === 'ref' || mode === 'wait') fitCourse();
  const net = S.game && S.game.kind === 'net';
  $('#bPause').hidden = net;
}
setEditorHooks({
  show,
  onBack: () => { if (S.net && S.net.role === 'ref') enterRef(); else show('menu'); },
  onTest: () => startSolo(true),
  onOpen: () => {
    const code = encodeCourse(S.coachCourse);
    if (S.net && S.net.role === 'ref') { refAction('setCourse', { course: code }); refAction('setFleet', { fleet: S.coachCourse.fleet || 10 }); enterRef(); toast('Parkur odaya uygulandı'); }
    else createRoom(code, S.coachCourse.fleet || 10);
  }
});

// ================= tek başına (yerel) yarış =================
function openLobby(from) {
  S.lobbyFrom = from; rebuildPreviewWind();
  const c = S.course, lv = ['kolay', 'orta', 'zor'][c.level];
  $('#facts').replaceChildren(...factList(c, [['Rakipler', c.bots ? `${c.bots} sanal yelkenci (${lv})` : 'yok, tek başına'], ['Start', `${fmt(c.countdown)} geri sayım`]]).flat());
  $('#iName').value = store.get('opti.name') || '';
  show('lobby');
}
function factList(c, extra = []) {
  const v = getVenue(c.venue);
  const rows = [
    ['Yer', v ? `${v.name}, ${v.region}` : 'serbest su'],
    ['Rüzgâr', `${Math.round(c.tws)} kn ${windName(c.windFrom)} (${compassName(c.windFrom)})`],
    ['Salınım', c.shiftAmp ? `±${Math.round(c.shiftAmp)}°, ${Math.round(c.shiftPeriod)} sn` : 'yok'],
    ['Dalga', (c.waveH || 0) >= 0.05 ? `${c.waveH.toFixed(1).replace('.', ',')} m, ${compassName(c.waveFrom)}` : 'düz su'],
    ['Rota', 'Start, ' + c.route.map(i => i + 1).join(', ') + ', Bitiş'],
    ['Kurallar', { ref: 'yol hakkı açık, protestolara hakem karar verir', auto: 'yol hakkı açık, protestolara sistem karar verir', off: 'yol hakkı ve protesto kapalı' }[protestMode(c)]],
    ...extra
  ];
  return rows.map(([k, val]) => [el('dt', {}, k), el('dd', {}, val)]);
}
function startSolo(asCoach) {
  const name = asCoach ? 'Antrenör' : ($('#iName').value.trim() || 'Sen');
  if (!asCoach) store.set('opti.name', name);
  if (asCoach) S.course = S.coachCourse;
  const race = new Race(S.course, { player: name.slice(0, 14), trails: true, autoHearing: true });
  S.game = { kind: 'solo', race };
  S.from = asCoach ? 'editor' : 'lobby'; S.zoom = 1; S.paused = false; S.resultsShown = false; S.finalResults = null;
  S.banner = { text: '', cls: '', until: 0 };
  const P = race.player; S.cam.x = P.x; S.cam.y = P.y; S.cam.s = baseScale();
  show('race'); banner('Geri sayım başladı. Start hattının altında kal.', '', 3);
  updateHud(); if (document.activeElement) document.activeElement.blur();
}
function leaveSolo() {
  S.game = null; S.resultsShown = false; $('#results').hidden = true;
  if (S.from === 'editor') openEditor(); else openLobby(S.lobbyFrom || 'quick');
}
function stepSolo(r, dt, inp) {
  r.acc = (r.acc || 0) + dt; let n = 0;
  const inputs = { [r.player.id]: inp };
  while (r.acc >= DT && n < 14) { r.step(DT, inputs); r.acc -= DT; n++; inp.turn = false; inp.penalty = false; inp.protest = false; }
  if (n >= 14) r.acc = 0;
}

// ================= çok oyunculu oturum =================
const SESSION_KEY = 'opti.session';
function saveSession() { const n = S.net; store.set(SESSION_KEY, JSON.stringify({ role: n.role, code: n.code, token: n.token, name: n.name, at: Date.now() })); }
function clearSession() { store.del(SESSION_KEY); }
function loadSession() { try { const s = JSON.parse(store.get(SESSION_KEY)); return s && Date.now() - s.at < 12 * 3600e3 ? s : null; } catch (e) { return null; } }

function startNet(sess) {
  if (S.net) S.net.client.close();
  const n = S.net = { ...sess, room: null, created: null, game: null, incidents: [], lastRud: 0, joined: false };
  n.client = new NetClient(onNetMessage, ok => {
    $('#conn').hidden = ok;
    // Hiç bağlanamadıysak sonsuza kadar deneme: kullanıcıya açıkça söyle.
    if (!ok && !n.joined && n.client.retry >= 2) {
      const msg = 'Çok oyunculu sunucuya ulaşılamadı. Tek başına antrenman yine de çalışır.';
      const inEditor = S.mode === 'editor';
      leaveNet(true);
      if (inEditor) $('#edErr').textContent = msg; else { show('menu'); openJoinBox(); $('#joinErr').textContent = msg; }
    }
  });
  n.client.hello = () => {
    if (n.role === 'ref') return n.token ? { type: 'refJoin', code: n.code, token: n.token } : { type: 'create', course: n.course, fleet: n.fleet };
    return { type: 'join', code: n.code, name: n.name, token: n.token || undefined };
  };
  n.client.connect();
}
function createRoom(course, fleet) { startNet({ role: 'ref', course, fleet, code: null, token: null, name: 'Hakem' }); }
function joinRoom(code, name) { const s = loadSession(); startNet({ role: 'player', code, name, token: s && s.code === code && s.role === 'player' ? s.token : null }); }
function leaveNet(silent) {
  if (!S.net) return;
  if (!silent) S.net.client.send({ type: 'leave' });
  setTimeout(() => { if (S.net) S.net.client.close(); S.net = null; }, silent ? 0 : 150);
  clearSession(); S.game = null; S.resultsShown = false; $('#results').hidden = true; $('#conn').hidden = true;
  if (location.search.includes('oda=')) history.replaceState(null, '', location.pathname);
}
function setRoomCourse(code) {
  if (S.net.courseCode === code) return;
  S.net.courseCode = code; const c = decodeCourse(code); if (!c) return;
  S.course = c; S.net.courseVenue = c.venue; rebuildPreviewWind();
  if (S.mode === 'ref' || S.mode === 'wait') fitCourse();
}
function enterRef() { show('ref'); if (S.net.room) renderRefRoom(S.net.room, S.net.created); }
function enterWait() { S.game = null; show('wait'); renderWait(); }

function onNetMessage(m) {
  const n = S.net; if (!n) return;
  switch (m.type) {
    case 'created':
      n.code = m.code; n.token = m.token; n.created = m; n.joined = true; saveSession();
      renderRefRoom(n.room, m);
      if (!m.rejoin) toast(`Oda açıldı: ${m.code}`);
      if (!m.rejoin || S.mode !== 'editor') enterRef();
      break;
    case 'joined':
      n.pid = m.pid; n.token = m.token; n.name = m.name; n.joined = true; saveSession(); store.set('opti.name', m.name);
      if (!n.game) enterWait();
      break;
    case 'room': {
      const prev = n.room; n.room = m; setRoomCourse(m.course);
      if (m.phase === 'lobby' && n.game) { n.game = null; S.game = null; S.finalResults = null; S.resultsShown = false; $('#results').hidden = true; if (n.role === 'player') enterWait(); }
      if (m.phase === 'lobby' && !n.game) S.course && Object.assign(S.course, m.cond);
      if (n.role === 'ref') { renderRefRoom(m, null); if (!prev && S.mode !== 'editor') enterRef(); }
      else if (S.mode === 'wait') renderWait();
      break;
    }
    case 'cond':
      if (S.course && !n.game) Object.assign(S.course, m.cond);
      if (n.room) n.room.cond = m.cond;
      if (n.role === 'ref') renderCond(m.cond);
      else if (S.mode === 'wait') renderWait();
      break;
    case 'race': {
      n.game = new NetGame(m, n.role === 'player' ? n.pid : null); n.game.setIncidents(n.incidents = []);
      S.finalResults = null; S.resultsShown = false; $('#results').hidden = true;
      const me = n.game.r.player;
      if (me) {
        S.game = { kind: 'net', race: n.game.r, net: n.game };
        S.zoom = 1; S.banner = { text: '', cls: '', until: 0 }; S.cam.s = baseScale();
        if (S.mode !== 'race') { show('race'); banner('Geri sayım başladı. Start hattının altında kal.', '', 3); }
        if (document.activeElement) document.activeElement.blur();
      } else if (n.role === 'player') { S.game = null; if (S.mode !== 'wait') enterWait(); else renderWait(); }
      break;
    }
    case 'snap':
      if (n.game) {
        const first = !n.game.last; n.game.onSnap(m, performance.now());
        const P = n.game.r.player;
        if (first && P) { const a = m.b.find(x => x[0] === P.id); if (a) { S.cam.x = a[1]; S.cam.y = a[2]; } }
      }
      break;
    case 'ev':
      if (n.game) for (const [type, id, extra] of m.list) handleEvent({ type, b: id == null ? null : n.game.r.boats.find(b => b.id === id), ...extra }, n.game.r);
      break;
    case 'inc':
      n.incidents = m.list; if (n.game) n.game.setIncidents(m.list);
      if (n.role === 'ref') renderIncidents(m.list, n.game, true);
      break;
    case 'results':
      S.finalResults = m.list;
      if (S.game && S.game.kind === 'net' && S.mode === 'race') showResults();
      break;
    case 'error':
      if (m.code === 'noRoom' || m.code === 'replaced') {
        const msg = m.msg; leaveNet(true); show('menu'); openJoinBox(); $('#joinErr').textContent = msg; return;
      }
      if (!n.joined) { const msg = m.msg; leaveNet(true); show('menu'); openJoinBox(); $('#joinErr').textContent = msg; return; }
      toast(m.msg);
      break;
    case 'closed':
      leaveNet(true); show('menu'); toast(m.msg || 'Oda kapandı');
      break;
  }
}

function renderWait() {
  const n = S.net; if (!n) return;
  const code = n.code || '';
  $('#wtTitle').textContent = `Oda ${code.slice(0, 3)} ${code.slice(3)}`;
  const room = n.room;
  let st = 'Odaya bağlanılıyor…';
  if (room) {
    if (room.phase === 'lobby') st = `Merhaba ${n.name}! Hakemin start vermesini bekliyorsun.`;
    else if (room.phase === 'running') st = 'Yarış sürüyor, izliyorsun. Sonraki yarışta sen de yarışacaksın.';
    else st = 'Yarış bitti. Hakem yeni yarışı başlatınca otomatik katılırsın.';
    if (!room.refOnline) st += ' (Hakemin bağlantısı yok.)';
  }
  $('#wtStatus').textContent = st;
  if (S.course) $('#wtFacts').replaceChildren(...factList(S.course).flat());
  const ps = room ? room.players : [];
  $('#wtPlayers').replaceChildren(...ps.map(p => el('li', { class: p.online ? '' : 'off' }, el('span', { class: 'dot', style: `background:${p.color}` }), p.name + (p.pid === n.pid ? ' (sen)' : '') + (p.online ? '' : ' (bağlantı yok)'))));
}

// ================= olaylar ve bantlar =================
function banner(text, cls = '', secs = 2.5) { S.banner = { text, cls, until: performance.now() + secs * 1000 }; }
function renderBanner(sticky) {
  const b = $('#banner'); let { text, cls, until } = S.banner;
  if (sticky) { text = sticky.text; cls = sticky.cls; } else if (performance.now() > until) text = '';
  if (!text || S.resultsShown) { b.hidden = true; return; }
  if (b.textContent !== text) b.textContent = text;
  b.className = cls; b.hidden = false;
}
function handleEvent(e, r) {
  const P = r.player; if (!P) return;
  const nm = id => { const b = r.boats.find(x => x.id === id); return b ? b.name : 'Bir tekne'; };
  switch (e.type) {
    case 'gun': if (!P.ocs) banner('Start!', 'good', 1.6); return;
    case 'postpone': banner('Start ertelendi (AP flaması). Sayım durdu, hattın altında bekle.', '', 3.5); return;
    case 'sequence': banner('Yeni start sayımı başladı!', 'good', 2.5); return;
    case 'recall': banner('Genel geri çağırma! Hattın altına dön, yeni sayım başladı.', 'bad', 4); return;
    case 'rulesMode': banner(e.mode === 'off' ? 'Hakem yol hakkı ve protestoyu kapattı.' : e.mode === 'auto' ? 'Protestolara artık sistem karar veriyor.' : 'Protestolara artık hakem karar veriyor.', '', 3); return;
  }
  if (e.type === 'incident' && e.other === P.id) { banner(`${nm(e.b.id)} sana yol vermedi. Protesto için X.`, '', 3.5); return; }
  if (e.type === 'protest' && e.from === P.id) { banner('Protestonu bildirdin.', 'good', 2); return; }
  if (!e.b || e.b !== P) return;
  switch (e.type) {
    case 'ocsClear': banner('Tamam. Şimdi start hattını geç.', '', 2.2); break;
    case 'start': banner('Start aldın, iyi yarışlar!', 'good', 2); break;
    case 'rounded': banner(`${e.mark + 1} numara tamam`, 'good', 1.6); break;
    case 'wrongSide': banner(`Yanlış taraf! ${e.mark + 1} numarayı ${sideWord(r.marks[e.mark].side)} bırakmalısın.`, 'bad', 3.2); break;
    case 'finish': banner(`Bitiş! ${e.place}. oldun`, 'good', 2.5); setTimeout(showResults, 1800); break;
    case 'incident': banner(`${e.text || 'Kural ihlali.'} C ile ${e.rule === '31' ? '360°' : '720°'} ceza dönüşü at.`, 'bad', 4.5); break;
    case 'protest': banner(`${nm(e.from)} seni protesto etti! Ceza dönüşü (C) atmazsan hakeme gider.`, 'bad', 3.5); break;
    case 'penaltyDone': banner('Ceza dönüşü tamam.', 'good', 2); break;
    case 'hearing': banner('Olay hakeme gitti.', '', 2.5); break;
    case 'decision': banner(e.verdict === 'dsq' ? 'Hakem kararı: diskalifiye (DSQ).' : 'Hakem protestoyu reddetti.', e.verdict === 'dsq' ? 'bad' : 'good', 3.5); break;
  }
}

// ================= yarış döngüsü (yerel ve ağ) =================
function currentInput() {
  const I = S.input;
  return { rud: ((I.l || I.tl) ? -1 : 0) + ((I.r || I.tr) ? 1 : 0), turn: I.turn, penalty: I.pen, protest: I.prot };
}
function raceTick(dt) {
  const g = S.game, r = g.race, P = r.player;
  const inp = currentInput(); S.input.turn = false; S.input.pen = false; S.input.prot = false;
  if (g.kind === 'solo') {
    if (!S.paused && !r.done) {
      stepSolo(r, dt * r.c.speed, inp);
      if (r.boats.every(b => b.fin) || (P.fin && r.t - r.gun - P.finT > 240) || r.t - r.gun > 1800) r.done = true;
    }
    for (const e of r.events) handleEvent(e, r);
    r.events.length = 0;
  } else {
    const n = S.net, now = performance.now();
    if (inp.rud !== n.lastRud) { n.client.send({ type: 'input', rud: inp.rud }); n.lastRud = inp.rud; g.net.record(now, { rud: inp.rud }); }
    if (inp.turn) { n.client.send({ type: 'input', turn: true }); g.net.record(now, { rud: inp.rud, turn: true }); }
    if (inp.penalty) n.client.send({ type: 'input', penalty: true });
    if (inp.protest) n.client.send({ type: 'input', protest: true });
    g.net.update(now, dt, n.client.rtt);
  }
  const now = performance.now();
  if (!P.fin && !S.paused && Math.abs(P.twa) < UP - 10 && P.spd < 0.7 && !P.auto && now - S.lastNoGo > 7000 && r.t > 3) {
    S.lastNoGo = now; banner('Rüzgârın içinde kaldın. Dümeni bir yana kır, yelken dolsun.', '', 2.6);
  }
  let sticky = null;
  if (S.paused) sticky = { text: 'Duraklatıldı. Devam için P ya da II', cls: '' };
  else if (r.postponed) sticky = { text: 'Start ertelendi (AP). Hakemin yeni sayımını bekle.', cls: '' };
  else if (r.phase === 'race' && P.ocs) sticky = { text: 'Erken çıkış! Start hattının altına dön, sonra yeniden geç.', cls: 'bad' };
  else if (r.phase === 'pre' && r.lineSide(P) > 0) sticky = { text: 'Hattın üstündesin! Sayım bitmeden altına dön.', cls: '' };
  renderBanner(sticky);
  const look = bvec(P.hdg), k = 1 - Math.exp(-dt * 3);
  S.cam.x += (P.x + look.x * 10 - S.cam.x) * k; S.cam.y += (P.y + look.y * 10 - S.cam.y) * k;
  S.cam.s = baseScale() * S.zoom;
  S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 0.12; updateHud(); if (S.resultsShown) updateResults(); }
}
function incidentsOf(g) { return g.kind === 'solo' ? g.race.incidents : (S.net ? S.net.incidents : []); }
function updateHud() {
  const g = S.game, r = g.race, P = r.player;
  const tEl = $('#hTime'), nEl = $('#hNext'), pEl = $('#hPos');
  if (r.postponed) tEl.replaceChildren(el('small', {}, 'Start'), el('b', {}, 'AP'));
  else if (r.phase === 'pre') tEl.replaceChildren(el('small', {}, "Start'a"), el('b', {}, fmt(Math.ceil(r.gun - r.t))));
  else tEl.replaceChildren(el('small', {}, 'Süre'), el('b', {}, fmt(P.fin ? P.finT : r.t - r.gun)));
  let small, big;
  if (P.fin) { small = 'Yarış'; big = 'Bitirdin'; }
  else if (!P.started) { if (P.ocs) { small = 'Önce'; big = 'Hattın altına dön'; } else { small = `Hedef, ${Math.round(dist(P, r.sMid))} m`; big = 'Start hattını geç'; } }
  else if (P.leg < r.route.length) { const mi = r.route[P.leg]; small = `Sonraki şamandıra, ${Math.round(dist(P, r.marks[mi]))} m`; big = `${mi + 1} numara, ${sideWord(r.marks[mi].side)} bırak`; }
  else { small = `Son ayak, ${Math.round(dist(P, r.fMid))} m`; big = 'Bitiş çizgisi'; }
  nEl.replaceChildren(el('small', {}, small), el('b', {}, big));
  pEl.replaceChildren(el('small', {}, 'Sıra'), el('b', {}, `${r.ranked.indexOf(P) + 1}/${r.boats.length}`));
  $('#tTurn').textContent = Math.abs(P.twa) < 90 ? 'Tiramola' : 'Kavança';
  const turning = P.auto && P.auto.pen;
  const owes = g.kind === 'solo' ? P.owed.length > 0 : !!P.owes;
  $('#bPen').hidden = !owes || turning || P.fin;
  $('#bProt').hidden = !incidentsOf(g).some(i => i.other === P.id && i.status === 'open' && !i.protest && r.t <= i.deadline);
}

// ================= sonuçlar =================
function liveList(r) {
  return r.ranked.map(b => ({ id: b.id, name: b.name, color: b.color, human: b.human, fin: b.fin, finT: b.finT, code: b.dsq ? 'DSQ' : '' }));
}
function resultRows(list, done) {
  const winner = list.find(x => x.fin && x.code !== 'DSQ');
  let place = 0;
  return list.map(x => {
    const ok = x.fin && x.code !== 'DSQ';
    if (ok) place++;
    return {
      ...x, place: ok ? String(place) : '',
      time: x.code === 'DSQ' ? 'DSQ' : x.fin ? fmt(x.finT) : (done ? (x.code || 'DNF') : 'yarışıyor'),
      gap: ok && winner && x !== winner ? '+' + fmt(x.finT - winner.finT) : ''
    };
  });
}
function showResults() {
  if (S.mode !== 'race' || !S.game) return;
  S.resultsShown = true; $('#results').hidden = false; updateResults();
  const net = S.game.kind === 'net';
  $('#rAgain').hidden = net; $('#rBack').textContent = net ? 'Kapat' : 'Parkura dön';
  (net ? $('#rBack') : $('#rAgain')).focus();
}
function updateResults() {
  const g = S.game, r = g.race, P = r.player;
  const done = !!S.finalResults || !!r.done;
  const list = S.finalResults || (g.kind === 'solo' ? r.results() : liveList(r));
  const rows = resultRows(list, done), me = rows.find(x => x.id === P.id), win = rows.find(x => x.place === '1');
  if (me && me.place) {
    $('#rTitle').textContent = me.place === '1' ? 'Birinci geldin!' : `${me.place}. oldun`;
    $('#rSub').textContent = `${fmt(me.finT)} sürede bitirdin` + (me.place !== '1' && win ? `, birinciden ${fmt(me.finT - win.finT)} geride.` : '.') + (g.kind === 'net' && !done ? ' Diğerleri hâlâ yarışıyor.' : '');
  } else {
    $('#rTitle').textContent = me && me.code === 'DSQ' ? 'Diskalifiye (DSQ)' : 'Yarış bitti';
    $('#rSub').textContent = me && me.code === 'DSQ' ? 'Protesto hakem tarafından kabul edildi.' : '';
  }
  $('#rBody').replaceChildren(...rows.map(x => el('tr', { class: x.id === P.id ? 'me' : '' },
    el('td', {}, x.place), el('td', {}, el('span', { class: 'sw', style: `background:${x.color}` }), x.name + (x.id === P.id ? ' (sen)' : '')),
    el('td', {}, x.time), el('td', {}, x.gap))));
}
function refTableRows(g) {
  if (S.finalResults) return resultRows(S.finalResults, true).map(x => ({ ...x, status: x.time + (x.gap ? ' ' + x.gap : '') }));
  if (!g) return [];
  const r = g.r;
  return resultRows(liveList(r), false).map((x, i) => {
    const b = r.boats.find(q => q.id === x.id);
    let status = x.time;
    if (!b.fin) status = b.ocs ? 'Erken çıkış (OCS)' : !b.started ? (r.phase === 'pre' ? 'Start bekliyor' : 'Start etmedi') : b.leg < r.route.length ? `${r.route[b.leg] + 1} numaraya gidiyor` : 'Bitişe gidiyor';
    if (b.autopilot) status += ' · bağlantı yok';
    if (b.owes) status += ' · ceza borçlu';
    return { ...x, place: b.fin ? x.place : String(i + 1), status };
  });
}

// ================= ana döngü =================
function newAttract() {
  const c = defaultCourse(); c.windFrom = 225; c.bots = 8; c.level = 2; c.gust = 6; c.countdown = 12; c.waveH = 0.3; c.waveFrom = 225; c.venue = null; c.rules = false;
  Object.assign(c, makePreset('trap', c.windFrom, 180));
  S.attract = new Race(c, { trails: true });
  const b = S.attract.boats[0]; S.cam.x = b.x; S.cam.y = b.y;
}
let refT = 0;
function tick(dt) {
  S.clock += dt;
  if (S.mode === 'menu') {
    if (!S.attract) newAttract();
    const r = S.attract; r.acc = (r.acc || 0) + dt * 2.5; let n = 0;
    while (r.acc >= DT && n < 30) { r.step(DT, null); r.acc -= DT; n++; } if (n >= 30) r.acc = 0;
    if (r.boats.every(b => b.fin) || r.t > 700) newAttract();
    const lead = S.attract.ranked[0], k = 1 - Math.exp(-dt * 1.2);
    S.cam.x += (lead.x - S.cam.x) * k; S.cam.y += (lead.y - S.cam.y) * k; S.cam.s = clamp(Math.min(G.W, G.H) / 150, 2.4, 6);
    return;
  }
  if (S.mode === 'race' && S.game) { raceTick(dt); return; }
  const ng = S.net && S.net.game;
  if ((S.mode === 'ref' || S.mode === 'wait') && ng) ng.update(performance.now(), dt, S.net.client.rtt);
  else if (S.previewWind && (S.mode === 'editor' || S.mode === 'lobby' || S.mode === 'ref' || S.mode === 'wait')) { S.previewT += dt; S.previewWind.update(dt, S.previewT); }
  if (S.mode === 'ref' && S.net) {
    refT -= dt;
    if (refT <= 0) { refT = 0.25; $('#rfStatus').textContent = refStatusText(S.net.room, ng); renderRefTable(refTableRows(ng)); }
  }
}
function draw() {
  beginFrame();
  const ng = S.net && S.net.game;
  if (S.mode === 'menu' && S.attract) drawRace(S.attract, { noPlayer: true });
  else if (S.mode === 'race' && S.game) drawRace(S.game.race);
  else if ((S.mode === 'ref' || S.mode === 'wait') && ng && ng.last) drawRace(ng.r, { noPlayer: true, badge: true });
  else if (S.course && S.mode !== 'menu') drawPreview(S.course, S.previewWind, S.previewT);
  else drawEmpty();
}
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  tick(dt); draw(); requestAnimationFrame(frame);
}
function resize() {
  resizeCanvas();
  G.hudTop = ($('.hud-top').getBoundingClientRect().top || 10) + 64;
  const mm = G.W < 600 ? 104 : 150;
  $('.hud-side').style.top = (G.hudTop + mm + 12) + 'px';
  if (S.mode === 'editor' || S.mode === 'lobby') fitCourse();
}

// ================= girdiler =================
function bindInput() {
  const keys = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
  addEventListener('keydown', e => {
    if (S.mode !== 'race' || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (keys[e.code]) { S.input[keys[e.code]] = true; e.preventDefault(); }
    else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { if (!e.repeat) S.input.turn = true; e.preventDefault(); }
    else if (e.code === 'KeyC') { if (!e.repeat) S.input.pen = true; }
    else if (e.code === 'KeyX') { if (!e.repeat) S.input.prot = true; }
    else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    else if (e.code === 'Equal' || e.code === 'NumpadAdd') S.zoom = clamp(S.zoom * 1.2, 0.35, 2.5);
    else if (e.code === 'Minus' || e.code === 'NumpadSubtract') S.zoom = clamp(S.zoom / 1.2, 0.35, 2.5);
  });
  addEventListener('keyup', e => { if (keys[e.code]) S.input[keys[e.code]] = false; });
  addEventListener('blur', () => { S.input.l = S.input.r = S.input.tl = S.input.tr = false; });
  const hold = (id, k) => {
    const b = $(id), on = e => { e.preventDefault(); S.input[k] = true; b.classList.add('active'); try { b.setPointerCapture(e.pointerId); } catch (x) { } };
    const off = () => { S.input[k] = false; b.classList.remove('active'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', e => e.preventDefault());
  };
  hold('#tL', 'tl'); hold('#tR', 'tr');
  $('#tTurn').addEventListener('pointerdown', e => { e.preventDefault(); S.input.turn = true; });
  $('#bPen').onclick = () => { S.input.pen = true; };
  $('#bProt').onclick = () => { S.input.prot = true; };
  addEventListener('touchstart', () => document.body.classList.add('coarse'), { once: true, passive: true });
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('coarse');
}
function togglePause() {
  if (S.mode !== 'race' || S.resultsShown || !S.game || S.game.kind !== 'solo') return;
  S.paused = !S.paused; $('#bPause').textContent = S.paused ? '▶' : 'II';
}

// ================= menü ve bağlantılar =================
function openJoinBox() { $('#joinBox').hidden = false; $('#mJoin').setAttribute('aria-expanded', 'true'); }
function codeFromText(text) {
  const t = String(text).trim();
  const m = t.match(/[?&#]oda=(\d{6})/) || t.replace(/\s+/g, '').match(/^(\d{6})$/);
  return m ? m[1] : null;
}
function bindScreens() {
  $('#mRef').onclick = () => { S.coachCourse = S.coachCourse || null; openEditor(); };
  $('#mSolo').onclick = () => { S.course = defaultCourse('mudanya'); S.course.bots = 5; openLobby('quick'); };
  $('#mJoin').onclick = () => {
    const box = $('#joinBox'); box.hidden = !box.hidden; $('#mJoin').setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) { if (!$('#iJoinName').value) $('#iJoinName').value = store.get('opti.name') || ''; $('#iCode').focus(); }
  };
  const doJoin = () => {
    const txt = $('#iCode').value, name = $('#iJoinName').value.trim(), code = codeFromText(txt);
    if (!code) {
      // Eski "parkur kodu" bağlantıları da açılsın (tek başına yarış).
      const pm = String(txt).match(/[#&?]p=([A-Za-z0-9_-]+)/), c = decodeCourse(pm ? pm[1] : txt.trim());
      if (c) { $('#joinErr').textContent = ''; S.course = c; openLobby('share'); return; }
      $('#joinErr').textContent = 'Davet kodu 6 haneli olmalı.'; return;
    }
    if (!name) { $('#joinErr').textContent = 'Adını yaz.'; $('#iJoinName').focus(); return; }
    $('#joinErr').textContent = 'Bağlanılıyor…';
    joinRoom(code, name);
  };
  $('#bJoinRoom').onclick = doJoin;
  $('#iJoinName').addEventListener('keydown', e => { if (e.key === 'Enter') doJoin(); });
  $('#iCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('#iJoinName').focus(); });
  $('#bJoin').onclick = () => startSolo(false);
  $('#iName').addEventListener('keydown', e => { if (e.key === 'Enter') startSolo(false); });
  $('#bLobbyBack').onclick = () => show('menu');
  $('#bZin').onclick = () => S.zoom = clamp(S.zoom * 1.25, 0.35, 2.5);
  $('#bZout').onclick = () => S.zoom = clamp(S.zoom / 1.25, 0.35, 2.5);
  $('#bPause').onclick = togglePause;
  $('#bQuit').onclick = () => {
    if (S.game && S.game.kind === 'net') { if (confirm('Odadan çıkmak istiyor musun? Teknen otomatik pilota geçer.')) { leaveNet(); show('menu'); } }
    else leaveSolo();
  };
  $('#rAgain').onclick = () => { $('#results').hidden = true; startSolo(S.from === 'editor'); };
  $('#rBack').onclick = () => {
    if (S.game && S.game.kind === 'net') { S.resultsShown = false; $('#results').hidden = true; }
    else leaveSolo();
  };
  $('#wtLeave').onclick = () => { leaveNet(); show('menu'); };
  bindReferee({
    onEdit: () => { const c = decodeCourse(S.net.room.course); if (c) { c.fleet = S.net.room.fleet; S.coachCourse = c; } openEditor(); refreshEditor(); },
    onClose: () => { refAction('close'); leaveNet(true); show('menu'); },
    onFit: () => fitCourse()
  });
}
function boot() {
  // ?oda=123456 bağlantısı: kayıtlı oturum varsa doğrudan dön, yoksa ad sor.
  const qs = new URLSearchParams(location.search), oda = qs.get('oda'), sess = loadSession();
  if (oda && /^\d{6}$/.test(oda)) {
    if (sess && sess.code === oda) { startNet(sess); show('wait'); renderWait(); return; }
    show('menu'); openJoinBox(); $('#iCode').value = oda; $('#iJoinName').value = store.get('opti.name') || ''; $('#iJoinName').focus();
    return;
  }
  if (sess) { startNet(sess); if (sess.role === 'ref') show('ref'); else { show('wait'); renderWait(); } return; }
  const pm = location.hash.match(/[#&]p=([A-Za-z0-9_-]+)/);
  if (pm) { const c = decodeCourse(pm[1]); if (c) { S.course = c; openLobby('share'); return; } toast('Parkur kodu okunamadı'); }
  show('menu');
}

bindEditor(); bindInput(); bindScreens(); resize();
addEventListener('resize', resize);
boot();
requestAnimationFrame(frame);
