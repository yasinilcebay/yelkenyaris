// Yarış arayüzü: geri sayım/süre, sıradaki şamandıra ve mesafe, sıra, mini harita, rüzgâr göstergesi (salınım grafiği),
// hız (kn), TWA, uyarı bandı, ceza/protesto düğmeleri, dokunmatik tack düğmesi, sonuç tablosu.
using System.Collections.Generic;
using OptiRegata.Core;
using UnityEngine;
using UnityEngine.UIElements;

namespace OptiRegata
{
    public sealed class RaceHud : MonoBehaviour
    {
        VisualElement root, actions, results, resultsTable;
        Label timeSmall, timeBig, nextSmall, nextBig, rankBig, speed, pos, windText, waveText, banner, conn, keyhint, resTitle, resSub;
        Button penBtn, protBtn, turnBtn, camBtn, resBack, resClose;
        public CourseMapElement Map;
        public WindGauge Gauge;
        IPanel panel;
        float bannerUntil;
        string stickyText, stickyCls;

        public System.Action OnTurn, OnPenalty, OnProtest, OnCamera, OnZoomIn, OnZoomOut, OnQuit, OnBackToLobby, OnRestart;
        VisualElement pauseMenu;
        Button fsMenuBtn, resRestart;

        public static RaceHud Create(Transform parent)
        {
            var go = new GameObject("HUD"); go.transform.SetParent(parent, false);
            var h = go.AddComponent<RaceHud>();
            h.Build();
            return h;
        }

        static VisualElement Chip(VisualElement parent, out Label small, out Label big, string extra = null)
        {
            var c = new VisualElement(); c.AddToClassList("chip"); if (extra != null) c.AddToClassList(extra);
            small = Ui.Text("", "chip-small"); big = Ui.Text("", "chip-big");
            c.Add(small); c.Add(big); parent.Add(c); return c;
        }

