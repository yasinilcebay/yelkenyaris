// Race sahnesi: dünyayı kurar (su, yer, parkur, tekneler, kamera, ses, arayüz) ve sunucudan gelenleri her karede çizer.
// Unity fizik hesaplamaz: tekne konumları snapshot'lardan gelir; oyuncunun girdisi sunucuya gider.
using System.Collections.Generic;
using OptiRegata.Core;
using UnityEngine;

namespace OptiRegata
{
    public sealed class RaceScene : MonoBehaviour
    {
        RoomSession session;
        RaceMeta meta;
        CameraRig rig;
        WaterSurface water;
        CourseView course;
        RaceHud hud;
        RaceAudio audioFx;
        BoatInput input;
        readonly Dictionary<int, BoatView> boats = new Dictionary<int, BoatView>();
        BoatView me;
        float hudT, lastNoGo = -99, resultsAt = -1;
        bool myFinishedShown;

        void Start()
        {
            AppSettings.Apply();
            session = RoomSession.Ensure();
            meta = session.Race;
            if (meta == null) { SceneLoader.Load(session.HasRoom ? SceneLoader.Lobby : SceneLoader.Menu); return; }

            rig = CameraRig.Create();
            water = WaterSurface.Create(rig.transform);
            VenueLoader.Create(session.Room != null ? session.Room.Venue : null);
            course = CourseView.Create(meta.Course);
            int? myId = session.MyBoatId;
            foreach (var b in meta.Boats)
            {
                var v = BoatView.Create(b, myId.HasValue && b.Id == myId.Value);
                boats[b.Id] = v;
                if (v.IsMe) me = v;
            }
            CourseLogic.Mid(meta.Course.Pin, meta.Course.Committee, out var sx, out var sy);
            float cx, cz; Geo.ToUnity(sx, sy, out cx, out cz);
            rig.CourseCenter = new Vector3(cx, 0, cz);
            rig.Target = me != null ? me.transform : null;
            water.Follow = me != null ? me.transform : rig.transform;
            if (me == null) rig.SetMode(CamMode.Tactical);

            audioFx = RaceAudio.Create(transform);
            hud = RaceHud.Create(transform);
            hud.Map.Course = meta.Course; hud.Map.Venue = session.Room != null ? session.Room.Venue : null;
            hud.OnTurn = Turn; hud.OnPenalty = () => session.SendPenalty(); hud.OnProtest = () => session.SendProtest();
            hud.OnCamera = CycleCamera; hud.OnQuit = Quit;
            hud.OnBackToLobby = () => { if (session.IsPractice) Quit(); else SceneLoader.Load(SceneLoader.Lobby); };
            hud.OnRestart = () => session.PracticeRestart();
            hud.OnZoomIn = () => ZoomBy(0.8f); hud.OnZoomOut = () => ZoomBy(1.25f);
            hud.SetCamName(CameraRig.ModeName(rig.Mode));

            input = gameObject.AddComponent<BoatInput>();
            input.OnTurn = Turn; input.OnPenalty = () => session.SendPenalty(); input.OnProtest = () => session.SendProtest(); input.OnCamera = CycleCamera;
            input.IsOverUi = hud.IsOverUi;

            session.EventReceived += OnEvent;
            session.RaceStarted += OnNewRace;
            session.ResultsReceived += OnResults;
            session.RoomClosed += OnClosed;
            session.ConnectionChanged += hud.SetConnection;
            session.RoomChanged += OnRoom;

            if (session.Buffer.Latest == null || session.Buffer.Latest.Phase == "pre") audioFx.PlayHorn(true);
            if (me == null) hud.Banner("Yarış sürüyor, izliyorsun. Sonraki yarışta sen de yarışacaksın.", EventText.Tone.Info, 4);
            else if (session.IsPractice) hud.Banner("Antrenman: geri sayım başladı. Start hattının altında kal.", EventText.Tone.Info, 3);
            else hud.Banner("Geri sayım başladı. Start hattının altında kal.", EventText.Tone.Info, 3);
            if (session.Results != null) OnResults(session.Results);
        }

