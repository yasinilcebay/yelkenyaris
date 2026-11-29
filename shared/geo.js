// Yarış yeri verisini (enlem/boylam) oyun dünyasının metre koordinatlarına çevirir.
// Dünya orijini (0,0) = yarış yerinin `center` noktası; x doğu, y güney yönünde artar.
import { D2R, pointInPoly } from './math.js';
import { VENUES } from './data/venues.js';

export const DEFAULT_VENUE = 'mudanya';
export { VENUES };

export function getVenue(id) { return VENUES.find(v => v.id === id) || null; }

export function project(center, ll) {
  const k = Math.cos(center[0] * D2R);
  return { x: (ll[1] - center[1]) * 111320 * k, y: -(ll[0] - center[0]) * 110574 };
}

const cache = new Map();
// Kara poligonları: [{ pts: [{x,y}], x0, y0, x1, y1 }]
export function venueLand(id) {
  if (!id) return [];
  if (cache.has(id)) return cache.get(id);
  const v = getVenue(id);
  const polys = !v ? [] : (v.land || []).map(poly => {
    const pts = poly.map(ll => project(v.center, ll));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    return { pts, x0, y0, x1, y1 };
  });
  cache.set(id, polys);
  return polys;
}

export function onLand(land, p) {
  for (const L of land) {
    if (p.x < L.x0 || p.x > L.x1 || p.y < L.y0 || p.y > L.y1) continue;
    if (pointInPoly(p, L.pts)) return true;
  }
  return false;
}
