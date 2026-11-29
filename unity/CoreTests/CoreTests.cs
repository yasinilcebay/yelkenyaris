using System;
using System.Linq;
using OptiRegata.Core;
using Xunit;

public class GeoTests
{
    [Fact]
    public void AngleHelpers()
    {
        Assert.Equal(-170, Geo.Norm180(190), 9);
        Assert.Equal(350, Geo.Norm360(-10), 9);
        Assert.Equal(0, Geo.LerpAngle(350, 10, 0.5), 9);
    }

    [Fact]
    public void UnityConversionMatchesProtocol()
    {
        // Sim: y güneye artar. Unity: Z kuzeye artar. Kuzeydeki nokta (y = -100) → Z = +100.
        float ux, uz; Geo.ToUnity(30, -100, out ux, out uz);
        Assert.Equal(30f, ux); Assert.Equal(100f, uz);
        // hdg 90 (doğu) → Unity +X; hdg 0 (kuzey) → Unity +Z
        double x, z; Geo.BvecUnity(90, out x, out z); Assert.Equal(1, x, 9); Assert.Equal(0, z, 9);
        Geo.BvecUnity(0, out x, out z); Assert.Equal(0, x, 9); Assert.Equal(1, z, 9);
        Assert.Equal(90, Geo.Bearing(1, 0), 9);
    }

    [Fact]
    public void TurkishNamesAndTime()
    {
        Assert.Equal("Poyraz", Geo.WindName(45));
        Assert.Equal("Lodos", Geo.WindName(225));
        Assert.Equal("KD", Geo.Compass(40));
        Assert.Equal("1:05", Geo.FormatTime(65.9));
        Assert.Equal("Orsa", Geo.PointOfSail(-50));
    }
}

public class ProtocolTests
{
    // docs/protocol.md örnekleri (sunucudan alınmış gerçek mesajlar)
    const string Room = "{\"type\":\"room\",\"code\":\"414648\",\"phase\":\"lobby\",\"fleet\":10,\"raceNo\":0,\"link\":\"http://x/?oda=414648\",\"course\":\"Wz\",\"courseData\":{\"marks\":[{\"x\":141,\"y\":-141,\"side\":1},{\"x\":28,\"y\":-198,\"side\":-1}],\"route\":[0,1],\"start\":{\"pin\":[-32,-32],\"committee\":[32,32]},\"finish\":{\"a\":[54,31],\"b\":[96,31]},\"venue\":\"mudanya\",\"countdown\":60,\"speed\":1.5,\"helpers\":true,\"rules\":true},\"venue\":{\"id\":\"mudanya\",\"name\":\"Mudanya\",\"region\":\"Bursa, Türkiye\",\"center\":[40.4,28.88],\"note\":\"n\",\"land\":[[[8444,4865],[7494,4710],[5476,4854],[0,9000]]]},\"cond\":{\"windFrom\":45,\"tws\":12,\"shiftAmp\":6,\"shiftPeriod\":120,\"gust\":4,\"waveH\":0.4,\"waveFrom\":45},\"maxPlayers\":10,\"refOnline\":true,\"postponed\":false,\"racePhase\":null,\"players\":[{\"pid\":1,\"name\":\"Ayşe\",\"online\":true,\"color\":\"#ff3d7f\",\"boatId\":null,\"client\":\"unity\"}]}";
    const string Snap = "{\"type\":\"snap\",\"t\":12.35,\"ph\":\"pre\",\"gun\":60,\"env\":[45.21,14,0.4,45],\"puffs\":[[101.6,233.5,39.3,-0.231,1]],\"b\":[[0,-53.18,21.18,310,1.2,-95.2,45.3,13.8,1,33,1,0,0,0,0,0.3,3,8.4],[1,10,20,90,2,50,45,12,0.9,0,0,0,0,0,0,0,0]],\"o\":[1,0]}";

