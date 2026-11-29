// Rüzgâr göstergesi: pusula üzerinde rüzgâr yönü, ölü bölge, tekne pruvası ve son 30 sn'nin salınım grafiği.
using System.Collections.Generic;
using OptiRegata.Core;
using UnityEngine;
using UnityEngine.UIElements;

namespace OptiRegata
{
    public sealed class WindGauge : VisualElement
    {
        public double WindDir, BoatHdg, Twa, WaveFrom, WaveH;
        readonly Queue<(float t, float dir)> history = new Queue<(float, float)>();
        float lastSample = -1;

        public WindGauge() { AddToClassList("gauge"); generateVisualContent += Draw; }

        public void Sample(float now)
        {
            if (now - lastSample < 0.5f) return;
            lastSample = now;
            history.Enqueue((now, (float)WindDir));
            while (history.Count > 0 && now - history.Peek().t > 30) history.Dequeue();
            MarkDirtyRepaint();
        }

        void Draw(MeshGenerationContext mgc)
        {
            var r = contentRect; if (r.width < 20) return;
            var p = mgc.painter2D;
            float R = Mathf.Min(r.width, r.height * 0.72f) / 2 - 4;
            var c = new Vector2(r.width / 2, R + 4);
            Vector2 Dir(double deg, float len) { float a = (float)(deg * Geo.D2R); return c + new Vector2(Mathf.Sin(a), -Mathf.Cos(a)) * len; }

            p.fillColor = new Color(0.03f, 0.14f, 0.2f, 0.8f); CourseMapElement.Circle(p, c, R + 3);
            // ölü bölge (±45°)
            bool noGo = System.Math.Abs(Twa) < 42;
            p.fillColor = new Color(0.85f, 0.2f, 0.18f, noGo ? 0.8f : 0.4f);
            p.BeginPath(); p.MoveTo(c);
            for (int i = 0; i <= 12; i++) p.LineTo(Dir(WindDir - 45 + i * 7.5, R));
            p.ClosePath(); p.Fill();
            // dalga yönü
            if (WaveH >= 0.05)
            {
                p.strokeColor = new Color(0.56f, 0.83f, 1f); p.lineWidth = 3;
                p.BeginPath(); p.MoveTo(Dir(WaveFrom, R)); p.LineTo(Dir(WaveFrom, R * 0.72f)); p.Stroke();
            }
            // rüzgâr oku (dıştan merkeze)
            p.strokeColor = Color.white; p.lineWidth = 3;
            p.BeginPath(); p.MoveTo(Dir(WindDir, R + 2)); p.LineTo(Dir(WindDir, R * 0.35f)); p.Stroke();
            // pruva
            p.strokeColor = new Color(1f, 0.82f, 0.25f); p.lineWidth = 4;
            p.BeginPath(); p.MoveTo(c); p.LineTo(Dir(BoatHdg, R - 6)); p.Stroke();

            // salınım grafiği: son 30 sn, orta çizgi = ortalama yön
            if (history.Count < 2) return;
            float gy = c.y + R + 12, gh = r.height - gy - 2, gw = r.width - 8;
            if (gh < 10) return;
            double mean = 0; foreach (var h in history) mean += Geo.Norm180(h.dir - WindDir); mean /= history.Count;
            p.fillColor = new Color(0.03f, 0.14f, 0.2f, 0.6f);
            p.BeginPath(); p.MoveTo(new Vector2(4, gy)); p.LineTo(new Vector2(4 + gw, gy)); p.LineTo(new Vector2(4 + gw, gy + gh)); p.LineTo(new Vector2(4, gy + gh)); p.ClosePath(); p.Fill();
            p.strokeColor = new Color(1, 1, 1, 0.25f); p.lineWidth = 1;
            p.BeginPath(); p.MoveTo(new Vector2(4, gy + gh / 2)); p.LineTo(new Vector2(4 + gw, gy + gh / 2)); p.Stroke();
            p.strokeColor = Color.white; p.lineWidth = 2;
            float tNow = lastSample; bool first = true;
            p.BeginPath();
            foreach (var h in history)
            {
                float x = 4 + gw * (1 - (tNow - h.t) / 30f);
                float d = (float)Geo.Clamp(Geo.Norm180(h.dir - WindDir) - mean, -20, 20);   // sağa dönüş yukarı
                var v = new Vector2(x, gy + gh / 2 - d / 20f * gh / 2);
                if (first) { p.MoveTo(v); first = false; } else p.LineTo(v);
            }
            p.Stroke();
        }
    }
}
