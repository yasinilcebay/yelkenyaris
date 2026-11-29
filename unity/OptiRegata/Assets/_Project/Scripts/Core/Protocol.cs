// docs/protocol.md'deki mesajların C# karşılıkları ve ayrıştırıcı.
// Yansıma (reflection) kullanmadan elle ayrıştırılır: WebGL/IL2CPP kod budamasından etkilenmez.
using System;
using System.Collections.Generic;
using System.Globalization;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace OptiRegata.Core
{
    public static class Proto
    {
        public const int Version = 1;
    }

    public sealed class VenueInfo { public string Id, Name, Region; }
    public sealed class HelloMsg { public int V; public int SnapHz; public int MaxPlayers; public List<VenueInfo> Venues = new List<VenueInfo>(); }
    public sealed class JoinedMsg { public string Code, Token, Name, Color; public int Pid; public bool Practice; }
    public sealed class CreatedMsg { public string Code, Token, Link; public bool Rejoin; }
    public sealed class ErrorMsg { public string Code, Msg; }
    public sealed class ClosedMsg { public string Msg; }
    public sealed class PongMsg { public double C; }

    public sealed class Cond
    {
        public double WindFrom, Tws, ShiftAmp, ShiftPeriod, Gust, WaveH, WaveFrom;
    }
    public sealed class MarkInfo { public double X, Y; public int Side; }
    public sealed class CourseData
    {
        public List<MarkInfo> Marks = new List<MarkInfo>();
        public List<int> Route = new List<int>();
        public double[] Pin = new double[2], Committee = new double[2], FinishA = new double[2], FinishB = new double[2];
        public string Venue;
        public double Countdown, Speed = 1;
        public bool Helpers, Rules;
    }
    public sealed class VenueData
    {
        public string Id, Name, Region, Note;
        public double[] Center = new double[2];
        public List<List<double[]>> Land = new List<List<double[]>>();
    }
    public sealed class PlayerInfo { public int Pid; public string Name, Color, Client; public bool Online; public int? BoatId; }
    public sealed class RoomState
    {
        public string Code, Phase, Link, RacePhase;
        public int Fleet, RaceNo, MaxPlayers;
        public bool RefOnline, Postponed, Practice;
        public CourseData Course;
        public VenueData Venue;
        public Cond Cond;
        public List<PlayerInfo> Players = new List<PlayerInfo>();
    }
    public sealed class BoatMeta { public int Id; public string Name, Color, SailNo; public bool Human; public int? Pid; public double Skill; }
    public sealed class RaceMeta { public CourseData Course; public List<BoatMeta> Boats = new List<BoatMeta>(); }

    public struct BoatState
    {
        public const int Started = 1, Ocs = 2, Fin = 4, Autopilot = 8, Dsq = 16, Owes = 32;
        public int Id;
        public double X, Y, Hdg, Spd, Twa, Wd, Ws, Shadow;
        public int Flags, Leg, Stage, AutoDir, AutoKind;
        public double FinT, AutoRem, Rud, Heel;
        public bool Has(int f) { return (Flags & f) != 0; }
        public bool IsStarted { get { return Has(Started); } }
        public bool IsOcs { get { return Has(Ocs); } }
        public bool IsFinished { get { return Has(Fin); } }
        public bool IsAutopilot { get { return Has(Autopilot); } }
        public bool IsDsq { get { return Has(Dsq); } }
        public bool OwesPenalty { get { return Has(Owes); } }
        public bool InPenaltyTurn { get { return AutoKind == 3; } }
        public bool IsTurning { get { return AutoKind == 1 || AutoKind == 2; } }
    }
    public struct Puff { public double X, Y, R, S, F; }
    public sealed class Snapshot
    {
        public double T;
        public string Phase;
        public double? Gun;
        public double WindDir, Tws, WaveH, WaveFrom;
        public Puff[] Puffs = new Puff[0];
        public BoatState[] Boats = new BoatState[0];
        public int[] Order = new int[0];
        public double RecvTime;   // istemci saatine göre alınma anı (sn), SnapshotBuffer doldurur
        public bool TryGet(int id, out BoatState b)
        {
            for (int i = 0; i < Boats.Length; i++) if (Boats[i].Id == id) { b = Boats[i]; return true; }
            b = default(BoatState); return false;
        }
    }
    public sealed class GameEvent
    {
        public string Type;
        public int? Boat;
        public int Mark = -1, Place, Inc, Other = -1, From = -1;
        public string Rule, Text, Verdict, Mode;
    }
    public sealed class Incident
    {
        public int Id, By, Turns;
        public int? Other;
        public double T, Deadline;
        public string Rule, Status;
        public bool Protest;
    }
    public sealed class ResultRow { public int Id; public string Name, Color, SailNo, Code; public bool Human, Fin; public int? Pid; public double FinT; }

    // ---------- ayrıştırma ----------
    public static class ProtocolParser
    {
        static string S(JObject o, string k) { var t = o[k]; return t == null || t.Type == JTokenType.Null ? null : t.ToString(); }
        static double D(JToken t, double d = 0) { if (t == null || t.Type == JTokenType.Null) return d; try { return t.Value<double>(); } catch { return d; } }
        static int I(JToken t, int d = 0) { if (t == null || t.Type == JTokenType.Null) return d; try { return (int)Math.Round(t.Value<double>()); } catch { return d; } }
        static int? NI(JToken t) { if (t == null || t.Type == JTokenType.Null) return null; return I(t); }
        static bool B(JToken t) { return t != null && t.Type == JTokenType.Boolean && t.Value<bool>(); }
        static double[] P2(JToken t) { var a = t as JArray; return a == null || a.Count < 2 ? new double[2] : new[] { D(a[0]), D(a[1]) }; }

        // Mesajın tipini ve nesnesini döndürür. Bilinmeyen tip ya da bozuk JSON: null.
        public static object Parse(string json, out string type)
        {
            type = null;
            JObject o;
            try { o = JObject.Parse(json); } catch (JsonException) { return null; }
            type = S(o, "type");
            switch (type)
            {
                case "hello":
                    {
                        var h = new HelloMsg { V = I(o["v"]), SnapHz = I(o["snapHz"], 15), MaxPlayers = I(o["maxPlayers"], 10) };
                        var vs = o["venues"] as JArray;
                        if (vs != null) foreach (var v in vs) h.Venues.Add(new VenueInfo { Id = (string)v["id"], Name = (string)v["name"], Region = (string)v["region"] });
                        return h;
                    }
                case "joined": return new JoinedMsg { Code = S(o, "code"), Pid = I(o["pid"]), Token = S(o, "token"), Name = S(o, "name"), Color = S(o, "color"), Practice = B(o["practice"]) };
                case "created": return new CreatedMsg { Code = S(o, "code"), Token = S(o, "token"), Link = S(o, "link"), Rejoin = B(o["rejoin"]) };
                case "room": return ParseRoom(o);
                case "cond": return ParseCond(o["cond"] as JObject);
                case "race": return ParseRace(o);
                case "snap": return ParseSnapshot(o);
                case "ev": return ParseEvents(o);
                case "inc": return ParseIncidents(o);
                case "results": return ParseResults(o);
                case "error": return new ErrorMsg { Code = S(o, "code"), Msg = S(o, "msg") };
                case "closed": return new ClosedMsg { Msg = S(o, "msg") };
                case "pong": return new PongMsg { C = D(o["c"]) };
                default: return null;
            }
        }

        public static Cond ParseCond(JObject o)
        {
            var c = new Cond();
            if (o == null) return c;
            c.WindFrom = D(o["windFrom"]); c.Tws = D(o["tws"]); c.ShiftAmp = D(o["shiftAmp"]); c.ShiftPeriod = D(o["shiftPeriod"]);
            c.Gust = D(o["gust"]); c.WaveH = D(o["waveH"]); c.WaveFrom = D(o["waveFrom"]);
            return c;
        }
        public static CourseData ParseCourse(JObject o)
        {
            var c = new CourseData();
            if (o == null) return c;
            var marks = o["marks"] as JArray;
            if (marks != null) foreach (var m in marks) c.Marks.Add(new MarkInfo { X = D(m["x"]), Y = D(m["y"]), Side = I(m["side"], 1) == -1 ? -1 : 1 });
            var route = o["route"] as JArray;
            if (route != null) foreach (var r in route) c.Route.Add(I(r));
            var st = o["start"] as JObject; if (st != null) { c.Pin = P2(st["pin"]); c.Committee = P2(st["committee"]); }
            var fi = o["finish"] as JObject; if (fi != null) { c.FinishA = P2(fi["a"]); c.FinishB = P2(fi["b"]); }
            c.Venue = S(o, "venue"); c.Countdown = D(o["countdown"], 60); c.Speed = D(o["speed"], 1);
            c.Helpers = B(o["helpers"]); c.Rules = B(o["rules"]);
            return c;
        }
        public static VenueData ParseVenue(JObject o)
        {
            if (o == null) return null;
            var v = new VenueData { Id = S(o, "id"), Name = S(o, "name"), Region = S(o, "region"), Note = S(o, "note"), Center = P2(o["center"]) };
            var land = o["land"] as JArray;
            if (land != null) foreach (var poly in land)
                {
                    var list = new List<double[]>();
                    var pa = poly as JArray;
                    if (pa != null) foreach (var p in pa) list.Add(P2(p));
                    if (list.Count >= 3) v.Land.Add(list);
                }
            return v;
        }
        static RoomState ParseRoom(JObject o)
        {
            var r = new RoomState
            {
                Code = S(o, "code"), Phase = S(o, "phase"), Link = S(o, "link"), RacePhase = S(o, "racePhase"),
                Fleet = I(o["fleet"]), RaceNo = I(o["raceNo"]), MaxPlayers = I(o["maxPlayers"], 10),
                RefOnline = B(o["refOnline"]), Postponed = B(o["postponed"]), Practice = B(o["practice"]),
                Course = ParseCourse(o["courseData"] as JObject), Venue = ParseVenue(o["venue"] as JObject), Cond = ParseCond(o["cond"] as JObject)
            };
            var ps = o["players"] as JArray;
            if (ps != null) foreach (var p in ps)
                    r.Players.Add(new PlayerInfo { Pid = I(p["pid"]), Name = (string)p["name"], Color = (string)p["color"], Client = (string)p["client"], Online = B(p["online"]), BoatId = NI(p["boatId"]) });
            return r;
        }
        static RaceMeta ParseRace(JObject o)
        {
            var r = new RaceMeta { Course = ParseCourse(o["courseData"] as JObject) };
            var bs = o["boats"] as JArray;
            if (bs != null) foreach (var b in bs)
                    r.Boats.Add(new BoatMeta { Id = I(b["id"]), Name = (string)b["name"], Color = (string)b["color"], SailNo = (string)b["sailNo"], Human = B(b["human"]), Pid = NI(b["pid"]), Skill = D(b["skill"], 1) });
            return r;
        }
        public static Snapshot ParseSnapshot(JObject o)
        {
            var s = new Snapshot { T = D(o["t"]), Phase = S(o, "ph") };
            var g = o["gun"]; s.Gun = g == null || g.Type == JTokenType.Null ? (double?)null : D(g);
            var env = o["env"] as JArray;
            if (env != null && env.Count >= 4) { s.WindDir = D(env[0]); s.Tws = D(env[1]); s.WaveH = D(env[2]); s.WaveFrom = D(env[3]); }
            var puffs = o["puffs"] as JArray;
            if (puffs != null)
            {
                s.Puffs = new Puff[puffs.Count];
                for (int i = 0; i < puffs.Count; i++) { var p = (JArray)puffs[i]; s.Puffs[i] = new Puff { X = D(p[0]), Y = D(p[1]), R = D(p[2]), S = D(p[3]), F = D(p[4]) }; }
            }
            var boats = o["b"] as JArray;
            if (boats != null)
            {
                s.Boats = new BoatState[boats.Count];
                for (int i = 0; i < boats.Count; i++)
                {
                    var a = (JArray)boats[i];
                    Func<int, double> at = k => k < a.Count ? D(a[k]) : 0;
                    s.Boats[i] = new BoatState
                    {
                        Id = (int)at(0), X = at(1), Y = at(2), Hdg = at(3), Spd = at(4), Twa = at(5), Wd = at(6), Ws = at(7), Shadow = at(8),
                        Flags = (int)at(9), Leg = (int)at(10), Stage = (int)at(11), FinT = at(12), AutoDir = (int)at(13), AutoRem = at(14),
                        Rud = at(15), AutoKind = (int)at(16), Heel = at(17)
                    };
                }
            }
            var ord = o["o"] as JArray;
            if (ord != null) { s.Order = new int[ord.Count]; for (int i = 0; i < ord.Count; i++) s.Order[i] = I(ord[i]); }
            return s;
        }
        static List<GameEvent> ParseEvents(JObject o)
        {
            var list = new List<GameEvent>();
            var l = o["list"] as JArray; if (l == null) return list;
            foreach (var item in l)
            {
                var a = item as JArray; if (a == null || a.Count < 1) continue;
                var e = new GameEvent { Type = a[0].ToString(), Boat = a.Count > 1 ? NI(a[1]) : null };
                var x = a.Count > 2 ? a[2] as JObject : null;
                if (x != null)
                {
                    e.Mark = I(x["mark"], -1); e.Place = I(x["place"]); e.Inc = I(x["inc"]); e.Other = I(x["other"], -1); e.From = I(x["from"], -1);
                    e.Rule = S(x, "rule"); e.Text = S(x, "text"); e.Verdict = S(x, "verdict"); e.Mode = S(x, "mode");
                }
                list.Add(e);
            }
            return list;
        }
        static List<Incident> ParseIncidents(JObject o)
        {
            var list = new List<Incident>();
            var l = o["list"] as JArray; if (l == null) return list;
            foreach (var i in l)
                list.Add(new Incident { Id = I(i["id"]), T = D(i["t"]), Rule = (string)i["rule"], By = I(i["by"]), Other = NI(i["other"]), Turns = I(i["turns"], 2), Status = (string)i["status"], Protest = B(i["protest"]), Deadline = D(i["deadline"]) });
            return list;
        }
        static List<ResultRow> ParseResults(JObject o)
        {
            var list = new List<ResultRow>();
            var l = o["list"] as JArray; if (l == null) return list;
            foreach (var r in l)
                list.Add(new ResultRow { Id = I(r["id"]), Name = (string)r["name"], Color = (string)r["color"], SailNo = (string)r["sailNo"], Code = (string)r["code"] ?? "", Human = B(r["human"]), Fin = B(r["fin"]), Pid = NI(r["pid"]), FinT = D(r["finT"]) });
            return list;
        }
    }

    // ---------- giden mesajlar ----------
    public static class Outgoing
    {
        static string Obj(params object[] kv)
        {
            var o = new JObject();
            for (int i = 0; i + 1 < kv.Length; i += 2) if (kv[i + 1] != null) o[(string)kv[i]] = JToken.FromObject(kv[i + 1]);
            o["v"] = Proto.Version;
            return o.ToString(Formatting.None);
        }
        public static string Join(string code, string name, string token) { return Obj("type", "join", "code", code, "name", name, "token", token, "client", "unity"); }
        public static string Rudder(int rud) { return Obj("type", "input", "rud", Math.Sign(rud)); }
        public static string Turn() { return Obj("type", "input", "turn", true); }
        public static string Penalty() { return Obj("type", "input", "penalty", true); }
        public static string Protest() { return Obj("type", "input", "protest", true); }
        public static string Leave() { return Obj("type", "leave"); }
        // Tek başına antrenman: level 0 kolay, 1 orta, 2 zor
        public static string Practice(string name, string venue, int bots, int level) { return Obj("type", "practice", "name", name, "venue", venue, "bots", bots, "level", level, "client", "unity"); }
        public static string PracticeRestart() { return Obj("type", "practiceRestart"); }
        public static string Ping(double c) { return Obj("type", "ping", "c", Math.Round(c, 3)); }
    }

    public static class Colors
    {
        // "#ff6b1a" → (r, g, b) 0–1
        public static bool TryParseHex(string hex, out float r, out float g, out float b)
        {
            r = g = b = 1;
            if (string.IsNullOrEmpty(hex) || hex[0] != '#' || hex.Length != 7) return false;
            int v;
            if (!int.TryParse(hex.Substring(1), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out v)) return false;
            r = ((v >> 16) & 255) / 255f; g = ((v >> 8) & 255) / 255f; b = (v & 255) / 255f;
            return true;
        }
    }
}
