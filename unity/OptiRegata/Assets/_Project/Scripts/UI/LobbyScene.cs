// Lobi: yer, rüzgâr, dalga, oyuncu listesi (canlı), parkurun üstten görünümü. Hakem başlatınca Race sahnesine geçer.
using OptiRegata.Core;
using UnityEngine;
using UnityEngine.UIElements;

namespace OptiRegata
{
    public sealed class LobbyScene : MonoBehaviour
    {
        RoomSession session;
        Label title, status, conn;
        VisualElement facts, players;
        CourseMapElement map;

        void Start()
        {
            AppSettings.Apply();
            session = RoomSession.Ensure();
            if (!session.HasRoom && string.IsNullOrEmpty(session.Code)) { SceneLoader.Load(SceneLoader.Menu); return; }
            var root = Ui.CreateDocument(gameObject, "Lobby");
            var wrap = new VisualElement(); wrap.AddToClassList("center"); root.Add(wrap);
            var card = Ui.Card(wrap);
            title = Ui.Title("Oda"); card.Add(title);
            status = Ui.Text("", "status"); card.Add(status);
            facts = new VisualElement(); facts.AddToClassList("facts"); card.Add(facts);
            map = new CourseMapElement(); card.Add(map);
            card.Add(Ui.Text("Yelkenciler", "muted"));
            players = new VisualElement(); players.AddToClassList("plist"); card.Add(players);
            card.Add(Ui.Button("Odadan çık", "small", () => { session.Leave(); SceneLoader.Load(SceneLoader.Menu); }));
            conn = Ui.Text("Bağlantı koptu, yeniden bağlanılıyor…", "conn"); root.Add(conn); Ui.Show(conn, false);

            session.RoomChanged += Render;
            session.CondChanged += OnCond;
            session.RaceStarted += OnRace;
            session.RoomClosed += OnClosed;
            session.ConnectionChanged += OnConn;
            Render(session.Room);
        }

        void OnDestroy()
        {
            if (session == null) return;
            session.RoomChanged -= Render; session.CondChanged -= OnCond; session.RaceStarted -= OnRace;
            session.RoomClosed -= OnClosed; session.ConnectionChanged -= OnConn;
        }

        void OnCond(Cond c) { Render(session.Room); }
        void OnConn(bool ok) { Ui.Show(conn, !ok); }
        void OnClosed(string msg) { SceneLoader.Load(SceneLoader.Menu); }
        void OnRace(RaceMeta m) { if (session.MyBoatId.HasValue || session.Room == null || session.Room.Phase == "running") SceneLoader.Load(SceneLoader.Race); }

        void Update()
        {
            // Yarış sürerken katıldıysa (izleyici) ya da race mesajı lobiye gelmeden önce geldiyse
            if (session != null && session.Race != null && session.Room != null && session.Room.Phase == "running") SceneLoader.Load(SceneLoader.Race);
        }

        static void Fact(VisualElement parent, string k, string v)
        {
            var r = new VisualElement(); r.AddToClassList("fact");
            r.Add(Ui.Text(k, "fact-k")); r.Add(Ui.Text(v, "fact-v")); parent.Add(r);
        }

        void Render(RoomState room)
        {
            if (room == null) { status.text = "Odaya bağlanılıyor…"; return; }
            string code = room.Code ?? "";
            title.text = "Oda " + (code.Length == 6 ? code.Substring(0, 3) + " " + code.Substring(3) : code);
            status.text = room.Phase == "lobby" ? "Merhaba " + session.Name + "! Hakemin start vermesini bekliyorsun."
                : room.Phase == "running" ? "Yarış sürüyor…" : "Yarış bitti. Hakem yeni yarışı başlatınca otomatik geçilir.";
            if (!room.RefOnline) status.text += " (Hakemin bağlantısı yok.)";
            facts.Clear();
            var c = room.Cond ?? new Cond();
            if (room.Venue != null) Fact(facts, "Yer", room.Venue.Name + ", " + room.Venue.Region);
            Fact(facts, "Rüzgâr", Geo.WindName(c.WindFrom) + " (" + Geo.Compass(c.WindFrom) + "), " + Mathf.RoundToInt((float)c.Tws) + " kn");
            Fact(facts, "Salınım", c.ShiftAmp > 0 ? "±" + Mathf.RoundToInt((float)c.ShiftAmp) + "°, " + Mathf.RoundToInt((float)c.ShiftPeriod) + " sn" : "yok");
            Fact(facts, "Dalga", c.WaveH >= 0.05 ? c.WaveH.ToString("0.0") + " m, " + Geo.Compass(c.WaveFrom) : "düz su");
            if (room.Course != null) Fact(facts, "Rota", "Start, " + string.Join(", ", room.Course.Route.ConvertAll(i => (i + 1).ToString())) + ", Bitiş");
            Fact(facts, "Tekne", room.Fleet + " (boş yerleri sanal rakipler doldurur)");
            map.Course = room.Course; map.Venue = room.Venue; map.MarkDirtyRepaint();
            players.Clear();
            foreach (var p in room.Players)
            {
                var row = new VisualElement(); row.AddToClassList("player");
                var dot = new VisualElement(); dot.AddToClassList("dot"); dot.style.backgroundColor = Ui.Hex(p.Color, Color.gray); row.Add(dot);
                var l = Ui.Text(p.Name + (p.Pid == session.Pid ? " (sen)" : "") + (p.Online ? "" : " (bağlantı yok)") + (p.Client == "unity" ? " · 3D" : ""), p.Online ? null : "off");
                row.Add(l); players.Add(row);
            }
        }
    }
}
