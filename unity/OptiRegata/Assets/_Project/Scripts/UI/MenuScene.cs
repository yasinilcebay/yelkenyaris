// Menü: kodla katıl, tek başına antrenman (şimdilik pasif), ayarlar, hakkında.
using System.Text.RegularExpressions;
using UnityEngine;
using UnityEngine.UIElements;

namespace OptiRegata
{
    public sealed class MenuScene : MonoBehaviour
    {
        VisualElement main, join, settings, about;
        TextField codeField, nameField;
        Label joinErr;
        RoomSession session;

        void Start()
        {
            AppSettings.Apply();
            session = RoomSession.Ensure();
            if (!session.Connected && string.IsNullOrEmpty(session.Net.Url)) session.Connect(GameConfig.Load().ResolveServerUrl());
            var root = Ui.CreateDocument(gameObject, "Menu");
            var wrap = new VisualElement(); wrap.AddToClassList("bottom-left"); root.Add(wrap);
            main = Ui.Card(wrap);
            main.Add(Ui.Title("Opti Regata", "brand"));
            main.Add(Ui.Text("Optimist yarış antrenmanı. Hakem parkuru çizer, öğrenciler aynı rüzgârda canlı yarışır.", "muted"));
            main.Add(Ui.Button("Kodla katıl", "primary", () => ShowPanel(join)));
            var solo = Ui.Button("Tek başına antrenman (yakında)", null, null); solo.SetEnabled(false); main.Add(solo);
            main.Add(Ui.Button("Ayarlar", null, () => ShowPanel(settings)));
            main.Add(Ui.Button("Hakkında", "small", () => ShowPanel(about)));

            // ---- katıl ----
            join = Ui.Card(wrap);
            join.Add(Ui.Title("Odaya katıl"));
            codeField = new TextField("Davet kodu") { maxLength = 64 }; codeField.AddToClassList("field");
            nameField = new TextField("Adın") { maxLength = 14, value = AppSettings.PlayerName }; nameField.AddToClassList("field");
            join.Add(codeField); join.Add(nameField);
            joinErr = Ui.Text("", "err"); join.Add(joinErr);
            join.Add(Ui.Button("Katıl", "markbtn", DoJoin));
            join.Add(Ui.Button("Geri", "small", () => ShowPanel(main)));

            // ---- ayarlar ----
            settings = Ui.Card(wrap);
            BuildSettings(settings, () => ShowPanel(main));

            // ---- hakkında ----
            about = Ui.Card(wrap);
            about.Add(Ui.Title("Hakkında"));
            about.Add(Ui.Text("Opti Regata: Optimist yarış antrenmanı. Fizik sunucuda koşar; bu uygulama sunucudan gelen yarışı 3D çizer.", "text"));
            about.Add(Ui.Text("Kıyı çizgileri: © OpenStreetMap katkıcıları (ODbL). Yükseklik verisi: Mapzen/AWS Terrain Tiles (SRTM, GMTED, ETOPO1 vb. kaynaklardan; tools/venue-builder/README.md). Yazı tipleri: Bricolage Grotesque, Atkinson Hyperlegible (SIL Open Font License).", "muted"));
            about.Add(Ui.Button("Geri", "small", () => ShowPanel(main)));

            // WebGL: sayfa adresinde ?oda=123456 ya da ?kod=123456 varsa kodu doldur ve katılma panelini aç.
            string pre = CodeFromUrl(Application.absoluteURL);
            if (!string.IsNullOrEmpty(pre)) { codeField.value = pre; ShowPanel(join); }
            else ShowPanel(main);

            session.Joined += OnJoined;
            session.ErrorReceived += OnError;
        }

        void OnDestroy()
        {
            if (session == null) return;
            session.Joined -= OnJoined; session.ErrorReceived -= OnError;
        }

        public static void BuildSettings(VisualElement card, System.Action onBack)
        {
            card.Add(Ui.Title("Ayarlar"));
            card.Add(Ui.Text("Grafik kalitesi", "muted"));
            var row = Ui.Row(card);
            Button[] segs = new Button[3];
            for (int i = 0; i < 3; i++)
            {
                var q = (Quality)i;
                segs[i] = Ui.Button(AppSettings.QualityName(q), "seg", () => { AppSettings.Quality = q; for (int k = 0; k < 3; k++) segs[k].EnableInClassList("on", k == (int)AppSettings.Quality); });
                segs[i].EnableInClassList("on", i == (int)AppSettings.Quality);
                row.Add(segs[i]);
            }
            var vol = new Slider("Ses", 0, 1) { value = AppSettings.Volume }; vol.AddToClassList("field");
            vol.RegisterValueChangedCallback(e => AppSettings.Volume = e.newValue);
            card.Add(vol);
            var sway = new Toggle("Kamera dalgayla sallansın") { value = AppSettings.CameraSway }; sway.AddToClassList("field");
            sway.RegisterValueChangedCallback(e => AppSettings.CameraSway = e.newValue);
            card.Add(sway);
            card.Add(Ui.Text("Sunucu: " + (RoomSession.Instance != null ? RoomSession.Instance.Net.Url : "-"), "muted"));
            if (onBack != null) card.Add(Ui.Button("Geri", "small", onBack));
        }

        void ShowPanel(VisualElement which)
        {
            foreach (var p in new[] { main, join, settings, about }) Ui.Show(p, p == which);
            if (which == join) { joinErr.text = ""; (string.IsNullOrEmpty(codeField.value) ? codeField : nameField).Focus(); }
        }

        public static string CodeFromUrl(string url)
        {
            if (string.IsNullOrEmpty(url)) return null;
            var m = Regex.Match(url, @"[?&#](?:oda|kod)=(\d{6})");
            return m.Success ? m.Groups[1].Value : null;
        }

        void DoJoin()
        {
            string raw = codeField.value ?? "";
            string code = CodeFromUrl(raw) ?? Regex.Replace(raw, @"\D", "");
            string name = (nameField.value ?? "").Trim();
            if (code.Length != 6) { joinErr.text = "Davet kodu 6 haneli olmalı."; return; }
            if (name.Length == 0) { joinErr.text = "Adını yaz."; return; }
            if (!session.Connected) { joinErr.text = "Sunucuya bağlanılamadı, tekrar deneniyor…"; }
            else joinErr.text = "Bağlanılıyor…";
            session.Join(code, name);
        }

        void OnJoined() { SceneLoader.Load(session.Race != null ? SceneLoader.Race : SceneLoader.Lobby); }
        void OnError(Core.ErrorMsg e) { if (join != null) joinErr.text = e.Msg; }
    }
}