        void OnDestroy()
        {
            if (session == null) return;
            session.EventReceived -= OnEvent; session.RaceStarted -= OnNewRace; session.ResultsReceived -= OnResults;
            session.RoomClosed -= OnClosed; session.RoomChanged -= OnRoom;
            if (hud != null) session.ConnectionChanged -= hud.SetConnection;
        }

        void Turn() { if (me != null) session.SendTurn(); }
        void CycleCamera() { rig.Cycle(); hud.SetCamName(CameraRig.ModeName(rig.Mode)); }
        void ZoomBy(float k) { rig.ZoomBy(k); }
        void Quit() { session.Leave(); SceneLoader.Load(SceneLoader.Menu); }
        void OnClosed(string msg) { SceneLoader.Load(SceneLoader.Menu); }
        void OnNewRace(RaceMeta m) { SceneLoader.Reload(); }
        void OnRoom(RoomState r) { if (r.Phase == "lobby" && !hud.ResultsVisible) SceneLoader.Load(SceneLoader.Lobby); }
        void OnResults(List<ResultRow> rows) { hud.ShowResults(rows, me != null ? me.Id : (int?)null, true, session.IsPractice); }

        void OnEvent(GameEvent e)
        {
            if (e.Type == "gun" || e.Type == "sequence") audioFx.PlayHorn(true);
            if (e.Type == "recall" || e.Type == "postpone") { audioFx.PlayHorn(false); Invoke(nameof(SecondHorn), 0.7f); }
            int myId = me != null ? me.Id : -1;
            EventText.Tone tone; double sec;
            if (e.Type == "gun" && me != null && me.State.IsOcs) return;
            string text = EventText.For(e, myId, meta.Course, session.NameOf, out tone, out sec);
            if (text != null && (me != null || e.Boat == null)) hud.Banner(text, tone, sec);
            if (e.Type == "finish" && e.Boat == myId) resultsAt = Time.time + 1.8f;
        }
        void SecondHorn() { audioFx.PlayHorn(false); }

        void Update()
        {
            if (meta == null) return;
            var kb = UnityEngine.InputSystem.Keyboard.current;
            if (kb != null && kb.escapeKey.wasPressedThisFrame) hud.TogglePauseMenu();
            double now = Time.realtimeSinceStartupAsDouble;
            var latest = session.Buffer.Latest;
            if (latest == null) return;
            double serverNow = session.Buffer.ServerNow(now), renderT = session.Buffer.RenderTime(now);

            water.SetConditions(latest.WaveH, latest.WaveFrom, latest.Tws, latest.WindDir);
            water.SetPuffs(latest.Puffs);
            water.SetTime((float)renderT);
            rig.WindDir = (float)latest.WindDir;

            BoatState? mine = null;
            if (me != null && me.HasState)
            {
                mine = me.State;
                if (!me.State.IsFinished) session.SendRudder(BoatInput.Rudder);
            }
            course.Tick(mine, latest.WindDir, meta.Course.Helpers);
            hud.SetTouch(BoatInput.TouchActive);

            bool pre = latest.Phase == "pre";
            double toGun = latest.Gun.HasValue ? latest.Gun.Value - serverNow : double.PositiveInfinity;
            audioFx.Tick(toGun, pre, (float)latest.Tws, (float)latest.WaveH,   // ekrandaki sayımla aynı (oyun saniyesi)
                mine.HasValue ? (float)mine.Value.Spd : 0, mine.HasValue && System.Math.Abs(mine.Value.Twa) < 37);

            // sabit uyarılar
            string sticky = null, cls = null;
            if (pre && !latest.Gun.HasValue) sticky = "Start ertelendi (AP). Hakemin yeni sayımını bekle.";
            else if (mine.HasValue && latest.Phase == "race" && mine.Value.IsOcs) { sticky = "Erken çıkış! Start hattının altına dön, sonra yeniden geç."; cls = "bad"; }
            else if (mine.HasValue && pre && AboveLine(mine.Value)) sticky = "Hattın üstündesin! Sayım bitmeden altına dön.";
            hud.Sticky(sticky, cls);
            if (mine.HasValue && !mine.Value.IsFinished && System.Math.Abs(mine.Value.Twa) < 35 && mine.Value.Spd < 0.7 && mine.Value.AutoKind == 0 && Time.time - lastNoGo > 7)
            {
                lastNoGo = Time.time; hud.Banner("Rüzgârın içinde kaldın. Dümeni bir yana kır, yelken dolsun.", EventText.Tone.Info, 2.6);
            }
            if (resultsAt > 0 && Time.time > resultsAt && !myFinishedShown) { myFinishedShown = true; resultsAt = -1; ShowLiveResults(); }

            hudT -= Time.deltaTime;
            if (hudT <= 0) { hudT = 0.12f; UpdateHud(latest, serverNow, mine); }
        }

