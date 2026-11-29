// Kalıcı oturum: bağlantı, oda durumu, yarış, snapshot tamponu. Sahneler arasında yaşar (DontDestroyOnLoad).
// Olayları C# event olarak yayınlar. Kopma sonrası aynı kod + ad + token ile kendiliğinden geri katılır.
using System;
using System.Collections.Generic;
using OptiRegata.Core;
using UnityEngine;

namespace OptiRegata
{
    public sealed class RoomSession : MonoBehaviour
    {
        public static RoomSession Instance { get; private set; }

        public static RoomSession Ensure()
        {
            if (Instance != null) return Instance;
            var go = new GameObject("RoomSession");
            DontDestroyOnLoad(go);
            Instance = go.AddComponent<RoomSession>();
            go.AddComponent<WindowHotkeys>();
            return Instance;
        }

        public readonly NetClient Net = new NetClient();
        public readonly SnapshotBuffer Buffer = new SnapshotBuffer();
        public readonly InputThrottle Throttle = new InputThrottle();

        public HelloMsg Hello { get; private set; }
        public string Code { get; private set; }
        public string Name { get; private set; }
        public int? Pid { get; private set; }
        public RoomState Room { get; private set; }
        public RaceMeta Race { get; private set; }
        public List<Incident> Incidents { get; private set; } = new List<Incident>();
        public List<ResultRow> Results { get; private set; }
        public string LastError { get; private set; }
        public bool Connected { get { return Net.IsOpen; } }
        public bool HasRoom { get { return Room != null && Pid.HasValue; } }
        bool joining;

        public event Action<RoomState> RoomChanged;
        public event Action<Cond> CondChanged;
        public event Action<RaceMeta> RaceStarted;
        public event Action<GameEvent> EventReceived;
        public event Action<List<Incident>> IncidentsChanged;
        public event Action<List<ResultRow>> ResultsReceived;
        public event Action<ErrorMsg> ErrorReceived;
        public event Action Joined;
        public event Action<string> RoomClosed;
        public event Action<bool> ConnectionChanged;

        void Awake()
        {
            Net.Opened += OnOpened;
            Net.Closed += () => ConnectionChanged?.Invoke(false);
            Net.Message += OnMessage;
        }

        public void Connect(string url) { Net.Connect(url); }

        public void Join(string code, string name)
        {
            Code = code; Name = name; joining = true; LastError = null;
            AppSettings.PlayerName = name;
            if (Net.IsOpen) Net.Send(Outgoing.Join(code, name, AppSettings.TokenFor(code)));
        }

        // Tek başına antrenman: sunucu bu oyuncuya özel, botlu ve hakemsiz bir oda açar; yarış hemen başlar.
        public void Practice(string name, string venue, int bots, int level)
        {
            Name = name; joining = true; LastError = null;
            AppSettings.PlayerName = name;
            pendingPractice = Outgoing.Practice(name, venue, bots, level);
            if (Net.IsOpen) { Net.Send(pendingPractice); pendingPractice = null; }
        }
        public void PracticeRestart() { Net.Send(Outgoing.PracticeRestart()); }
        public bool IsPractice { get { return Room != null && Room.Practice; } }
        string pendingPractice;

        public void Leave()
        {
            Net.Send(Outgoing.Leave());
            Code = null; Pid = null; Room = null; Race = null; Results = null; Incidents.Clear(); Buffer.Clear(); joining = false;
        }

        void OnOpened()
        {
            ConnectionChanged?.Invoke(true);
            Throttle.Reset();
            // Yeniden bağlanma: aynı kod + ad + token ile geri katıl (antrenman odası da aynı yolla döner).
            if (!string.IsNullOrEmpty(Code) && !string.IsNullOrEmpty(Name)) Net.Send(Outgoing.Join(Code, Name, AppSettings.TokenFor(Code)));
            else if (pendingPractice != null) { Net.Send(pendingPractice); pendingPractice = null; }
        }

        void Update() { Net.Tick(); }

