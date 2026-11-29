// PM2 yapılandırması (VPS'te): pm2 start ecosystem.config.cjs
// Odalar bellekte tutulduğu için TEK süreç (cluster değil) çalıştırılmalı.
module.exports = {
  apps: [{
    name: 'opti-regata',
    script: 'server/index.js',
    exec_mode: 'fork',
    instances: 1,
    max_memory_restart: '300M',
    env: {
      NODE_ENV: 'production',
      PORT: 3000,
      BASE_PATH: '/yelken',
      PUBLIC_URL: 'https://games.ilcebay.com/yelken',
      ALLOWED_ORIGINS: 'https://games.ilcebay.com'
    }
  }]
};