        // Start hattının parkur tarafında mı? (ilk şamandıraya bakan taraf)
        bool AboveLine(BoatState b)
        {
            var c = meta.Course;
            double dx = c.Committee[0] - c.Pin[0], dy = c.Committee[1] - c.Pin[1];
            double nx = -dy, ny = dx;
            if (c.Route.Count > 0 && c.Route[0] < c.Marks.Count)
            {
                var m = c.Marks[c.Route[0]];
                if ((m.X - c.Pin[0]) * nx + (m.Y - c.Pin[1]) * ny < 0) { nx = -nx; ny = -ny; }
            }
            return (b.X - c.Pin[0]) * nx + (b.Y - c.Pin[1]) * ny > 0;
        }

        void ShowLiveResults()
        {
            if (session.Results != null) { OnResults(session.Results); return; }
            var latest = session.Buffer.Latest; if (latest == null) return;
            var rows = new List<ResultRow>();
            foreach (var id in latest.Order)
            {
                BoatState b; latest.TryGet(id, out b); var m = session.MetaOf(id);
                rows.Add(new ResultRow { Id = id, Name = m != null ? m.Name : "?", Color = m != null ? m.Color : "#ffffff", Human = m != null && m.Human, Fin = b.IsFinished, FinT = b.FinT, Code = b.IsDsq ? "DSQ" : "" });
            }
            hud.ShowResults(rows, me != null ? me.Id : (int?)null, false);
        }

        void UpdateHud(Snapshot latest, double serverNow, BoatState? mine)
        {
            string tS, tB;
            if (latest.Phase == "pre") { if (!latest.Gun.HasValue) { tS = "Start"; tB = "AP"; } else { tS = "Start'a"; tB = Geo.FormatTime(System.Math.Ceiling(latest.Gun.Value - serverNow)); } }
            else { tS = "Süre"; tB = Geo.FormatTime(mine.HasValue && mine.Value.IsFinished ? mine.Value.FinT : serverNow - (latest.Gun ?? serverNow)); }
            string nS = "", nB = "", rank = "";
            var boatsList = new List<(Vector2, Color, bool)>();
            foreach (var b in latest.Boats)
            {
                BoatView v; boats.TryGetValue(b.Id, out v);
                boatsList.Add((new Vector2((float)b.X, (float)b.Y), v != null ? Ui.Hex(v.Meta.Color, Color.white) : Color.white, v != null && v.IsMe));
            }
            hud.Map.Boats.Clear(); hud.Map.Boats.AddRange(boatsList);
            if (mine.HasValue)
            {
                var b = mine.Value;
                var t = CourseLogic.Next(meta.Course, b);
                nS = t.Sub + (b.IsFinished ? "" : ", " + Mathf.RoundToInt((float)t.Distance) + " m"); nB = t.Label;
                int idx = System.Array.IndexOf(latest.Order, b.Id);
                rank = (idx + 1) + "/" + latest.Order.Length;
                hud.Map.NextMark = t.Kind == TargetKind.Mark ? t.MarkIndex : -1;
                hud.SetDial(b, latest.WaveH, latest.WaveFrom);
                bool owes = b.OwesPenalty && !b.InPenaltyTurn && !b.IsFinished;
                hud.SetActions(owes, session.CanProtest(b.Id, serverNow));
            }
            else
            {
                nS = "İzleyici"; nB = latest.Phase == "race" ? "Yarış sürüyor" : "Start bekleniyor"; rank = latest.Order.Length + " tekne";
                hud.SetActions(false, false);
            }
            hud.Map.MarkDirtyRepaint();
            hud.SetTop(tS, tB, nS, nB, rank);
        }
    }
}