        double Now { get { return Time.realtimeSinceStartupAsDouble; } }

        void OnMessage(string json)
        {
            string type;
            object msg = ProtocolParser.Parse(json, out type);
            if (msg == null) return;
            switch (type)
            {
                case "hello":
                    Hello = (HelloMsg)msg;
                    if (Hello.V != Proto.Version) LastError = "Oyun sürümü sunucuyla uyumsuz. Oyunu güncelle.";
                    break;
                case "joined":
                    {
                        var j = (JoinedMsg)msg;
                        Pid = j.Pid; Name = j.Name; Code = j.Code; joining = false;
                        AppSettings.SaveToken(j.Code, j.Token);
                        Joined?.Invoke();
                        break;
                    }
                case "room":
                    Room = (RoomState)msg;
                    if (Room.Course != null) Buffer.Speed = Math.Max(0.1, Room.Course.Speed);
                    if (Room.Phase == "lobby") { Race = null; }
                    RoomChanged?.Invoke(Room);
                    break;
                case "cond":
                    if (Room != null) Room.Cond = (Cond)msg;
                    CondChanged?.Invoke((Cond)msg);
                    break;
                case "race":
                    Race = (RaceMeta)msg;
                    Buffer.Clear(); Buffer.Speed = Math.Max(0.1, Race.Course.Speed);
                    Results = null; Incidents = new List<Incident>(); Throttle.Reset();
                    RaceStarted?.Invoke(Race);
                    break;
                case "snap":
                    Buffer.Add((Snapshot)msg, Now);
                    break;
                case "ev":
                    foreach (var e in (List<GameEvent>)msg) EventReceived?.Invoke(e);
                    break;
                case "inc":
                    Incidents = (List<Incident>)msg;
                    IncidentsChanged?.Invoke(Incidents);
                    break;
                case "results":
                    Results = (List<ResultRow>)msg;
                    ResultsReceived?.Invoke(Results);
                    break;
                case "error":
                    {
                        var e = (ErrorMsg)msg;
                        LastError = e.Msg;
                        // İlk katılma reddedildiyse kodu unut (yeniden bağlanınca tekrar denenmesin).
                        if (joining) { joining = false; if (!Pid.HasValue) Code = null; }
                        if (e.Code == "noRoom" || e.Code == "replaced") { Code = null; Pid = null; Room = null; Race = null; }
                        ErrorReceived?.Invoke(e);
                        break;
                    }
                case "closed":
                    {
                        string m = ((ClosedMsg)msg).Msg;
                        Code = null; Pid = null; Room = null; Race = null; Buffer.Clear();
                        RoomClosed?.Invoke(m);
                        break;
                    }
                case "pong":
                    Net.OnPong(((PongMsg)msg).C);
                    break;
            }
        }

        // ---------- yarış yardımcıları ----------
        public int? MyBoatId
        {
            get
            {
                if (Race == null || !Pid.HasValue) return null;
                foreach (var b in Race.Boats) if (b.Pid == Pid) return b.Id;
                return null;
            }
        }
        public BoatMeta MetaOf(int id)
        {
            if (Race == null) return null;
            foreach (var b in Race.Boats) if (b.Id == id) return b;
            return null;
        }
        public string NameOf(int id) { var m = MetaOf(id); return m != null ? m.Name : "?"; }

        public void SendRudder(int rud) { if (Throttle.ShouldSend(rud, Now)) Net.Send(Outgoing.Rudder(rud)); }
        public void SendTurn() { Net.Send(Outgoing.Turn()); }
        public void SendPenalty() { Net.Send(Outgoing.Penalty()); }
        public void SendProtest() { Net.Send(Outgoing.Protest()); }

        // Protesto edilebilecek açık bir olay var mı? (bana yol verilmeyen, süresi dolmamış)
        public bool CanProtest(int myBoat, double serverNow)
        {
            foreach (var i in Incidents) if (i.Other == myBoat && i.Status == "open" && !i.Protest && serverNow <= i.Deadline) return true;
            return false;
        }
    }
}