    [Fact]
    public void ParsesRoomState()
    {
        string type; var r = (RoomState)ProtocolParser.Parse(Room, out type);
        Assert.Equal("room", type);
        Assert.Equal("414648", r.Code); Assert.Equal("lobby", r.Phase); Assert.Null(r.RacePhase);
        Assert.Equal(2, r.Course.Marks.Count); Assert.Equal(-1, r.Course.Marks[1].Side);
        Assert.Equal(new[] { 0, 1 }, r.Course.Route.ToArray());
        Assert.Equal(96, r.Course.FinishB[0]); Assert.Equal(1.5, r.Course.Speed);
        Assert.Equal("Mudanya", r.Venue.Name); Assert.Single(r.Venue.Land); Assert.Equal(4, r.Venue.Land[0].Count);
        Assert.Equal(0.4, r.Cond.WaveH);
        Assert.Equal("Ayşe", r.Players[0].Name); Assert.Null(r.Players[0].BoatId); Assert.Equal("unity", r.Players[0].Client);
    }

    [Fact]
    public void ParsesSnapshotIncludingFlagsAndHeel()
    {
        string type; var s = (Snapshot)ProtocolParser.Parse(Snap, out type);
        Assert.Equal("snap", type);
        Assert.Equal(12.35, s.T); Assert.Equal(60, s.Gun); Assert.Equal(14, s.Tws);
        Assert.Single(s.Puffs); Assert.True(s.Puffs[0].S < 0);
        BoatState b; Assert.True(s.TryGet(0, out b));
        Assert.True(b.IsStarted); Assert.True(b.OwesPenalty); Assert.False(b.IsFinished);
        Assert.True(b.InPenaltyTurn); Assert.Equal(8.4, b.Heel);
        BoatState c; Assert.True(s.TryGet(1, out c)); Assert.Equal(0, c.Heel);   // eski sunucu: heel alanı yok
        Assert.Equal(new[] { 1, 0 }, s.Order);
    }

    [Fact]
    public void ParsesEventsResultsErrorsAndIgnoresUnknown()
    {
        string type;
        var ev = (System.Collections.Generic.List<GameEvent>)ProtocolParser.Parse("{\"type\":\"ev\",\"list\":[[\"gun\",null,{}],[\"rounded\",1,{\"mark\":0}],[\"incident\",3,{\"inc\":1,\"rule\":\"10\",\"other\":1,\"text\":\"Kural 10\"}]]}", out type);
        Assert.Equal(3, ev.Count); Assert.Null(ev[0].Boat); Assert.Equal(0, ev[1].Mark); Assert.Equal(1, ev[2].Other); Assert.Equal("10", ev[2].Rule);
        var res = (System.Collections.Generic.List<ResultRow>)ProtocolParser.Parse("{\"type\":\"results\",\"done\":true,\"list\":[{\"id\":1,\"name\":\"A\",\"color\":\"#fff000\",\"human\":true,\"pid\":1,\"sailNo\":\"TUR 2\",\"fin\":true,\"finT\":512.4,\"code\":\"\"}]}", out type);
        Assert.True(res[0].Fin); Assert.Equal(512.4, res[0].FinT);
        var err = (ErrorMsg)ProtocolParser.Parse("{\"type\":\"error\",\"code\":\"version\",\"msg\":\"x\"}", out type);
        Assert.Equal("version", err.Code);
        Assert.Null(ProtocolParser.Parse("{\"type\":\"bilinmeyen\"}", out type));
        Assert.Null(ProtocolParser.Parse("bozuk json", out type));
    }

    [Fact]
    public void OutgoingMessagesCarryVersionAndClient()
    {
        var j = Newtonsoft.Json.Linq.JObject.Parse(Outgoing.Join("123456", "Ayşe", null));
        Assert.Equal("join", (string)j["type"]); Assert.Equal("unity", (string)j["client"]); Assert.Equal(1, (int)j["v"]);
        Assert.Null(j["token"]);
        var r = Newtonsoft.Json.Linq.JObject.Parse(Outgoing.Rudder(-5));
        Assert.Equal(-1, (int)r["rud"]);
    }

