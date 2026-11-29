// Son snapshot'ları sunucu zamanıyla saklar; tekneleri 100 ms geriden ara değerle çizmek için örnekler.
// İstemci saati sunucu saatine, snapshot'ların geliş anlarından hizalanır (en hızlı gelen paketi esas alır).
using System.Collections.Generic;

namespace OptiRegata.Core
{
    public sealed class SnapshotBuffer
    {
        public int Capacity = 20;
        public double InterpDelay = 0.1;        // gerçek saniye
        public double MaxExtrapolate = 0.25;    // gerçek saniye
        public double Speed = 1;                // oyun hızı çarpanı (sunucu zamanı / gerçek zaman)

        readonly List<Snapshot> snaps = new List<Snapshot>();
        double? offset;

        public int Count { get { return snaps.Count; } }
        public Snapshot Latest { get { return snaps.Count > 0 ? snaps[snaps.Count - 1] : null; } }
        public void Clear() { snaps.Clear(); offset = null; }

        public void Add(Snapshot s, double nowSec)
        {
            s.RecvTime = nowSec;
            double o = s.T - nowSec * Speed;
            if (offset == null || o > offset.Value) offset = o;
            else offset = offset.Value + (o - offset.Value) * 0.02;   // ağ gecikmesi artarsa yavaşça uyum
            int i = snaps.Count;
            while (i > 0 && snaps[i - 1].T > s.T) i--;
            if (i > 0 && snaps[i - 1].T == s.T) { snaps[i - 1] = s; return; }
            snaps.Insert(i, s);
            while (snaps.Count > Capacity) snaps.RemoveAt(0);
        }

        // Sunucunun şu anki oyun zamanı tahmini.
        public double ServerNow(double nowSec) { return nowSec * Speed + (offset ?? 0); }
        public double RenderTime(double nowSec) { return ServerNow(nowSec) - InterpDelay * Speed; }

        // Bir teknenin renderTime anındaki durumu (konum ve yön ara değerli; bayraklar yeni snapshot'tan).
        public bool TrySample(int id, double nowSec, out BoatState result)
        {
            result = default(BoatState);
            if (snaps.Count == 0) return false;
            double rt = RenderTime(nowSec);
            Snapshot a = null, b = null;
            for (int i = snaps.Count - 1; i >= 0; i--)
            {
                if (snaps[i].T <= rt) { a = snaps[i]; b = i + 1 < snaps.Count ? snaps[i + 1] : null; break; }
            }
            if (a == null) { a = snaps[0]; b = null; rt = a.T; }
            BoatState A, B;
            if (!a.TryGet(id, out A)) return Latest.TryGet(id, out result);
            if (b == null || !b.TryGet(id, out B))
            {
                // Uzatma (extrapolation): son bilinen hız ve yönle kısa süre ilerlet.
                double dt = Geo.Clamp(rt - a.T, 0, MaxExtrapolate * Speed);
                result = A;
                double vx, vy; Geo.Bvec(A.Hdg, out vx, out vy);
                result.X += vx * A.Spd * dt; result.Y += vy * A.Spd * dt;
                return true;
            }
            double t = (rt - a.T) / System.Math.Max(1e-6, b.T - a.T);
            if (t < 0) t = 0; if (t > 1) t = 1;
            result = B;
            result.X = A.X + (B.X - A.X) * t; result.Y = A.Y + (B.Y - A.Y) * t;
            result.Hdg = Geo.LerpAngle(A.Hdg, B.Hdg, t);
            result.Twa = A.Twa + Geo.Norm180(B.Twa - A.Twa) * t;
            result.Spd = A.Spd + (B.Spd - A.Spd) * t;
            result.Heel = A.Heel + (B.Heel - A.Heel) * t;
            result.Wd = Geo.LerpAngle(A.Wd, B.Wd, t);
            result.Ws = A.Ws + (B.Ws - A.Ws) * t;
            return true;
        }
    }
}
