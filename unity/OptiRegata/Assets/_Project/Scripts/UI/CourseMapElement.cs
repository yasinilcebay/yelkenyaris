// Üstten parkur haritası (lobide önizleme, yarışta mini harita): kıyı, start/bitiş, şamandıralar, tekneler.
using System.Collections.Generic;
using OptiRegata.Core;
using UnityEngine;
using UnityEngine.UIElements;

namespace OptiRegata
{
    public sealed class CourseMapElement : VisualElement
    {
        public CourseData Course;
        public VenueData Venue;
        public int NextMark = -1;
        public readonly List<(Vector2 pos, Color color, bool me)> Boats = new List<(Vector2, Color, bool)>();
        public float Pad = 40;

        static readonly Color Land = new Color(0.84f, 0.80f, 0.64f), Water = new Color(0.07f, 0.35f, 0.5f, 0.85f),
            Line = new Color(1, 1, 1, 0.85f), Mark = new Color(1f, 0.42f, 0.1f), Next = new Color(1f, 0.82f, 0.25f), Finish = new Color(0.56f, 0.72f, 1f);

        public CourseMapElement()
        {
            AddToClassList("map");
            generateVisualContent += Draw;
        }

        // Parkur sınırları (sim metre)
        void Bounds(out float x0, out float y0, out float x1, out float y1)
        {
            float a0 = float.MaxValue, b0 = float.MaxValue, a1 = float.MinValue, b1 = float.MinValue;
            void Add(double x, double y) { a0 = Mathf.Min(a0, (float)x); b0 = Mathf.Min(b0, (float)y); a1 = Mathf.Max(a1, (float)x); b1 = Mathf.Max(b1, (float)y); }
            foreach (var m in Course.Marks) Add(m.X, m.Y);
            Add(Course.Pin[0], Course.Pin[1]); Add(Course.Committee[0], Course.Committee[1]);
            Add(Course.FinishA[0], Course.FinishA[1]); Add(Course.FinishB[0], Course.FinishB[1]);
            x0 = a0 - Pad; y0 = b0 - Pad; x1 = a1 + Pad; y1 = b1 + Pad;
        }

        void Draw(MeshGenerationContext mgc)
        {
            var r = contentRect;
            if (Course == null || r.width < 10 || r.height < 10) return;
            float x0, y0, x1, y1; Bounds(out x0, out y0, out x1, out y1);
            float k = Mathf.Min(r.width / (x1 - x0), r.height / (y1 - y0));
            float ox = r.width / 2 - (x0 + x1) / 2 * k, oy = r.height / 2 - (y0 + y1) / 2 * k;
            Vector2 M(double x, double y) { return new Vector2(ox + (float)x * k, oy + (float)y * k); }
            var p = mgc.painter2D;

            p.fillColor = Water; Rect(p, new Vector2(0, 0), new Vector2(r.width, r.height));
            if (Venue != null)
            {
                p.fillColor = Land;
                foreach (var poly in Venue.Land)
                {
                    p.BeginPath();
                    for (int i = 0; i < poly.Count; i++) { var v = M(poly[i][0], poly[i][1]); if (i == 0) p.MoveTo(v); else p.LineTo(v); }
                    p.ClosePath(); p.Fill();
                }
            }
            p.lineWidth = 2; p.strokeColor = Line;
            p.BeginPath(); p.MoveTo(M(Course.Pin[0], Course.Pin[1])); p.LineTo(M(Course.Committee[0], Course.Committee[1])); p.Stroke();
            p.strokeColor = Finish;
            p.BeginPath(); p.MoveTo(M(Course.FinishA[0], Course.FinishA[1])); p.LineTo(M(Course.FinishB[0], Course.FinishB[1])); p.Stroke();
            // rota çizgisi (soluk)
            p.strokeColor = new Color(1, 1, 1, 0.3f); p.lineWidth = 1;
            p.BeginPath(); CourseLogic.Mid(Course.Pin, Course.Committee, out var sx, out var sy); p.MoveTo(M(sx, sy));
            foreach (var mi in Course.Route) if (mi < Course.Marks.Count) p.LineTo(M(Course.Marks[mi].X, Course.Marks[mi].Y));
            CourseLogic.Mid(Course.FinishA, Course.FinishB, out var fx, out var fy); p.LineTo(M(fx, fy)); p.Stroke();
            for (int i = 0; i < Course.Marks.Count; i++)
            {
                p.fillColor = i == NextMark ? Next : Mark;
                Circle(p, M(Course.Marks[i].X, Course.Marks[i].Y), i == NextMark ? 5 : 4);
            }
            foreach (var b in Boats)
            {
                var v = new Vector2(Mathf.Clamp(ox + b.pos.x * k, 4, r.width - 4), Mathf.Clamp(oy + b.pos.y * k, 4, r.height - 4));
                p.fillColor = b.me ? Next : b.color;
                Circle(p, v, b.me ? 4.5f : 3f);
                if (b.me) { p.strokeColor = new Color(0.05f, 0.17f, 0.24f); p.lineWidth = 1.5f; CircleStroke(p, v, 4.5f); }
            }
        }

        static void Rect(Painter2D p, Vector2 a, Vector2 b)
        {
            p.BeginPath(); p.MoveTo(a); p.LineTo(new Vector2(b.x, a.y)); p.LineTo(b); p.LineTo(new Vector2(a.x, b.y)); p.ClosePath(); p.Fill();
        }
        static void CirclePath(Painter2D p, Vector2 c, float r)
        {
            p.BeginPath();
            for (int i = 0; i <= 16; i++) { float a = i / 16f * Mathf.PI * 2; var v = c + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r; if (i == 0) p.MoveTo(v); else p.LineTo(v); }
            p.ClosePath();
        }
        public static void Circle(Painter2D p, Vector2 c, float r) { CirclePath(p, c, r); p.Fill(); }
        public static void CircleStroke(Painter2D p, Vector2 c, float r) { CirclePath(p, c, r); p.Stroke(); }
    }
}