    [Fact]
    public void PracticeMessagesAndVenueList()
    {
        string type;
        var h = (HelloMsg)ProtocolParser.Parse("{\"type\":\"hello\",\"v\":1,\"snapHz\":15,\"maxPlayers\":10,\"venues\":[{\"id\":\"mudanya\",\"name\":\"Mudanya\",\"region\":\"Bursa, Türkiye\"},{\"id\":\"riva\",\"name\":\"Riva del Garda\",\"region\":\"İtalya\"}]}", out type);
        Assert.Equal(2, h.Venues.Count); Assert.Equal("riva", h.Venues[1].Id);
        var j = (JoinedMsg)ProtocolParser.Parse("{\"type\":\"joined\",\"code\":\"123456\",\"pid\":1,\"token\":\"t\",\"name\":\"A\",\"color\":\"#fff000\",\"practice\":true}", out type);
        Assert.True(j.Practice);
        var p = Newtonsoft.Json.Linq.JObject.Parse(Outgoing.Practice("Ayşe", "riva", 4, 2));
        Assert.Equal("practice", (string)p["type"]); Assert.Equal(4, (int)p["bots"]); Assert.Equal(2, (int)p["level"]); Assert.Equal("unity", (string)p["client"]);
    }

    [Fact]
    public void HexColor()
    {
        float r, g, b; Assert.True(Colors.TryParseHex("#ffd23f", out r, out g, out b));
        Assert.Equal(1f, r); Assert.Equal(0xd2 / 255f, g, 5);
        Assert.False(Colors.TryParseHex("kırmızı", out r, out g, out b));
    }
}

public class ServerUrlTests
{
    [Theory]
    [InlineData("ws://localhost:3000", "ws://localhost:3000/ws")]
    [InlineData("ws://localhost:3000/ws", "ws://localhost:3000/ws")]
    [InlineData("localhost:3000", "ws://localhost:3000/ws")]
    [InlineData(" http://192.168.1.20:3000/ ", "ws://192.168.1.20:3000/ws")]
    [InlineData("https://games.ilcebay.com/yelken/", "wss://games.ilcebay.com/yelken/ws")]
    [InlineData("games.ilcebay.com/yelken", "wss://games.ilcebay.com/yelken/ws")]
    [InlineData("https://games.ilcebay.com/yelken/play/?oda=123456", "wss://games.ilcebay.com/yelken/ws")]
    [InlineData("wss://valiant-pink-raven-71.hostingersite.com", "wss://valiant-pink-raven-71.hostingersite.com/ws")]
    public void NormalizesTypedAddresses(string input, string expected) { Assert.Equal(expected, ServerUrl.Normalize(input)); }

    [Fact]
    public void RejectsEmpty() { Assert.Null(ServerUrl.Normalize("  ")); }
}

public class SnapshotBufferTests
{
    static Snapshot S(double t, double x, double hdg) =>
        new Snapshot { T = t, Boats = new[] { new BoatState { Id = 7, X = x, Y = 0, Hdg = hdg, Spd = 2 } } };

    [Fact]
    public void InterpolatesWith100msDelay()
    {
        var buf = new SnapshotBuffer { Speed = 1, InterpDelay = 0.1 };
        buf.Add(S(10.0, 0, 350), 100.0);
        buf.Add(S(10.1, 10, 10), 100.1);
        // 100.15'te sunucu zamanı ~10.15, çizim zamanı ~10.05 → iki snapshot'ın ortası
        BoatState b; Assert.True(buf.TrySample(7, 100.15, out b));
        Assert.Equal(5, b.X, 6);
        Assert.Equal(0, b.Hdg, 6);  // 350 → 10 kuzeyden geçerek
    }

