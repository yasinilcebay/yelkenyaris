// Hakem paneli: oda bilgisi, öğrenciler, start kontrolleri, canlı koşullar, protestolar, sonuçlar.
import { S, $, el, fmt, copyText, toast } from './state.js';
import { windName, compassName } from '../shared/course.js';
import { getVenue } from '../shared/geo.js';
import { RULES } from '../shared/rules.js';

const COND = [
  ['cDir', 'windFrom', v => `${v}°, ${windName(v)}`],
  ['cTws', 'tws', v => `${v} kn`],
  ['cShift', 'shiftAmp', v => `±${v}°`],
  ['cPer', 'shiftPeriod', v => `${v} sn`],
  ['cGust', 'gust', v => v ? `${v}/10` : 'yok'],
  ['cWaveH', 'waveH', v => v < 0.05 ? 'düz' : `${(+v).toFixed(1).replace('.', ',')} m`],
  ['cWaveDir', 'waveFrom', v => `${v}°, ${compassName(v)}`]
];
const STATUS_TXT = { open: 'açık', penalty: 'ceza dönüşü atıldı', protested: 'protesto edildi', hearing: 'karar bekliyor', dsq: 'diskalifiye', rejected: 'protesto reddedildi', expired: 'protesto edilmedi', void: 'geri çağırmayla düştü' };

export function refAction(action, extra = {}) { S.net.client.send({ type: 'ref', action, ...extra }); }

export function bindReferee({ onEdit, onClose, onFit }) {
  $('#rfCopy').onclick = () => copyText($('#rfLink').value, 'Davet bağlantısı kopyalandı');
  $('#rfPlayCopy').onclick = () => copyText($('#rfPlayLink').value, '3D oyun bağlantısı kopyalandı');
  $('#rfStart').onclick = () => refAction('start');
  $('#rfPostpone').onclick = () => refAction('postpone');
  $('#rfResume').onclick = () => refAction('resume');
  $('#rfRecall').onclick = () => { if (confirm('Genel geri çağırma: tüm tekneler start öncesine döner ve yeni sayım başlar. Emin misin?')) refAction('recall'); };
  $('#rfFinish').onclick = () => { if (confirm('Yarışı şimdi bitir? Bitiremeyen tekneler DNF yazılır.')) refAction('finish'); };
  $('#rfEdit').onclick = onEdit;
  $('#rfFit').onclick = onFit;
  $('#rfClose').onclick = () => { if (confirm('Oda kapatılsın mı? Tüm öğrencilerin bağlantısı kesilir.')) onClose(); };
  let ft;
  $('#rfFleet').addEventListener('input', e => { $('#rfFleetOut').textContent = fleetText(+e.target.value); clearTimeout(ft); ft = setTimeout(() => refAction('setFleet', { fleet: +e.target.value }), 200); });
  let ct, pending = {};
  for (const [id, key, f] of COND) {
    $('#' + id).addEventListener('input', e => {
      const v = +e.target.value; $('#o' + id).textContent = f(v);
      pending[key] = v; clearTimeout(ct);
      ct = setTimeout(() => { refAction('setCond', { cond: pending }); pending = {}; }, 120);
    });
  }
  $('#rfProtest').onchange = e => refAction('setProtest', { mode: e.target.value });
  $('#rfVenueCond').onclick = () => {
    const v = S.net && S.net.room && getVenue(courseVenue());
    if (!v) { toast('Bu parkurda yarış yeri seçili değil'); return; }
    refAction('setCond', { cond: { windFrom: v.wind.from, tws: v.wind.tws, shiftAmp: v.wind.shiftAmp, shiftPeriod: v.wind.shiftPeriod, gust: v.wind.gust, waveH: v.waves.h, waveFrom: v.waves.from } });
  };
}
function courseVenue() { return S.net.courseVenue || null; }
function fleetText(n) {
  const kids = S.net && S.net.room ? S.net.room.players.filter(p => p.online).length : 0;
  return `${n} (${Math.min(kids, n)} öğrenci + ${Math.max(0, n - kids)} sanal rakip)`;
}

