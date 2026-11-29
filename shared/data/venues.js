// YARIŞ YERLERİ
// Yeni yer eklemek için bu diziye bir nesne eklemen yeterli; başka dosyaya dokunma.
//
// Alanlar:
//   id        küçük harf, ascii (parkur kodunda saklanır, sonradan değiştirme)
//   center    yarış alanının ortası [enlem, boylam]. Oyun dünyasının (0,0) noktası burasıdır.
//   wind      from: rüzgârın geldiği yön (derece, 0 = kuzey), tws: şiddet (knot),
//             shiftAmp: salınım genliği (±derece), shiftPeriod: salınım periyodu (sn), gust: puf yoğunluğu 0–10
//   waves     h: dalga yüksekliği (m), from: dalganın geldiği yön (derece)
//   land      kara poligonları: her biri [[enlem, boylam], ...]. Kıyıyı izler, sonra karaya doğru kapanır.
//   note      editörde gösterilen kısa açıklama
//   sources   kaynaklar
//
// Kıyı çizgileri: © OpenStreetMap katkıcıları (ODbL). natural=coastline / göl kıyısı verisi Overpass API ile
// alındı, yaklaşık 350–600 m'de bir noktaya sadeleştirildi (doğruluk ~100–300 m). Küçük limanlar, iskeleler ve
// adacıklar sadeleştirildi; poligonları karaya doğru kapatan düz kenarlar temsilîdir.
// Yarış alanı merkezleri resmî parkur konumu değildir; haberlerde anlatılan bölgeye göre açık suda seçildi.
// Rüzgâr ve dalga değerleri ortalama değil, tipik yarış günü varsayılanıdır. Salınım ve puf değerleri,
// kaynaklardaki rüzgâr karakteri tarifinden (sabit / salınımlı / puflu) türetildi.
const OSM = 'https://www.openstreetmap.org/copyright (© OpenStreetMap katkıcıları, ODbL; Overpass API)';