    [Fact]
    public void ExtrapolatesBrieflyThenStops()
    {
        var buf = new SnapshotBuffer { Speed = 1, InterpDelay = 0.1, MaxExtrapolate = 0.25 };
        buf.Add(S(10.0, 0, 90), 100.0);
        BoatState b; Assert.True(buf.TrySample(7, 101.0, out b));   // 0,9 sn sonra, ama en fazla 0,25 sn uzatılır
        Assert.Equal(0.5, b.X, 6);
    }

    [Fact]
    public void ClockOffsetUsesFastestPacketAndGameSpeed()
    {
        var buf = new SnapshotBuffer { Speed = 2 };
        buf.Add(S(20, 0, 0), 100.0);      // offset = 20 - 200 = -180
        buf.Add(S(20.2, 0, 0), 100.3);    // geç gelen paket: offset = 20.2 - 200.6 = -180.4 → yavaş uyum
        // offset = -180 + (-0.4 · 0.02) = -180.008 → ServerNow(101) = 202 - 180.008
        Assert.Equal(21.992, buf.ServerNow(101.0), 6);
        buf.Add(S(10, 0, 0), 101.0);       // sıra dışı eski paket araya girer, en yeni değişmez
        Assert.Equal(20.2, buf.Latest.T);
    }
}

public class WaveTests
{
    [Fact]
    public void FlatWaterWhenNoWaves()
    {
        var w = new WaveModel(); w.Set(0, 0);
        double nx, ny, nz; Assert.Equal(0, w.HeightAndNormal(5, 5, 3, out nx, out ny, out nz), 9);
        Assert.Equal(1, ny, 9);
    }

    [Fact]
    public void HeightBoundedAndPeriodMatchesServer()
    {
        var w = new WaveModel(); w.Set(1.0, 45);
        Assert.Equal(3.8, WaveModel.Period(1.0), 9);   // sunucu waves.js: 1.6 + 2.2·H
        double max = 0;
        for (int i = 0; i < 400; i++) max = Math.Max(max, Math.Abs(w.Height01(i * 1.7, i * 0.9, i * 0.13)));
        Assert.True(max > 0.3 && max <= 1.0 * 0.5 * (1 + 0.45 + 0.28 + 0.16) + 1e-6, "yükseklik " + max);
    }

    [Fact]
    public void InverseDisplacementFindsSurfaceUnderPoint()
    {
        var w = new WaveModel(); w.Set(1.2, 270);
        double x = 12.3, z = -4.5, t = 7.7, nx, ny, nz;
        double h = w.HeightAndNormal(x, z, t, out nx, out ny, out nz);
        // Bulunan ızgara noktası kaydırılınca tekrar (x, z)'ye gelmeli
        double x0 = x, z0 = z, dx, dy, dz;
        for (int i = 0; i < 6; i++) { w.Displace(x0, z0, t, out dx, out dy, out dz); x0 = x - dx; z0 = z - dz; }
        w.Displace(x0, z0, t, out dx, out dy, out dz);
        Assert.Equal(x, x0 + dx, 2); Assert.Equal(z, z0 + dz, 2); Assert.Equal(h, dy, 2);
        Assert.True(ny > 0.5);
    }

    [Fact]
    public void WavesTravelAwayFromSource()
    {
        var w = new WaveModel(); w.Set(0.5, 0);   // kuzeyden gelir → güneye (Unity -Z) ilerler
        Assert.True(w.C[0].DirZ < -0.99);
    }
}

public class InputTests
{
    [Fact]
    public void ThrottleSendsOnlyChangesAtMost20PerSecond()
    {
        var th = new InputThrottle();
        Assert.False(th.ShouldSend(0, 0));          // değişiklik yok
        Assert.True(th.ShouldSend(-1, 0.00));
        Assert.False(th.ShouldSend(1, 0.02));       // 50 ms dolmadı
        Assert.True(th.ShouldSend(1, 0.06));
        Assert.False(th.ShouldSend(1, 1.0));        // aynı değer
        th.Reset(); Assert.True(th.ShouldSend(0, 2.0));   // yeniden bağlanınca mevcut değer bir kez gönderilir
    }

