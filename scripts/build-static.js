// Statik yayın paketi: client/ + shared/ dosyalarını dist/<klasör>/ altına kopyalar (derleme yok).
// Kullanım: node scripts/build-static.js [klasör] [oyun-sunucusu-ws-adresi]
//   ör. node scripts/build-static.js yelken wss://oyun.ilcebay.com/yelken/ws
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const name = process.argv[2] || 'yelken';
const server = process.argv[3] || '';
if (server && !/^wss?:\/\/[^\s'"]+$/.test(server)) { console.error('Geçersiz sunucu adresi:', server); process.exit(1); }
const out = path.join(ROOT, 'dist', name);

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'client'), out, { recursive: true });
fs.cpSync(path.join(ROOT, 'shared'), path.join(out, 'shared'), { recursive: true });
fs.writeFileSync(path.join(out, 'config.js'),
  `// Oyun sunucusunun WebSocket adresi (boş = sayfanın geldiği sunucu).\nwindow.OPTI_SERVER = ${JSON.stringify(server)};\n`);
console.log(`Hazır: ${path.relative(ROOT, out)}${server ? ' (oyun sunucusu: ' + server + ')' : ''}`);
