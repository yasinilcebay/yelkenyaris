// İstemcinin ortak durumu ve küçük yardımcılar.
export const $ = s => document.querySelector(s);
export const cv = $('#cv');
export const ctx = cv.getContext('2d');
export const G = { W: 0, H: 0, DPR: 1, hudTop: 70, VR: { x: 0, y: 0, w: 1, h: 1 } };
export const FONT_D = '"Bricolage Grotesque", "Trebuchet MS", sans-serif';
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const S = {
  mode: 'menu',            // menu | editor | lobby | race | ref | wait
  course: null,            // ekrandaki parkur (editör, lobi, oda)
  coachCourse: null,       // editörde düzenlenen parkur
  game: null,              // { kind: 'solo' | 'net', race }
  attract: null, previewWind: null, previewT: 0,
  cam: { x: 0, y: 0, s: 2 }, zoom: 1, paused: false, from: 'menu', clock: 0, resultsShown: false, finalResults: null,
  input: { l: false, r: false, tl: false, tr: false, turn: false, pen: false, prot: false },
  banner: { text: '', cls: '', until: 0 }, lastNoGo: 0, hudT: 0,
  edit: { add: false, drag: null, pan: null, pointers: new Map(), pinch: null },
  net: null                // çok oyunculu oturum (net.js)
};

export const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } }
};

export function fmt(t) { t = Math.max(0, t); const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); }
export function sideWord(side) { return side === -1 ? 'sancakta' : 'iskelede'; }
export function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2600); }
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v); }
  for (const k of kids) if (k != null) e.append(k);
  return e;
}
export async function copyText(txt, okMsg) {
  try { await navigator.clipboard.writeText(txt); toast(okMsg); }
  catch (e) { const ta = document.createElement('textarea'); ta.value = txt; document.body.append(ta); ta.select(); try { document.execCommand('copy'); toast(okMsg); } catch (e2) { toast('Kopyalanamadı, elle seçip kopyala'); } ta.remove(); }
}