    [Fact]
    public void PredictorLeadsThenDecays()
    {
        var p = new VisualPredictor();
        double h = 0;
        for (int i = 0; i < 6; i++) h = p.Apply(0, 1, 2, false, 1 / 60.0);
        Assert.True(Geo.Norm180(h) > 0, "dümen sağa: model hemen sağa dönmeye başlar");
        for (int i = 0; i < 120; i++) h = p.Apply(0, 0, 2, false, 1 / 60.0);
        Assert.True(Math.Abs(Geo.Norm180(h)) < 0.5, "sunucu yetişince fark söner");
        for (int i = 0; i < 600; i++) p.Apply(0, 1, 2, false, 1 / 60.0);
        Assert.True(p.Offset <= p.MaxOffset);
    }
}

public class CourseTests
{
    static CourseData Course()
    {
        string t; return ((RoomState)ProtocolParser.Parse("{\"type\":\"room\",\"courseData\":{\"marks\":[{\"x\":0,\"y\":-200,\"side\":1},{\"x\":50,\"y\":-50,\"side\":-1}],\"route\":[0,1],\"start\":{\"pin\":[-30,0],\"committee\":[30,0]},\"finish\":{\"a\":[-20,30],\"b\":[20,30]}}}", out t)).Course;
    }

    [Fact]
    public void NextTargetFollowsRaceProgress()
    {
        var c = Course();
        var b = new BoatState { X = 0, Y = 50 };
        var t = CourseLogic.Next(c, b);
        Assert.Equal(TargetKind.StartLine, t.Kind); Assert.Equal(50, t.Distance, 6); Assert.Equal(0, t.Bearing, 6);
        b.Flags = BoatState.Started; t = CourseLogic.Next(c, b);
        Assert.Equal(TargetKind.Mark, t.Kind); Assert.Equal(0, t.MarkIndex); Assert.Contains("iskelede", t.Label);
        b.Leg = 1; t = CourseLogic.Next(c, b); Assert.Contains("sancakta", t.Label);
        b.Leg = 2; t = CourseLogic.Next(c, b); Assert.Equal(TargetKind.Finish, t.Kind);
    }

    [Fact]
    public void LaylinesOnlyOnUpwindLeg()
    {
        var c = Course();
        var b = new BoatState { Flags = BoatState.Started, Leg = 0 };
        var l = CourseLogic.Laylines(c, b, 0);      // rüzgâr kuzeyden, ilk ayak kuzeye: orsa
        Assert.Equal(2, l.Count);
        Assert.True(l[0][3] > l[0][1], "layline şamandıradan rüzgâraltına (güneye) uzanır");
        Assert.Empty(CourseLogic.Laylines(c, b, 180));  // rüzgâr güneyden: pupa ayağı
    }

    [Fact]
    public void EventTextsForMyBoat()
    {
        var c = Course();
        EventText.Tone tone; double sec;
        var e = new GameEvent { Type = "wrongSide", Boat = 4, Mark = 1 };
        Assert.Contains("sancakta", EventText.For(e, 4, c, i => "X", out tone, out sec));
        Assert.Equal(EventText.Tone.Bad, tone);
        Assert.Null(EventText.For(e, 5, c, i => "X", out tone, out sec));   // başkasının olayı
        var inc = new GameEvent { Type = "incident", Boat = 2, Other = 5, Rule = "10" };
        Assert.Contains("Deniz", EventText.For(inc, 5, c, i => "Deniz", out tone, out sec));
        string type; var evs = (System.Collections.Generic.List<GameEvent>)ProtocolParser.Parse("{\"type\":\"ev\",\"list\":[[\"rulesMode\",null,{\"mode\":\"off\"}]]}", out type);
        Assert.Contains("kapattı", EventText.For(evs[0], 5, c, i => "X", out tone, out sec));
    }
}