        void Build()
        {
            root = Ui.CreateDocument(gameObject, "HUD");
            panel = root.panel;
            var hud = new VisualElement { pickingMode = PickingMode.Ignore }; hud.AddToClassList("hud"); root.Add(hud);
            var top = new VisualElement { pickingMode = PickingMode.Ignore }; top.AddToClassList("hud-top"); hud.Add(top);
            Chip(top, out timeSmall, out timeBig).pickingMode = PickingMode.Ignore;
            Chip(top, out nextSmall, out nextBig, "chip-mid").pickingMode = PickingMode.Ignore;
            Label rs; Chip(top, out rs, out rankBig).pickingMode = PickingMode.Ignore; rs.text = "Sıra";

            Map = new CourseMapElement { pickingMode = PickingMode.Ignore }; Map.AddToClassList("minimap"); Map.Pad = 30; hud.Add(Map);

            var side = new VisualElement(); side.AddToClassList("side-btns"); hud.Add(side);
            camBtn = Ui.Button("Kam", null, () => OnCamera?.Invoke()); side.Add(camBtn);
            side.Add(Ui.Button("+", null, () => OnZoomIn?.Invoke()));
            side.Add(Ui.Button("−", null, () => OnZoomOut?.Invoke()));
            if (AppWindow.CanToggleFullscreen) side.Add(Ui.Button("Tam", null, AppWindow.ToggleFullscreen));
            side.Add(Ui.Button("Çık", null, TogglePauseMenu));

            var dial = new VisualElement { pickingMode = PickingMode.Ignore }; dial.AddToClassList("dial"); hud.Add(dial);
            Gauge = new WindGauge { pickingMode = PickingMode.Ignore }; dial.Add(Gauge);
            var dt = new VisualElement { pickingMode = PickingMode.Ignore }; dt.AddToClassList("dial-text"); dial.Add(dt);
            speed = Ui.Text("", "speed"); pos = Ui.Text("", "pos"); windText = Ui.Text("", "wind"); waveText = Ui.Text("", "wind");
            dt.Add(speed); dt.Add(pos); dt.Add(windText); dt.Add(waveText);

            banner = Ui.Text("", "banner"); banner.pickingMode = PickingMode.Ignore; hud.Add(banner); Ui.Show(banner, false);

            actions = new VisualElement { pickingMode = PickingMode.Ignore }; actions.AddToClassList("actions"); hud.Add(actions);
            penBtn = Ui.Button("Ceza dönüşü (C)", "markbtn", () => OnPenalty?.Invoke()); actions.Add(penBtn);
            protBtn = Ui.Button("Protesto! (X)", "badbtn", () => OnProtest?.Invoke()); actions.Add(protBtn);
            Ui.Show(penBtn, false); Ui.Show(protBtn, false);

            turnBtn = Ui.Button("Tiramola", "touch-turn", () => OnTurn?.Invoke()); hud.Add(turnBtn);
            keyhint = Ui.Text("← → dümen · boşluk: tiramola/kavança · C ceza · X protesto · V kamera · fare tekerleği yakınlaştır", "keyhint");
            keyhint.pickingMode = PickingMode.Ignore; hud.Add(keyhint);

            conn = Ui.Text("Bağlantı koptu, yeniden bağlanılıyor…", "conn"); hud.Add(conn); Ui.Show(conn, false);

            // sonuçlar
            results = new VisualElement(); results.AddToClassList("overlay"); hud.Add(results); Ui.Show(results, false);
            var card = Ui.Card(results);
            resTitle = Ui.Title(""); card.Add(resTitle);
            resSub = Ui.Text("", "muted"); card.Add(resSub);
            var scroll = new ScrollView(); scroll.AddToClassList("scroll"); card.Add(scroll);
            resultsTable = new VisualElement(); resultsTable.AddToClassList("table"); scroll.Add(resultsTable);
            var row = Ui.Row(card);
            resClose = Ui.Button("Kapat", null, () => Ui.Show(results, false)); row.Add(resClose);
            row.Add(new VisualElement { style = { flexGrow = 1 } });
            resRestart = Ui.Button("Tekrar yarış", "markbtn", () => OnRestart?.Invoke()); row.Add(resRestart); Ui.Show(resRestart, false);
            resBack = Ui.Button("Lobiye dön", "primary", () => OnBackToLobby?.Invoke()); row.Add(resBack);

            // Esc / Çık menüsü
            pauseMenu = new VisualElement(); pauseMenu.AddToClassList("overlay"); hud.Add(pauseMenu); Ui.Show(pauseMenu, false);
            var pm = Ui.Card(pauseMenu);
            pm.Add(Ui.Title("Menü"));
            pm.Add(Ui.Text("Yarış sunucuda sürüyor; menü açıkken teknen yol almaya devam eder.", "muted"));
            pm.Add(Ui.Button("Yarışa dön", "primary", TogglePauseMenu));
            if (AppWindow.CanToggleFullscreen)
            {
                fsMenuBtn = Ui.Button(AppWindow.FullscreenLabel, null, () => { AppWindow.ToggleFullscreen(); fsMenuBtn.schedule.Execute(() => fsMenuBtn.text = AppWindow.FullscreenLabel).ExecuteLater(300); });
                pm.Add(fsMenuBtn);
            }
            pm.Add(Ui.Button("Menüye dön (odadan çık)", null, () => OnQuit?.Invoke()));
            if (AppWindow.CanQuit) pm.Add(Ui.Button("Oyundan çık", "badbtn", AppWindow.Quit));
        }

        public bool PauseMenuVisible { get { return pauseMenu.style.display == DisplayStyle.Flex; } }
        public void TogglePauseMenu()
        {
            bool on = !PauseMenuVisible;
            Ui.Show(pauseMenu, on);
            if (on && fsMenuBtn != null) fsMenuBtn.text = AppWindow.FullscreenLabel;
        }

        // Dokunma noktası bir düğmenin üstünde mi? (dümen sayılmasın)
        public bool IsOverUi(Vector2 screenPos)
        {
            if (panel == null) panel = root.panel;
            if (panel == null) return false;
            var p = RuntimePanelUtils.ScreenToPanel(panel, new Vector2(screenPos.x, Screen.height - screenPos.y));
            var picked = panel.Pick(p);
            return picked != null && picked.pickingMode == PickingMode.Position && !(picked == root || picked == root.parent);
        }

        public void SetConnection(bool ok) { Ui.Show(conn, !ok); }
        public void SetTouch(bool touch) { Ui.Show(turnBtn, touch); Ui.Show(keyhint, !touch); }
        public void SetCamName(string n) { camBtn.text = n.Substring(0, Mathf.Min(4, n.Length)); }

        public void Banner(string text, EventText.Tone tone, double seconds)
        {
            banner.text = text;
            banner.EnableInClassList("good", tone == EventText.Tone.Good);
            banner.EnableInClassList("bad", tone == EventText.Tone.Bad);
            bannerUntil = Time.time + (float)seconds;
        }
        public void Sticky(string text, string cls) { stickyText = text; stickyCls = cls; }