export const VENUES = [
  {
    id: 'mudanya', name: 'Mudanya', region: 'Bursa, Türkiye', center: [40.4000, 28.8800],
    wind: { from: 45, tws: 12, shiftAmp: 6, shiftPeriod: 120, gust: 4, localName: 'Poyraz' },
    waves: { h: 0.4, from: 45 },
    note: 'Gemlik Körfezi. Poyraz yönünde oldukça kararlı; ara sıra güneybatıdan lodos dalga getirir, rüzgârsız günler de olur. Mudanya için yayımlanmış rüzgâr istatistiği bulunamadı, değerler tahminidir.',
    land: [[[40.3560, 28.9796], [40.3574, 28.9684], [40.3561, 28.9446], [40.3562, 28.9298], [40.3601, 28.9154], [40.3649, 28.9075], [40.3707, 28.8945], [40.3759, 28.8868], [40.3813, 28.8798], [40.3827, 28.8719], [40.3853, 28.8661], [40.3811, 28.8515], [40.3829, 28.8368], [40.3857, 28.8278], [40.3908, 28.8149], [40.3910, 28.8052], [40.3939, 28.7933], [40.3935, 28.7838], [40.3300, 28.7838], [40.3300, 28.9796]]],
    sources: ['https://www.windfinder.com/windstatistics/mudanya', 'https://www.windfinder.com/windstatistics/gemlik', 'https://www.haber7.com/foto-galeri/69098-gemlik-korfezinde-lodos-musilaji-yogunlastirdi', 'https://www.milliyet.com.tr/galeri/modadan-tirilyeye-zorlu-mucadele-6008429', OSM]
  },
  {
    id: 'bodrum', name: 'Bodrum', region: 'Muğla, Türkiye', center: [37.0050, 27.4050],
    wind: { from: 345, tws: 12, shiftAmp: 15, shiftPeriod: 70, gust: 8, localName: 'Meltem' },
    waves: { h: 0.4, from: 320 },
    note: '2022 Optimist Dünya Şampiyonası. Yaz meltemi tepelerin üzerinden karadan eser: kıyıya yakın hafif, çok salınımlı ve puflu; öğleden sonra 18–23 knota çıkabilir.',
    land: [
      [[37.0264, 27.3729], [37.0253, 27.3840], [37.0166, 27.3803], [37.0076, 27.3793], [37.0003, 27.3743], [37.0057, 27.3825], [37.0063, 27.3884], [37.0162, 27.3892], [37.0288, 27.3957], [37.0306, 27.4059], [37.0192, 27.4100], [37.0262, 27.4176], [37.0342, 27.4227], [37.0321, 27.4373], [37.0229, 27.4417], [37.0081, 27.4535], [36.9972, 27.4702], [36.9892, 27.4829], [37.0600, 27.4900], [37.0600, 27.3700]],
      [[36.9966, 27.4297], [36.9962, 27.4241], [36.9917, 27.4254], [36.9877, 27.4352], [36.9834, 27.4393], [36.9767, 27.4463], [36.9704, 27.4501], [36.9638, 27.4689], [36.9600, 27.4789], [36.9675, 27.4924], [36.9729, 27.4900], [36.9775, 27.4806], [36.9802, 27.4699], [36.9833, 27.4592], [36.9872, 27.4491], [36.9923, 27.4398]]
    ],
    sources: ['https://en.wikipedia.org/wiki/Optimist_World_Championship', 'https://www.fanatik.com.tr/diger-sporlar/optimist-dunya-sampiyonasi-bodrumda-basladi-2289864', 'https://www.sail-world.com/news/252416/Team-GBR-at-the-2022-Arkas-Optimist-Worlds', 'https://www.sail-world.com/news/251206/Optimist-Worlds-Kiwis-have-good-speed-in-Bodrum', 'https://www.tyf.org.tr/faaliyetdosyasi/233404', OSM]
  },
  {
    id: 'marmaris', name: 'Marmaris', region: 'Muğla, Türkiye', center: [36.8300, 28.2720],
    wind: { from: 330, tws: 11, shiftAmp: 12, shiftPeriod: 80, gust: 7, localName: 'Meltem' },
    waves: { h: 0.2, from: 330 },
    note: 'Kapalı koy. Öğleden sonra kuvvetlenen kuzeybatı meltemi dağların üzerinden gelir: yönü ve şiddeti değişken, puflu. Koy içinde yön koy eksenine dönebilir.',
    land: [
      [[36.7900, 28.2557], [36.7998, 28.2418], [36.8059, 28.2330], [36.8136, 28.2414], [36.8251, 28.2429], [36.8376, 28.2498], [36.8463, 28.2594], [36.8526, 28.2685], [36.8534, 28.2777], [36.8488, 28.2829], [36.8404, 28.2922], [36.8306, 28.3003], [36.8297, 28.3103], [36.8215, 28.3123], [36.8174, 28.3118], [36.8104, 28.3293], [36.8800, 28.3300], [36.8800, 28.2000], [36.7900, 28.2000]],
      [[36.8171, 28.2904], [36.8149, 28.2869], [36.8127, 28.2783], [36.8133, 28.2692], [36.8065, 28.2731], [36.8001, 28.2706], [36.7957, 28.2773], [36.7921, 28.2845], [36.7958, 28.2923], [36.7964, 28.3014], [36.7948, 28.3105], [36.7993, 28.3073], [36.8046, 28.3014], [36.8110, 28.3056], [36.8174, 28.3094], [36.8175, 28.3036]],
      [[36.8030, 28.2588], [36.8062, 28.2611], [36.8095, 28.2591], [36.8078, 28.2550], [36.8085, 28.2505], [36.8076, 28.2461], [36.8046, 28.2489], [36.8012, 28.2566]]
    ],
    sources: ['https://12knots.com/en/itinerary/marmaris-7-days-sailing-itinerary', 'https://coastguidetr.com/en/news/10150/winds-caprice-in-marmaris', 'https://www.coastguidetr.com/en/haber/10041/marmariste-vuran-vurana', 'https://coastguidetr.com/en/news/10086/wind-shortage-in-marmaris', OSM]
  },
  {
    id: 'cesme', name: 'Çeşme', region: 'İzmir, Türkiye', center: [38.3350, 26.2650],
    wind: { from: 10, tws: 15, shiftAmp: 6, shiftPeriod: 120, gust: 6, localName: 'Meltem / Poyraz' },
    waves: { h: 0.6, from: 0 },
    note: '2025 Optimist Avrupa Şampiyonası (Mayıs–Haziran). Kuzeyden kuvvetli, oldukça kararlı ama puflu meltem; gün içinde kuvvetlenir.',
    land: [[[38.3692, 26.2873], [38.3628, 26.2838], [38.3541, 26.2836], [38.3421, 26.2862], [38.3325, 26.2940], [38.3235, 26.2839], [38.3136, 26.2798], [38.3032, 26.2825], [38.2943, 26.2758], [38.2872, 26.2615], [38.2853, 26.2488], [38.2700, 26.2450], [38.2700, 26.3450], [38.3247, 26.3386], [38.3325, 26.3173], [38.3437, 26.3171], [38.3542, 26.3241], [38.3692, 26.3096], [38.3554, 26.3026]]],
    sources: ['https://2025europeans.optiworld.org/', 'https://arkasnews.com/?p=26416', 'https://mgm.gov.tr/eng/marine-marinas.aspx?m=17221', OSM]
  },
  {
    id: 'riva', name: 'Riva del Garda', region: 'Trentino, İtalya', center: [45.8640, 10.8530],
    wind: { from: 190, tws: 12, shiftAmp: 5, shiftPeriod: 150, gust: 3, localName: 'Ora' },
    waves: { h: 0.3, from: 190 },
    note: 'Lake Garda Meeting (Paskalya, ~1000 Optimist) ve 2013, 2021 Dünya Şampiyonaları. Öğleden sonra güneyden Ora eser, gölün daralan kuzeyinde hızlanır; sabahları kuzeyden puflu Pelèr.',
    land: [
      [[45.8834, 10.8390], [45.8772, 10.8391], [45.8710, 10.8365], [45.8648, 10.8347], [45.8586, 10.8329], [45.8525, 10.8330], [45.8463, 10.8303], [45.8405, 10.8263], [45.8341, 10.8257], [45.8281, 10.8220], [45.8247, 10.8143], [45.8204, 10.8019], [45.8168, 10.7943], [45.8103, 10.7938], [45.8052, 10.7886], [45.8000, 10.7837], [45.8000, 10.7600], [45.9000, 10.7600], [45.9000, 10.8390]],
      [[45.9000, 10.8390], [45.8834, 10.8390], [45.8813, 10.8478], [45.8779, 10.8554], [45.8770, 10.8637], [45.8721, 10.8695], [45.8683, 10.8766], [45.8620, 10.8752], [45.8548, 10.8682], [45.8496, 10.8627], [45.8433, 10.8626], [45.8373, 10.8594], [45.8311, 10.8586], [45.8248, 10.8575], [45.8176, 10.8552], [45.8114, 10.8521], [45.8062, 10.8461], [45.8018, 10.8393], [45.8000, 10.9000], [45.9000, 10.9000]]
    ],
    sources: ['https://www.gardatrentino.it/en/outdoor/water-sports/winds', 'https://www.trentino.com/en/calendar/details/lake-garda-meeting-optimist', 'https://www.sail-world.com/news/237760/39th-Lake-Garda-Meeting-Optimist-day-1', 'https://en.wikipedia.org/wiki/Optimist_World_Championship', 'https://www.openstreetmap.org/relation/8569', OSM]
  },
  {
    id: 'palamos', name: 'Palamós', region: 'Katalonya, İspanya', center: [41.8300, 3.1150],
    wind: { from: 220, tws: 12, shiftAmp: 7, shiftPeriod: 110, gust: 4, localName: 'Garbí' },
    waves: { h: 0.5, from: 190 },
    note: 'Palamós Optimist Trophy (Şubat, ~550 tekne). En düzenli yarış rüzgârı güneybatıdan Garbí, 12–15 knot; kuzeyden puflu Tramuntana da eser.',
    land: [[[41.8000, 3.0651], [41.8108, 3.0673], [41.8200, 3.0728], [41.8261, 3.0824], [41.8314, 3.0875], [41.8353, 3.0939], [41.8415, 3.0978], [41.8451, 3.1051], [41.8482, 3.1131], [41.8473, 3.1215], [41.8417, 3.1201], [41.8424, 3.1285], [41.8451, 3.1358], [41.8507, 3.1451], [41.8586, 3.1501], [41.8625, 3.1555], [41.8663, 3.1767], [41.8786, 3.1788], [41.8800, 3.0600], [41.8000, 3.0600]]],
    sources: ['https://www.yachtsandyachting.com/news/282991/35th-Palamós-Optimist-Trophy-hits-550-entries', 'https://www.sail-world.com/news/271719/34th-Palamós-Optimist-Trophy-day-1', 'https://www.yachtsandyachting.com/news/293703/36th-Palamós-International-Optimist-Trophy-day-2', 'https://diaricatalunya.cat/en/baix-emporda/general/la-tramuntana-salva-el-trofeu-internacional-optimist-de-palamos', OSM]
  },
  {
    id: 'miami', name: 'Miami – Biscayne Bay', region: 'Florida, ABD', center: [25.7180, -80.2150],
    wind: { from: 90, tws: 12, shiftAmp: 6, shiftPeriod: 120, gust: 4, localName: 'Deniz meltemi' },
    waves: { h: 0.3, from: 90 },
    note: 'Orange Bowl International Youth Regatta (Aralık sonu). Öğlen dolan doğulu deniz meltemi, ~12 knot; soğuk cephelerden sonra kuzeyden 20–25 knot. Körfez düz, kısa çırpıntılı.',
    land: [
      [[25.6575, -80.2675], [25.6792, -80.2603], [25.6938, -80.2518], [25.7040, -80.2483], [25.7132, -80.2491], [25.7172, -80.2451], [25.7221, -80.2423], [25.7264, -80.2387], [25.7288, -80.2329], [25.7342, -80.2263], [25.7383, -80.2144], [25.7484, -80.2017], [25.7558, -80.1929], [25.7671, -80.1881], [25.7700, -80.3000], [25.6575, -80.3000]],
      [[25.7286, -80.1565], [25.7234, -80.1547], [25.7186, -80.1592], [25.7149, -80.1642], [25.7097, -80.1660], [25.7058, -80.1683], [25.6960, -80.1721], [25.6909, -80.1754], [25.6861, -80.1716], [25.6771, -80.1654], [25.6660, -80.1593], [25.6702, -80.1533], [25.6883, -80.1564], [25.6999, -80.1552], [25.7102, -80.1515], [25.7210, -80.1478], [25.7265, -80.1485]],
      [[25.7322, -80.1610], [25.7350, -80.1558], [25.7411, -80.1457], [25.7457, -80.1426], [25.7507, -80.1457], [25.7560, -80.1471], [25.7548, -80.1518], [25.7461, -80.1594], [25.7515, -80.1725], [25.7467, -80.1768], [25.7385, -80.1687], [25.7331, -80.1671]]
    ],
    sources: ['https://www.sail-world.com/news/244780/A-look-at-the-CGSCs-2021-Open-Orange-Bowl-Regatta', 'https://www.sailingscuttlebutt.com/?p=30758', 'https://thedailysail.com/inshore/02/29361/jim-saltonstall-looks-at-floridas-premier-regatta-venue-host-of-the-first-major-reg?page=0%2C1', OSM]
  },
  {
    id: 'portoroz', name: 'Portorož – Piran Körfezi', region: 'Slovenya / Hırvatistan', center: [45.5030, 13.5650],
    wind: { from: 295, tws: 10, shiftAmp: 8, shiftPeriod: 100, gust: 4, localName: 'Maestral' },
    waves: { h: 0.3, from: 280 },
    note: '2025 Optimist Dünya Şampiyonası. Öğlene doğru gelen kuzeybatılı termik deniz meltemi (Maestral), 6–18 knot; kuzeydoğudan bora puflu ve salınımlıdır.',
    land: [[[45.5361, 13.6497], [45.5399, 13.6156], [45.5341, 13.6014], [45.5262, 13.5887], [45.5305, 13.5652], [45.5219, 13.5663], [45.5139, 13.5725], [45.5130, 13.5886], [45.5074, 13.5948], [45.5031, 13.5903], [45.4803, 13.5905], [45.4763, 13.5883], [45.4800, 13.5777], [45.4868, 13.5626], [45.4987, 13.5312], [45.5036, 13.5152], [45.4998, 13.5056], [45.4600, 13.5000], [45.4600, 13.6600], [45.5361, 13.6600]]],
    sources: ['https://en.wikipedia.org/wiki/Optimist_World_Championship', 'https://www.portoroz.si/en/experience/events/9527-optimist-world-championship-2025', 'https://sailing-news.com/en/1/permanent/61240/optimist-world-championship-2025-portoroz-slo-final-day.html', 'https://www.sail-world.com/news/232583/Optimist-Europeans-at-Portoro%C5%BE-Slovenia-day-2', OSM]
  },
  {
    id: 'mardelplata', name: 'Mar del Plata', region: 'Buenos Aires, Arjantin', center: [-38.0450, -57.4950],
    wind: { from: 45, tws: 14, shiftAmp: 10, shiftPeriod: 90, gust: 5, localName: 'Kuzeydoğu meltemi' },
    waves: { h: 1.2, from: 135 },
    note: '2024 Optimist Dünya Şampiyonası (Aralık). Açık Atlantik: yazın kuzeydoğu deniz meltemi; güneybatı cephesi ~22 knot ve büyük dalga getirir. Güçlü akıntılar var.',
    land: [[[-38.1196, -57.5929], [-38.1090, -57.5744], [-38.1028, -57.5556], [-38.0980, -57.5426], [-38.0870, -57.5399], [-38.0825, -57.5357], [-38.0721, -57.5417], [-38.0603, -57.5377], [-38.0500, -57.5322], [-38.0414, -57.5236], [-38.0364, -57.5242], [-38.0325, -57.5296], [-38.0212, -57.5271], [-38.0158, -57.5253], [-38.0069, -57.5330], [-37.9991, -57.5408], [-37.9727, -57.5415], [-37.9700, -57.6500], [-38.1200, -57.6500]]],
    sources: ['https://d7qh6ksdplczd.cloudfront.net/sailing/wp-content/uploads/2025/03/04130200/2024-Class-Report-OPT.pdf', 'https://afloat.ie/sail/sailing-classes/optimist/item/65655-silver-and-bronze-fleet-spots-secured-for-irish-sailors-at-optimist-worlds-in-argentina', 'https://nautica.news/blog/2024-optimist-world-championship-in-argentina/', 'https://www.elmarplatense.com/con-el-viento-como-protagonista-vogt-encabeza-el-mundial-de-optimist', OSM]
  },
  {
    id: 'santpere', name: 'Sant Pere Pescador – Roses Körfezi', region: 'Katalonya, İspanya', center: [42.1850, 3.1400],
    wind: { from: 130, tws: 14, shiftAmp: 5, shiftPeriod: 140, gust: 4, localName: 'Marinada' },
    waves: { h: 0.7, from: 120 },
    note: '2023 Optimist Dünya Şampiyonası (Haziran). Öğleden sonra güneydoğudan karaya doğru kararlı termik meltem, 13–20 knot; kıyıda büyük dalga kırılması olabilir.',
    land: [[[42.2540, 3.1425], [42.2453, 3.1340], [42.2354, 3.1248], [42.2264, 3.1192], [42.2149, 3.1145], [42.2039, 3.1119], [42.1931, 3.1112], [42.1803, 3.1116], [42.1688, 3.1126], [42.1572, 3.1141], [42.1460, 3.1167], [42.1300, 3.1250], [42.1225, 3.1381], [42.1170, 3.1369], [42.1000, 3.1500], [42.1000, 3.0500], [42.2600, 3.0500]]],
    sources: ['https://en.wikipedia.org/wiki/Optimist_World_Championship', 'https://www.sailingscuttlebutt.com/2023/06/24/2023-optimist-world-championship/', 'https://media.sailing.org/sailing/wp-content/uploads/2023/03/06234243/2022-Class-report-OPT.pdf', 'https://barcelonalowdown.com/windsurfing-bay-roses-sant-pere-pescador/', OSM]
  },
  {
    id: 'braassemermeer', name: 'Braassemermeer', region: 'Güney Hollanda, Hollanda', center: [52.1960, 4.6540],
    wind: { from: 250, tws: 12, shiftAmp: 18, shiftPeriod: 60, gust: 9, localName: null },
    waves: { h: 0.15, from: 250 },
    note: 'Optimist Easter Regatta (Paskalya, ~230 tekne). Ağaç ve evlerle çevrili küçük gölde batı-güneybatı rüzgârı çok salınımlı ve puflu; su düz.',
    land: [
      [[52.2079, 4.6489], [52.2029, 4.6440], [52.1992, 4.6454], [52.1956, 4.6432], [52.1943, 4.6407], [52.1958, 4.6366], [52.1939, 4.6313], [52.1906, 4.6294], [52.1840, 4.6316], [52.1825, 4.6333], [52.1851, 4.6379], [52.1862, 4.6437], [52.1840, 4.6486], [52.1833, 4.6515], [52.1841, 4.6571], [52.1866, 4.6625], [52.1890, 4.6639], [52.1750, 4.6700], [52.1750, 4.6150], [52.2150, 4.6150]],
      [[52.2079, 4.6489], [52.2079, 4.6556], [52.2063, 4.6613], [52.2034, 4.6663], [52.1999, 4.6692], [52.1958, 4.6676], [52.1930, 4.6641], [52.1890, 4.6639], [52.1750, 4.6700], [52.1750, 4.6950], [52.2150, 4.6950], [52.2150, 4.6489]]
    ],
    sources: ['https://www.yachtsandyachting.com/news/195404/Optimist-Easter-International-in-Holland', 'https://www.yachtsandyachting.com/news/182155/Magic-Marine-Optimist-Easter-Regatta-overall', 'https://www.sailing.org/2004/04/13/light-winds-prevail/', OSM]
  }
];
