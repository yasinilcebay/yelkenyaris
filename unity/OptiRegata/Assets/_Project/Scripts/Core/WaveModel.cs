// Gerstner dalgaları: 4 bileşen. Ana bileşen sunucudan gelen dalga yüksekliği ve yönünden,
// diğerleri ondan türetilir. Water.shader AYNI formülü kullanır (bileşenler shader'a dizi olarak verilir).
// Koordinatlar Unity düzleminde: X doğu, Z kuzey, Y yukarı. Zaman: oyun zamanı (sn).
using System;

namespace OptiRegata.Core
{
    public struct WaveComponent
    {
        public double DirX, DirZ;   // ilerleme yönü (birim vektör)
        public double Amp;          // genlik (m) = yükseklik / 2
        public double K;            // dalga sayısı 2π/λ
        public double Omega;        // açısal frekans
        public double Q;            // dikleşme (Gerstner steepness), 0..1/(K·Amp·N)
        public double Phase;        // başlangıç fazı
    }

    public sealed class WaveModel
    {
        public const int Count = 4;
        public const double G = 9.81;
        public readonly WaveComponent[] C = new WaveComponent[Count];
        public double Height, From;   // ana dalga yüksekliği (m) ve geldiği yön (°)

        // Sunucudaki waves.js ile aynı periyot: T = 1.6 + 2.2·H
        public static double Period(double h) { return 1.6 + 2.2 * h; }
        public static double Wavelength(double h) { double t = Period(h); return G * t * t / (2 * Math.PI); }

        public WaveModel() { Set(0, 0); }

        public void Set(double height, double from)
        {
            Height = Math.Max(0, height); From = from;
            double L0 = Wavelength(Height);
            // λ oranı, genlik oranı, yön sapması (°), faz
            double[,] spec = { { 1.0, 1.0, 0, 0.0 }, { 0.61, 0.45, 22, 1.7 }, { 0.37, 0.28, -31, 4.1 }, { 0.23, 0.16, 47, 2.6 } };
            for (int i = 0; i < Count; i++)
            {
                double lambda = L0 * spec[i, 0], amp = Height * 0.5 * spec[i, 1];
                double travel = From + 180 + spec[i, 2], dx, dz;
                Geo.BvecUnity(travel, out dx, out dz);
                double k = 2 * Math.PI / lambda;
                C[i] = new WaveComponent
                {
                    DirX = dx, DirZ = dz, Amp = amp, K = k, Omega = Math.Sqrt(G * k), Phase = spec[i, 3],
                    Q = amp > 1e-6 ? Math.Min(0.65, 0.55 / (k * amp * Count)) : 0
                };
            }
        }

        // Izgara noktası (x0, z0) için Gerstner yer değiştirmesi (dx, dy, dz).
        public void Displace(double x0, double z0, double t, out double dx, out double dy, out double dz)
        {
            dx = dy = dz = 0;
            for (int i = 0; i < Count; i++)
            {
                var w = C[i]; if (w.Amp <= 1e-6) continue;
                double th = w.K * (w.DirX * x0 + w.DirZ * z0) - w.Omega * t + w.Phase;
                double c = Math.Cos(th), s = Math.Sin(th);
                dx += w.Q * w.Amp * w.DirX * c;
                dz += w.Q * w.Amp * w.DirZ * c;
                dy += w.Amp * s;
            }
        }

        // Dünya noktası (x, z) üzerindeki su yüksekliği ve normali. Gerstner yatay kaydırdığı için
        // ızgara noktası birkaç adımda geriye doğru bulunur.
        public double HeightAndNormal(double x, double z, double t, out double nx, out double ny, out double nz)
        {
            double x0 = x, z0 = z, dx, dy, dz;
            for (int it = 0; it < 3; it++) { Displace(x0, z0, t, out dx, out dy, out dz); x0 = x - dx; z0 = z - dz; }
            Displace(x0, z0, t, out dx, out dy, out dz);
            // Analitik normal (GPU Gems 1, böl. 1)
            double sx = 0, sy = 0, sz = 0;
            for (int i = 0; i < Count; i++)
            {
                var w = C[i]; if (w.Amp <= 1e-6) continue;
                double wa = w.K * w.Amp;
                double th = w.K * (w.DirX * x0 + w.DirZ * z0) - w.Omega * t + w.Phase;
                double c = Math.Cos(th), s = Math.Sin(th);
                sx += w.DirX * wa * c; sz += w.DirZ * wa * c; sy += w.Q * wa * s;
            }
            nx = -sx; ny = 1 - sy; nz = -sz;
            double l = Math.Sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-9) l = 1;
            nx /= l; ny /= l; nz /= l;
            return dy;
        }

        public double Height01(double x, double z, double t) { double a, b, c; return HeightAndNormal(x, z, t, out a, out b, out c); }
    }
}