        void Update()
        {
            bool sticky = !string.IsNullOrEmpty(stickyText);
            bool on = sticky || Time.time < bannerUntil;
            if (sticky) { banner.text = stickyText; banner.EnableInClassList("bad", stickyCls == "bad"); banner.EnableInClassList("good", false); }
            Ui.Show(banner, on && results.style.display != DisplayStyle.Flex);
        }

        public void SetTop(string tSmall, string tBig, string nSmall, string nBig, string rank)
        {
            timeSmall.text = tSmall; timeBig.text = tBig; nextSmall.text = nSmall; nextBig.text = nBig; rankBig.text = rank;
        }
        public void SetDial(BoatState b, double waveH, double waveFrom)
        {
            speed.text = (b.Spd / Geo.Knot).ToString("0.0") + " kn";
            pos.text = Geo.PointOfSail(b.Twa) + (b.Twa >= 0 ? " · iskele kontra" : " · sancak kontra") + "  TWA " + Mathf.RoundToInt((float)System.Math.Abs(b.Twa)) + "°";
            windText.text = "Rüzgâr " + Mathf.RoundToInt((float)b.Ws) + " kn, " + Geo.WindName(b.Wd);
            waveText.text = waveH >= 0.05 ? "Dalga " + waveH.ToString("0.0") + " m, " + Geo.Compass(waveFrom) : "";
            Gauge.WindDir = b.Wd; Gauge.BoatHdg = b.Hdg; Gauge.Twa = b.Twa; Gauge.WaveH = waveH; Gauge.WaveFrom = waveFrom;
            Gauge.Sample(Time.time);
            turnBtn.text = System.Math.Abs(b.Twa) < 90 ? "Tiramola" : "Kavança";
        }
        public void SetActions(bool penalty, bool protest) { Ui.Show(penBtn, penalty); Ui.Show(protBtn, protest); }

        public bool ResultsVisible { get { return results.style.display == DisplayStyle.Flex; } }
        public void ShowResults(List<ResultRow> rows, int? myBoat, bool final, bool practice = false)
        {
            Ui.Show(resRestart, final && practice);
            resBack.text = practice ? "Menüye dön" : "Lobiye dön";
            Ui.Show(results, true);
            resultsTable.Clear();
            ResultRow me = null, winner = null; int place = 0, myPlace = 0;
            foreach (var r in rows)
            {
                bool ok = r.Fin && r.Code != "DSQ";
                if (ok) { place++; if (winner == null) winner = r; }
                if (myBoat.HasValue && r.Id == myBoat.Value) { me = r; myPlace = ok ? place : 0; }
                var tr = new VisualElement(); tr.AddToClassList("trow"); if (me == r) tr.AddToClassList("me");
                tr.Add(Ui.Text(ok ? place.ToString() : "", "tc-place"));
                var nm = new VisualElement(); nm.AddToClassList("tc-name"); nm.style.flexDirection = FlexDirection.Row;
                var dot = new VisualElement(); dot.AddToClassList("dot"); dot.style.backgroundColor = Ui.Hex(r.Color, Color.gray); nm.Add(dot);
                nm.Add(Ui.Text(r.Name + (me == r ? " (sen)" : "") + (r.Human ? "" : " (bot)"))); tr.Add(nm);
                tr.Add(Ui.Text(r.Code == "DSQ" ? "DSQ" : r.Fin ? Geo.FormatTime(r.FinT) : (final ? (string.IsNullOrEmpty(r.Code) ? "DNF" : r.Code) : "yarışıyor"), "tc-time"));
                tr.Add(Ui.Text(ok && winner != null && r != winner ? "+" + Geo.FormatTime(r.FinT - winner.FinT) : "", "tc-gap"));
                resultsTable.Add(tr);
            }
            if (me != null && myPlace > 0)
            {
                resTitle.text = myPlace == 1 ? "Birinci geldin!" : myPlace + ". oldun";
                resSub.text = Geo.FormatTime(me.FinT) + " sürede bitirdin" + (myPlace > 1 && winner != null ? ", birinciden " + Geo.FormatTime(me.FinT - winner.FinT) + " geride." : ".") + (final ? "" : " Diğerleri hâlâ yarışıyor.");
            }
            else { resTitle.text = me != null && me.Code == "DSQ" ? "Diskalifiye (DSQ)" : final ? "Yarış bitti" : "Sıralama"; resSub.text = ""; }
            resBack.SetEnabled(final);
        }
        public void HideResults() { Ui.Show(results, false); }
    }
}
