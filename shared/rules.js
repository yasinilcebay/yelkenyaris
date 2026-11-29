// Yarış Kuralları (RRS) Bölüm 2'nin sadeleştirilmiş hâli: temas anında hangi teknenin
// yol vermesi gerektiğine karar verir. Gerçek kurallardaki birçok ayrıntı (kural 14, 15, 16,
// 17, 19, istisnalar) dışarıda bırakıldı.
import { HULL, bvec, dist } from './math.js';

export const RULES = {
  '10': 'Kural 10: İskele kontradaki tekne, sancak kontradakine yol verir.',
  '11': 'Kural 11: Aynı kontrada bindirmeliyken rüzgârüstündeki tekne yol verir.',
  '12': 'Kural 12: Aynı kontrada bindirmesizken arkadan gelen tekne yol verir.',
  '13': 'Kural 13: Tiramola atan tekne, yeni kontrasına oturana kadar yol verir.',
  '18': 'Kural 18: Şamandıra bölgesinde içerideki tekneye dönüş yeri verilir.',
  '22': 'Kural 22: Ceza dönüşü atan tekne diğerlerine yol verir.',
  '31': 'Kural 31: Tekne şamandıraya dokunmamalıdır.'
};
export const PROTEST_WINDOW = 30;   // sn: ceza dönüşü ya da protesto için süre
export const ZONE = 3 * HULL;       // şamandıra bölgesi: 3 tekne boyu

// 1 = iskele kontra (rüzgâr soldan), -1 = sancak kontra.
export function tackOf(b) { return b.twa >= 0 ? 1 : -1; }

// a, b'nin tam arkasında mı (bindirme yok)? Tekne merkezleri ve tekne boyu ile yaklaşık.
export function clearAstern(a, b) {
  const h = bvec(b.hdg);
  return (a.x - b.x) * h.x + (a.y - b.y) * h.y < -HULL;
}

// a, b'ye göre rüzgârüstünde mi?
export function windwardOf(a, b) {
  const w = bvec(a.wd);
  return (a.x - b.x) * w.x + (a.y - b.y) * w.y > 0 ? a : b;
}

function markRoom(race, a, b) {
  if (!a.started || !b.started || a.leg !== b.leg || a.leg >= race.route.length) return null;
  const M = race.geom[a.leg].M, da = dist(a, M), db = dist(b, M);
  if (da > ZONE || db > ZONE) return null;
  const upwind = Math.abs(a.twa) < 90 && Math.abs(b.twa) < 90;
  if (upwind && tackOf(a) !== tackOf(b)) return null; // orsada zıt kontralar: kural 18 uygulanmaz
  if (clearAstern(a, b) || clearAstern(b, a)) return null;
  return { rule: '18', by: da < db ? b : a };
}

// İki tekne temas ettiğinde ihlali kimin yaptığını döndürür: { rule, by } ya da null.
export function judge(race, a, b) {
  if (a.fin || b.fin) return null;
  const pa = !!(a.auto && a.auto.pen), pb = !!(b.auto && b.auto.pen);
  if (pa !== pb) return { rule: '22', by: pa ? a : b };
  const ta = !!(a.auto && a.auto.kind === 'tack'), tb = !!(b.auto && b.auto.kind === 'tack');
  if (ta !== tb) return { rule: '13', by: ta ? a : b };
  if (ta && tb) return null;
  const m = markRoom(race, a, b); if (m) return m;
  const sa = tackOf(a), sb = tackOf(b);
  if (sa !== sb) return { rule: '10', by: sa === 1 ? a : b };
  if (clearAstern(a, b)) return { rule: '12', by: a };
  if (clearAstern(b, a)) return { rule: '12', by: b };
  return { rule: '11', by: windwardOf(a, b) };
}