export function renderRefRoom(room, created) {
  if (created) {
    $('#rfCode').textContent = created.code.slice(0, 3) + ' ' + created.code.slice(3);
    $('#rfLink').value = created.link;
    const q = $('#rfQr'); q.replaceChildren();
    if (created.qr) q.append(el('img', { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(created.qr), alt: 'Davet QR kodu' }));
    q.hidden = !created.qr;
  }
  const play = (room && room.playLink) || (created && created.playLink) || null;
  if (room || created) { $('#rfPlayRow').hidden = !play; if (play) $('#rfPlayLink').value = play; }
  if (!room) return;
  const online = room.players.filter(p => p.online).length;
  $('#rfCount').textContent = `${online}/${room.maxPlayers} bağlı`;
  const items = room.players.map(p => el('li', { class: p.online ? '' : 'off' }, el('span', { class: 'dot', style: `background:${p.color}` }), `${p.name}${p.online ? '' : ' (bağlantı yok)'}`));
  if (!items.length) items.push(el('li', { class: 'off' }, 'Henüz kimse katılmadı.'));
  $('#rfPlayers').replaceChildren(...items);
  if (document.activeElement !== $('#rfFleet')) { $('#rfFleet').value = room.fleet; $('#rfFleetOut').textContent = fleetText(room.fleet); }
  for (const [id, key, f] of COND) {
    const inp = $('#' + id); if (document.activeElement === inp) continue;
    const v = room.cond[key]; inp.value = v; $('#o' + id).textContent = f(+inp.value);
  }
  if (document.activeElement !== $('#rfProtest')) $('#rfProtest').value = room.protest || 'ref';
  $('#rfProtestHint').textContent = room.protest === 'off' ? 'Temaslar yalnızca çarpışma olarak işlenir; ceza ve protesto yok.'
    : room.protest === 'auto' ? 'Protesto edilip ceza dönüşü atılmazsa sistem 30 sn sonra DSQ verir.'
    : 'Protesto edilip ceza dönüşü atılmayan olaylar burada kararını bekler.';
  const run = room.phase === 'running', pre = room.racePhase === 'pre';
  $('#rfStart').hidden = run; $('#rfStart').textContent = room.phase === 'results' ? 'Yeni yarış: start sayımını başlat' : 'Start sayımını başlat';
  $('#rfPostpone').hidden = !(run && pre && !room.postponed);
  $('#rfResume').hidden = !(run && room.postponed);
  $('#rfRecall').hidden = !(run && room.racePhase === 'race');
  $('#rfFinish').hidden = !run;
  $('#rfEdit').hidden = run;
  $('#rfFleet').disabled = run;
  $('#rfTableTitle').textContent = room.phase === 'results' ? 'Sonuçlar' : 'Sıralama';
}
export function renderCond(cond) {
  for (const [id, key, f] of COND) {
    const inp = $('#' + id); if (document.activeElement === inp) continue;
    inp.value = cond[key]; $('#o' + id).textContent = f(+inp.value);
  }
}

// Durum satırı her karede güncellenir (geri sayım).
export function refStatusText(room, game) {
  if (!room) return '';
  if (room.phase === 'lobby') return room.players.some(p => p.online) ? 'Hazır. Start sayımını başlatabilirsin.' : 'Öğrencilerin katılmasını bekliyorsun. Katılan olmasa da botlarla başlatabilirsin.';
  if (room.phase === 'results') return 'Yarış bitti. Sonuçlar ve protestolar aşağıda.';
  const r = game && game.r; if (!r) return '';
  if (r.postponed) return 'Ertelendi (AP flaması). Tekneler serbest seyrediyor.';
  if (r.phase === 'pre') return `Start'a ${fmt(Math.ceil(r.gun - r.t))}`;
  const ocs = r.boats.filter(b => b.ocs).length;
  return `Yarış sürüyor: ${fmt(r.t - r.gun)}` + (ocs ? ` · ${ocs} tekne erken çıkışta (X flaması)` : '');
}

export function renderIncidents(list, game, isRef) {
  const r = game && game.r, name = id => { const b = r && r.boats.find(x => x.id === id); return b ? b.name : '?'; };
  const items = list.slice().reverse().map(i => {
    const what = i.rule === '31' ? `${name(i.by)} şamandıraya dokundu` : `${name(i.by)} → ${name(i.other)}`;
    const li = el('li', {},
      el('b', {}, `${fmt(i.t - (r && isFinite(r.gun) ? r.gun : 0))} · ${what}`),
      el('span', { class: 'tag ' + i.status }, STATUS_TXT[i.status] || i.status),
      el('div', { class: 'hint' }, RULES[i.rule] || ''),
      i.protest && i.protestBy != null ? el('div', { class: 'hint' }, `Protesto eden: ${i.protestBy === 'komite' ? 'yarış komitesi' : name(i.protestBy)}`) : null);
    if (isRef && (i.status === 'hearing' || (i.status === 'open' && i.protest))) {
      li.append(el('div', { class: 'acts' },
        el('button', { class: 'bad', onclick: () => refAction('decide', { id: i.id, verdict: 'dsq' }) }, 'Kabul: DSQ'),
        el('button', { onclick: () => refAction('decide', { id: i.id, verdict: 'rejected' }) }, 'Reddet')));
    }
    return li;
  });
  if (!items.length) items.push(el('li', { class: 'hint' }, 'Henüz olay yok.'));
  $('#rfInc').replaceChildren(...items);
}

// Sıralama / sonuç tablosu satırları (hakem paneli).
export function renderRefTable(rows) {
  $('#rfTable').replaceChildren(...rows.map(r => el('tr', {},
    el('td', {}, r.place),
    el('td', {}, el('span', { class: 'sw', style: `background:${r.color}` }), r.name + (r.human ? '' : ' (bot)')),
    el('td', {}, r.status))));
}
