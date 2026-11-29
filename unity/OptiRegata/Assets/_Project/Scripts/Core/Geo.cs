// Ortak hesaplar: açılar, koordinat dönüşümü, yön adları, süre biçimi.
// Bu klasör (Core) UnityEngine kullanmaz; .NET ile ayrıca test edilir (unity/CoreTests).
using System;

namespace OptiRegata.Core
{
    public static class Geo
    {
        public const double D2R = Math.PI / 180.0;
        public const double Knot = 0.514444;   // 1 knot = 0,514444 m/sn
        public const double Hull = 2.31;       // Optimist boyu (m)

        public static double Norm180(double a) { a = ((a + 180) % 360 + 360) % 360; return a - 180; }
        public static double Norm360(double a) { return ((a % 360) + 360) % 360; }
        public static double LerpAngle(double a, double b, double t) { return Norm360(a + Norm180(b - a) * t); }
        public static double Clamp(double v, double lo, double hi) { return v < lo ? lo : v > hi ? hi : v; }

        // Sunucu (sim) koordinatı → Unity: x doğu aynı kalır, sim'de y güneye artar, Unity'de Z kuzeye.
        public static void ToUnity(double x, double y, out float ux, out float uz) { ux = (float)x; uz = (float)(-y); }
        public static void FromUnity(float ux, float uz, out double x, out double y) { x = ux; y = -uz; }

        // Yön vektörü (sim): bvec(b) = (sin b, -cos b)
        public static void Bvec(double b, out double x, out double y) { x = Math.Sin(b * D2R); y = -Math.Cos(b * D2R); }
        // Yön vektörü Unity düzleminde (X, Z)
        public static void BvecUnity(double b, out double x, out double z) { x = Math.Sin(b * D2R); z = Math.Cos(b * D2R); }
        public static double Bearing(double dx, double dy) { return Norm360(Math.Atan2(dx, -dy) / D2R); }

        static readonly string[] WindNames = { "Yıldız", "Poyraz", "Gündoğusu", "Keşişleme", "Kıble", "Lodos", "Günbatısı", "Karayel" };
        static readonly string[] CompassNames = { "K", "KD", "D", "GD", "G", "GB", "B", "KB" };
        public static string WindName(double d) { return WindNames[(int)Math.Round(Norm360(d) / 45) % 8]; }
        public static string Compass(double d) { return CompassNames[(int)Math.Round(Norm360(d) / 45) % 8]; }

        public static string FormatTime(double t)
        {
            if (t < 0 || double.IsNaN(t) || double.IsInfinity(t)) t = 0;
            int m = (int)Math.Floor(t / 60), s = (int)Math.Floor(t % 60);
            return m + ":" + s.ToString("00");
        }
        public static string SideWord(int side) { return side == -1 ? "sancakta" : "iskelede"; }

        // Rüzgâr açısına göre seyir adı (2D oyundaki ile aynı eşikler)
        public static string PointOfSail(double twa)
        {
            double a = Math.Abs(twa);
            if (a < 42) return "Ölü bölge";
            if (a < 62) return "Orsa";
            if (a < 110) return "Apaz";
            if (a < 152) return "Geniş apaz";
            return "Pupa";
        }
    }
}
