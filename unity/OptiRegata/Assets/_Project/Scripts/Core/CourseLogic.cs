// Parkur hesapları (sim koordinatlarında): sıradaki hedef, mesafe, layline uçları.
using System;
using System.Collections.Generic;

namespace OptiRegata.Core
{
    public enum TargetKind { StartLine, Mark, Finish }

    public struct NavTarget
    {
        public TargetKind Kind;
        public int MarkIndex;     // Kind == Mark ise marks dizisindeki sıra
        public double X, Y, Distance, Bearing;
        public string Label;      // HUD için Türkçe
        public string Sub;
    }

    public static class CourseLogic
    {
        public static void Mid(double[] a, double[] b, out double x, out double y) { x = (a[0] + b[0]) / 2; y = (a[1] + b[1]) / 2; }

        public static NavTarget Next(CourseData c, BoatState b)
        {
            var t = new NavTarget();
            if (!b.IsStarted)
            {
                Mid(c.Pin, c.Committee, out t.X, out t.Y); t.Kind = TargetKind.StartLine; t.MarkIndex = -1;
                t.Label = b.IsOcs ? "Hattın altına dön" : "Start hattını geç"; t.Sub = b.IsOcs ? "Önce" : "Hedef";
            }
            else if (b.Leg < c.Route.Count && c.Route[b.Leg] < c.Marks.Count)
            {
                int mi = c.Route[b.Leg]; var m = c.Marks[mi];
                t.X = m.X; t.Y = m.Y; t.Kind = TargetKind.Mark; t.MarkIndex = mi;
                t.Label = (mi + 1) + " numara, " + Geo.SideWord(m.Side) + " bırak"; t.Sub = "Sonraki şamandıra";
            }
            else
            {
                Mid(c.FinishA, c.FinishB, out t.X, out t.Y); t.Kind = TargetKind.Finish; t.MarkIndex = -1;
                t.Label = "Bitiş çizgisi"; t.Sub = "Son ayak";
            }
            double dx = t.X - b.X, dy = t.Y - b.Y;
            t.Distance = Math.Sqrt(dx * dx + dy * dy);
            t.Bearing = Geo.Bearing(dx, dy);
            if (b.IsFinished) { t.Label = "Bitirdin"; t.Sub = "Yarış"; }
            return t;
        }

        // Orsa ayağındaysa şamandıradan rüzgâraltına uzanan iki layline: (x1,y1)-(x2,y2) çiftleri.
        public static List<double[]> Laylines(CourseData c, BoatState b, double windDir, double length = 400)
        {
            var list = new List<double[]>();
            if (!b.IsStarted || b.Leg >= c.Route.Count) return list;
            int mi = c.Route[b.Leg]; if (mi >= c.Marks.Count) return list;
            var m = c.Marks[mi];
            double px, py;
            if (b.Leg == 0) Mid(c.Pin, c.Committee, out px, out py);
            else { var pm = c.Marks[c.Route[b.Leg - 1]]; px = pm.X; py = pm.Y; }
            double legBearing = Geo.Bearing(m.X - px, m.Y - py);
            if (Math.Abs(Geo.Norm180(legBearing - windDir)) >= 65) return list;   // orsa ayağı değil
            foreach (var s in new[] { 1, -1 })
            {
                double vx, vy; Geo.Bvec(windDir + 180 + s * 45, out vx, out vy);
                list.Add(new[] { m.X, m.Y, m.X + vx * length, m.Y + vy * length });
            }
            return list;
        }

        // Basit nokta-poligon testi (kara kontrolü, mini harita için).
        public static bool PointInPoly(double x, double y, List<double[]> poly)
        {
            bool inside = false;
            for (int i = 0, j = poly.Count - 1; i < poly.Count; j = i++)
            {
                double[] a = poly[i], b = poly[j];
                if ((a[1] > y) != (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
            }
            return inside;
        }
    }

    // Sunucu olaylarının oyuncuya gösterilecek Türkçe metinleri (2D istemcidekiyle aynı).
    public static class EventText
    {
        public enum Tone { Info, Good, Bad }

        // myBoat: kendi tekne id'si. Göstermeye değmeyen olayda null döner.
        public static string For(GameEvent e, int myBoat, CourseData c, Func<int, string> nameOf, out Tone tone, out double seconds)
        {
            tone = Tone.Info; seconds = 2.5;
            switch (e.Type)
            {
                case "gun": tone = Tone.Good; seconds = 1.6; return "Start!";
                case "postpone": seconds = 3.5; return "Start ertelendi (AP flaması). Hattın altında bekle.";
                case "sequence": tone = Tone.Good; return "Yeni start sayımı başladı!";
                case "recall": tone = Tone.Bad; seconds = 4; return "Genel geri çağırma! Hattın altına dön, yeni sayım başladı.";
                case "rulesMode": seconds = 3; return e.Mode == "off" ? "Hakem yol hakkı ve protestoyu kapattı." : e.Mode == "auto" ? "Protestolara artık sistem karar veriyor." : "Protestolara artık hakem karar veriyor.";
            }
            if (e.Type == "incident" && e.Other == myBoat) { seconds = 3.5; return (e.Boat.HasValue ? nameOf(e.Boat.Value) : "Bir tekne") + " sana yol vermedi. Protesto edebilirsin."; }
            if (e.Type == "protest" && e.From == myBoat) { tone = Tone.Good; seconds = 2; return "Protestonu bildirdin."; }
            if (!e.Boat.HasValue || e.Boat.Value != myBoat) return null;
            switch (e.Type)
            {
                case "ocs": tone = Tone.Bad; seconds = 3; return "Erken çıkış! Start hattının altına dön.";
                case "ocsClear": seconds = 2.2; return "Tamam. Şimdi start hattını geç.";
                case "start": tone = Tone.Good; seconds = 2; return "Start aldın, iyi yarışlar!";
                case "rounded": tone = Tone.Good; seconds = 1.6; return (e.Mark + 1) + " numara tamam";
                case "wrongSide":
                    {
                        tone = Tone.Bad; seconds = 3.2;
                        int side = e.Mark >= 0 && e.Mark < c.Marks.Count ? c.Marks[e.Mark].Side : 1;
                        return "Yanlış taraf! " + (e.Mark + 1) + " numarayı " + Geo.SideWord(side) + " bırakmalısın.";
                    }
                case "finish": tone = Tone.Good; seconds = 2.5; return "Bitiş! " + e.Place + ". oldun";
                case "incident": tone = Tone.Bad; seconds = 4.5; return (e.Text ?? "Kural ihlali.") + " Ceza dönüşü at (" + (e.Rule == "31" ? "360°" : "720°") + ").";
                case "protest": tone = Tone.Bad; seconds = 3.5; return (e.From >= 0 ? nameOf(e.From) : "Bir tekne") + " seni protesto etti! Ceza dönüşü atmazsan hakeme gider.";
                case "penaltyDone": tone = Tone.Good; seconds = 2; return "Ceza dönüşü tamam.";
                case "hearing": return "Olay hakeme gitti.";
                case "decision": tone = e.Verdict == "dsq" ? Tone.Bad : Tone.Good; seconds = 3.5; return e.Verdict == "dsq" ? "Hakem kararı: diskalifiye (DSQ)." : "Hakem protestoyu reddetti.";
            }
            return null;
        }
    }
}
