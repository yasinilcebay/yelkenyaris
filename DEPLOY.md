# Yayın rehberi: games.ilcebay.com/yelken

## Özet

Oyun Hostinger Business planındaki **Node.js Web Uygulaması** olarak çalışıyor. 29 Kasım 2026'da geçici adres `valiant-pink-raven-71.hostingersite.com` üzerinde denendi:

- `wss://.../ws` bağlantısı kabul edildi; oda açma, katılma, start, erteleme, yeniden bağlanma ve sonuçlar tarayıcıda uçtan uca çalıştı.
- Saniyede ~15 snapshot geldi; tek bağlantı 200 saniye kesintisiz açık kaldı.
- Hakem ve öğrenciler ayrı bağlantılardan aynı odayı gördü, yani odalar tek süreçte tutuluyor.

⚠ Hostinger'ın [Node.js sınırları sayfası](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/) gelen WebSocket'e izin verilmediğini yazıyor. Uygulamada çalışıyor, ama Hostinger bunu resmî olarak garanti etmiyor; ileride değişebilir. Değişirse [aşağıdaki VPS yolu](#yedek-yol-hostinger-vps) hazır.

Bilinen sınırlar:
- Trafik yokken uygulama durdurulur. Bir sonraki istekte kendiliğinden açılır, ama açık odalar silinir. Ders sırasında sürekli trafik olduğu için sorun olmaz; odayı dersin başında aç.
- Her dağıtım (GitHub'a push) uygulamayı yeniden başlatır ve süren yarışları siler. Ders saatinde push etme.
- Hostinger giriş dosyasını `require()` ile yükler. Bu yüzden `server/index.js` içinde **üst düzey `await` kullanılmamalı**; kullanılırsa uygulama 503 verir.

## hPanel ayarları (Node.js Web Uygulaması)

| Ayar | Değer |
|---|---|
| Kaynak | GitHub → `yasinilcebay/yelkenyaris`, dal `main` (push edince otomatik yeniden dağıtılır) |
| Framework | Express |
| Node sürümü | 22 |
| Kök dizin | `./` |
| Build komutu | boş |
| Giriş dosyası | `server/index.js` |
| Ortam değişkenleri | aşağıda |

`PORT` değişkenini **ekleme**; Hostinger kendisi verir.

## games.ilcebay.com/yelken adresine taşıma: adım adım

1. **Ortam değişkenleri.** hPanel → Web Siteleri → Node uygulamasının paneli → **Ortam değişkenleri**. Ekle ve kaydet (kaydedince yeniden dağıtılır):
   - `BASE_PATH` = `/yelken`
   - `PUBLIC_URL` = `https://games.ilcebay.com/yelken`
   - `ALLOWED_ORIGINS` = `https://games.ilcebay.com`

   Bu aşamada geçici adres `https://valiant-pink-raven-71.hostingersite.com/yelken/` olur. Davet bağlantıları ve QR şimdiden games adresini gösterir, ama bağlantılar 5. adım bitmeden çalışmaz.
2. **Boş PHP sitesini kaldır.** `games.ilcebay.com` şu an içinde yalnızca `default.php` bulunan boş bir PHP/HTML sitesi. Bir alan adı aynı anda tek siteye bağlı olabilir. Web Siteleri listesinde `games.ilcebay.com` kartı → ⋮ → **Sil**. İçinde başka dosya olmadığını kontrol ettim, ama silme geri alınamaz.
3. **Alan adını bağla.** Node uygulamasının paneli → **Alan adını bağla** (Connect domain) → `games.ilcebay.com`. `ilcebay.com` Hostinger ad sunucularındaysa DNS kendiliğinden ayarlanır.
4. **SSL.** Bağlanınca otomatik kurulur. Kurulmazsa: Güvenlik → SSL → yeniden kur.
5. **Kontrol:**
   - `https://games.ilcebay.com/yelken/health` → `{"ok":true,...}`
   - `https://games.ilcebay.com/` → `/yelken/` adresine yönlenir.
   - Hakem: Parkur hazırla, oda aç → QR'ı telefonla okut.
6. **Geçici adresi kaldır.** İstersen uygulamanın panelinden geçici `hostingersite.com` adresini kaldırabilirsin.

Loglar: uygulama paneli → **Çalışma zamanı logları** (ya da sunucuda `~/domains/<alan>/hbuilds/current/nodejs/console.log`).

## Güncelleme

```bash
git push        # main dalına push → Hostinger otomatik yeniden dağıtır (~10 sn)
```
Yayından önce yerelde `npm test` çalıştır.

---

## Yedek yol: Hostinger VPS

Hostinger Web App'te gelen WebSocket'i kapatırsa ya da odaların uykuda silinmesi sorun olursa VPS kullanılır.

1. hPanel → VPS → Ubuntu 24.04 (KVM 1 yeter). SSH anahtarını ekle, IP'yi not et.
2. DNS: `ilcebay.com` DNS bölgesinde `games` için **A** kaydı → VPS IP'si. Web App'teki alan adı bağlantısını kaldır.
3. Sunucu:
   ```bash
   apt update && apt -y install nginx git ufw certbot python3-certbot-nginx
   curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt -y install nodejs && npm i -g pm2
   ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable
   adduser --disabled-password --gecos "" opti && su - opti
   git clone https://github.com/yasinilcebay/yelkenyaris.git app && cd app && npm ci --omit=dev
   pm2 start ecosystem.config.cjs && pm2 save && exit
   env PATH=$PATH:/usr/bin pm2 startup systemd -u opti --hp /home/opti
   cp /home/opti/app/deploy/nginx-games.ilcebay.com.conf /etc/nginx/sites-available/games.ilcebay.com
   ln -s /etc/nginx/sites-available/games.ilcebay.com /etc/nginx/sites-enabled/ && nginx -t && systemctl reload nginx
   certbot --nginx -d games.ilcebay.com --redirect
   ```
4. Güncelleme: `cd app && git pull && npm ci --omit=dev && pm2 restart opti-regata`.

Ayarlar [ecosystem.config.cjs](ecosystem.config.cjs) ve [deploy/nginx-games.ilcebay.com.conf](deploy/nginx-games.ilcebay.com.conf) dosyalarında. PM2 tek süreçte (fork modunda) kalmalı; odalar bellekte tutuluyor.
