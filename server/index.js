// Başlatma: `npm start` (ya da `node server/index.js`). Port PORT ortam değişkeninden okunur.
import os from 'node:os';
import { createGameServer } from './app.js';

const port = Number(process.env.PORT) || 3000;
const { close } = await createGameServer({ port });

console.log(`Opti Regata sunucusu çalışıyor: http://localhost:${port}`);
for (const list of Object.values(os.networkInterfaces())) {
  for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  Aynı ağdaki telefonlar için: http://${a.address}:${port}`);
}
if (process.env.PUBLIC_URL) console.log(`  Davet bağlantıları: ${process.env.PUBLIC_URL}`);

const stop = async () => { await close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
