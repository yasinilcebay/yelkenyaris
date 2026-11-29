// Başlatma: `npm start` (ya da `node server/index.js`). Port PORT ortam değişkeninden okunur.
// Not: Üst düzey `await` KULLANMA. Hostinger'ın LiteSpeed Node yükleyicisi (lsnode.js) bu dosyayı
// require() ile yükler; üst düzey await olan ES modülü bu şekilde yüklenemez (ERR_REQUIRE_ASYNC_MODULE).
import os from 'node:os';
import { createGameServer } from './app.js';

const port = Number(process.env.PORT) || 3000;

createGameServer({ port }).then(({ close }) => {
  console.log(`Opti Regata sunucusu çalışıyor: port ${port}${process.env.BASE_PATH ? ', yol ' + process.env.BASE_PATH : ''}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  Aynı ağdaki telefonlar için: http://${a.address}:${port}`);
  }
  if (process.env.PUBLIC_URL) console.log(`  Davet bağlantıları: ${process.env.PUBLIC_URL}`);
  const stop = async () => { await close(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}).catch(err => { console.error('Sunucu başlatılamadı:', err); process.exit(1); });
