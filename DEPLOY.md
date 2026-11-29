# Yayın rehberi: games.ilcebay.com/yelken

## Önce önemli bir kısıt

Oyun **sürekli çalışan bir Node.js süreci** ve **dışarıdan gelen WebSocket (wss) bağlantıları** gerektirir. Odalar ve yarışlar sunucunun belleğinde tutulur.

Hostinger'ın paylaşımlı ve Cloud planları bunu desteklemiyor:

- **Node.js Web App** (hPanel → Websites → Web App) dışa WebSocket açabilir ama **gelen WebSocket'i kabul etmez**. Hostinger'ın önerisi bu durumda VPS kullanmaktır.
- Bu planlarda uygulama trafik yokken durdurulur, yani bellekteki odalar kaybolur. Tek bir istek de 120 saniyede kesilir.
- Kaynaklar:
  - https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/
  - https://www.hostinger.com/support/which-web-standards-and-connectivity-features-are-supported-at-hostinger/
  - https://docs.hostinger.com/node.js/overview

`games.ilcebay.com` şu an paylaşımlı barındırmada duruyor: sunucu `fr-int-web1649`, klasör `~/domains/games.ilcebay.com/public_html`, içinde yalnızca `default.php` var. Oraya yalnızca **statik dosyalar** konabilir. Tek başına antrenman ve parkur editörü statik olarak çalışır; canlı çok oyunculu mod çalışmaz.

İki uygulanabilir yol var:

| | A) Hostinger VPS (önerilen) | B) Statik sayfa paylaşımlı barındırmada, oyun sunucusu ayrı yerde |
|---|---|---|
| Çok oyunculu | Çalışır | Oyun sunucusu nerede çalışıyorsa oradan |
| Adres | `https://games.ilcebay.com/yelken` | Sayfa `games.ilcebay.com/yelken`, oyun sunucusu başka bir alt alan adı (ör. `oyun.ilcebay.com`) |
| Maliyet | VPS aylık ücreti (KVM 1 yeter) | Mevcut plan + oyun sunucusunun barındığı yer |
| GitHub'dan dağıtım | `git pull` + `pm2 restart` (istenirse GitHub Actions) | Statik kısım için Hostinger Git; sunucu için A'daki gibi |

---

## A) Hostinger VPS'te tam kurulum (önerilen)

### 1. VPS'i hazırla (hPanel)
1. hPanel → **VPS** → yeni VPS. İşletim sistemi olarak **Ubuntu 24.04** seç. Uygulama şablonu gerekmez. KVM 1 (1 vCPU, 4 GB) 10 öğrencilik birkaç oda için fazlasıyla yeter.
2. Kurulumda root parolası belirle ve SSH anahtarını ekle (bilgisayarındaki `~/.ssh/id_ed25519.pub`).
3. VPS'in **IP adresini** not et.

### 2. DNS: games alt alan adını VPS'e yönlendir
1. hPanel → **Alan adları** → `ilcebay.com` → **DNS / Ad sunucuları**.
2. `games` için var olan **A** (ve varsa **AAAA** ya da **CNAME**) kaydını VPS IP'siyle değiştir: Tür `A`, Ad `games`, Hedef `<VPS_IP>`, TTL 300.
3. `ilcebay.com` ve diğer alt alan adlarına dokunma; onlar paylaşımlı barındırmada kalır.
4. Paylaşımlı barındırmadaki boş `games.ilcebay.com` sitesini hPanel'den silebilir ya da bırakabilirsin. DNS artık VPS'i gösterdiği için devre dışı kalır.

### 3. Sunucuyu kur (VPS'e SSH ile)
```bash
ssh root@<VPS_IP>
apt update && apt -y upgrade
apt -y install nginx git ufw
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt -y install nodejs
npm i -g pm2
ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable

adduser --disabled-password --gecos "" opti
su - opti
git clone https://github.com/yasinilcebay/yelkenyaris.git app
cd app && npm ci --omit=dev
pm2 start ecosystem.config.cjs
pm2 save
exit
env PATH=$PATH:/usr/bin pm2 startup systemd -u opti --hp /home/opti   # yeniden başlatmada otomatik açılsın
```
Değerler [ecosystem.config.cjs](ecosystem.config.cjs) dosyasında: `PORT=3000`, `BASE_PATH=/yelken`, `PUBLIC_URL`, `ALLOWED_ORIGINS`.

### 4. nginx + HTTPS (wss)
```bash
cp /home/opti/app/deploy/nginx-games.ilcebay.com.conf /etc/nginx/sites-available/games.ilcebay.com
ln -s /etc/nginx/sites-available/games.ilcebay.com /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
apt -y install certbot python3-certbot-nginx
certbot --nginx -d games.ilcebay.com --redirect
```
- nginx yapılandırması `Upgrade`/`Connection` başlıklarını iletir. Sayfa `https` ile açılınca tarayıcı otomatik olarak `wss://games.ilcebay.com/yelken/ws` adresine bağlanır.
- Kontrol: `https://games.ilcebay.com/yelken/health` → `{"ok":true,...}`.

### 5. GitHub'dan güncelleme
```bash
ssh opti@<VPS_IP>
cd app && git pull && npm ci --omit=dev && pm2 restart opti-regata
```
⚠ Yeniden başlatma süren yarışları ve açık odaları siler. Ders saati dışında güncelle.

---

## B) Statik sayfalar paylaşımlı barındırmada

Tek başına antrenman ve editör hemen çalışır. Çok oyunculu mod için ayrıca bir oyun sunucusu adresi gerekir (A'daki VPS ya da başka bir Node barındırma).

```bash
npm run build:static -- yelken wss://oyun.ilcebay.com/yelken/ws   # sunucu adresi yoksa boş bırak
```
Çıkan `dist/yelken/` klasörünü `~/domains/games.ilcebay.com/public_html/yelken/` altına yükle. Üç yol var:
- hPanel → Dosya Yöneticisi,
- `scp -P 65002 -r dist/yelken u385797501@92.113.28.65:domains/games.ilcebay.com/public_html/`,
- hPanel → **Git** ile bu depoyu çekip `dist` çıktısını kopyalamak.

Oyun sunucusu farklı bir adreste çalışıyorsa orada şu değişkenleri ayarla:
- `PUBLIC_URL=https://games.ilcebay.com/yelken` (davet bağlantıları sayfayı göstersin),
- `ALLOWED_ORIGINS=https://games.ilcebay.com`.

---

## Neden Hostinger "Node.js Web App" seçeneği kullanılmıyor?

Kurulabilir: Express ön ayarı, giriş dosyası `server/index.js`, Node 22, ortam değişkenleri, GitHub bağlantısı. Sayfalar da açılır. Ama tarayıcının `wss://.../ws` bağlantısı platform tarafından reddedilir, uygulama boşta kalınca da odalar silinir. Hostinger bu planlarda gelen WebSocket'e izin vermeye başlarsa uygulama değişiklik gerektirmeden çalışır, çünkü `PORT` ortam değişkenini okur ve proxy arkasında `X-Forwarded-Proto` başlığını kullanır.
