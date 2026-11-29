// Parkurun 3D hâli: start hattı (komite teknesi ve pin şamandırası), dalgada sallanan turuncu silindir şamandıralar,
// dönüş yönü okları, bitiş hattı, layline'lar ve sıradaki şamandıraya kılavuz çizgi.
using System.Collections.Generic;
using OptiRegata.Core;
using UnityEngine;

namespace OptiRegata
{
    public sealed class CourseView : MonoBehaviour
    {
        CourseData course;
        readonly List<Transform> floats = new List<Transform>();   // dalgada sallananlar
        readonly List<Transform> marks = new List<Transform>();
        LineRenderer startLine, finishLine, guide, layA, layB;
        Transform highlight;
        Material unlit;

        public static CourseView Create(CourseData c)
        {
            var v = new GameObject("Course").AddComponent<CourseView>();
            v.Build(c);
            return v;
        }

        static Vector3 U(double x, double y) { float ux, uz; Geo.ToUnity(x, y, out ux, out uz); return new Vector3(ux, 0, uz); }

        Material Mat(Color c) { return new Material(Resources.Load<Material>("Materials/Hull")) { color = c }; }

        void Build(CourseData c)
        {
            course = c;
            unlit = Resources.Load<Material>("Materials/Unlit");
            var orange = Mat(new Color(1f, 0.42f, 0.1f));
            for (int i = 0; i < c.Marks.Count; i++)
            {
                var m = new GameObject("Mark " + (i + 1)).transform; m.SetParent(transform, false);
                m.position = U(c.Marks[i].X, c.Marks[i].Y);
                Prim(PrimitiveType.Cylinder, m, new Vector3(0, 0.6f, 0), new Vector3(1.1f, 0.75f, 1.1f), orange);
                Prim(PrimitiveType.Sphere, m, new Vector3(0, 1.35f, 0), new Vector3(0.7f, 0.35f, 0.7f), orange);
                Label(m, (i + 1).ToString(), new Vector3(0, 2.4f, 0), 0.12f, Color.white);
                Arrow(m, c.Marks[i].Side);
                floats.Add(m); marks.Add(m);
            }
            // pin şamandırası (turuncu küçük) ve komite teknesi
            var pin = new GameObject("Pin").transform; pin.SetParent(transform, false); pin.position = U(c.Pin[0], c.Pin[1]);
            Prim(PrimitiveType.Cylinder, pin, new Vector3(0, 0.4f, 0), new Vector3(0.7f, 0.5f, 0.7f), orange); floats.Add(pin);
            var com = new GameObject("Committee").transform; com.SetParent(transform, false); com.position = U(c.Committee[0], c.Committee[1]);
            var lineDir = U(c.Committee[0], c.Committee[1]) - U(c.Pin[0], c.Pin[1]);
            com.rotation = Quaternion.LookRotation(Vector3.Cross(Vector3.up, lineDir.normalized));
            var white = Mat(new Color(0.95f, 0.96f, 0.97f));
            Prim(PrimitiveType.Cube, com, new Vector3(0, 0.5f, 0), new Vector3(2.6f, 1.0f, 7f), white);
            Prim(PrimitiveType.Cube, com, new Vector3(0, 1.5f, -0.5f), new Vector3(2f, 1.2f, 2.6f), Mat(new Color(0.05f, 0.17f, 0.24f)));
            Prim(PrimitiveType.Cylinder, com, new Vector3(0, 3.6f, 1.6f), new Vector3(0.08f, 2.2f, 0.08f), Mat(new Color(0.3f, 0.3f, 0.3f)));
            Prim(PrimitiveType.Cube, com, new Vector3(0.5f, 5.3f, 1.6f), new Vector3(0.9f, 0.6f, 0.03f), orange);
            Label(com, "Start", new Vector3(0, 7f, 0), 0.12f, Color.white);
            floats.Add(com);
            // bitiş: iki mavi şamandıra
            var blue = Mat(new Color(0.18f, 0.44f, 0.85f));
            foreach (var p in new[] { c.FinishA, c.FinishB })
            {
                var f = new GameObject("Finish").transform; f.SetParent(transform, false); f.position = U(p[0], p[1]);
                Prim(PrimitiveType.Cylinder, f, new Vector3(0, 0.4f, 0), new Vector3(0.7f, 0.5f, 0.7f), blue); floats.Add(f);
            }
            startLine = Line("StartLine", new Color(1, 1, 1, 0.9f), 0.25f, U(c.Pin[0], c.Pin[1]), U(c.Committee[0], c.Committee[1]));
            finishLine = Line("FinishLine", new Color(0.56f, 0.72f, 1f, 0.9f), 0.25f, U(c.FinishA[0], c.FinishA[1]), U(c.FinishB[0], c.FinishB[1]));
            guide = Line("Guide", new Color(1, 1, 1, 0.35f), 0.15f, Vector3.zero, Vector3.zero);
            layA = Line("LaylineA", new Color(1f, 0.82f, 0.25f, 0.75f), 0.2f, Vector3.zero, Vector3.zero);
            layB = Line("LaylineB", new Color(1f, 0.82f, 0.25f, 0.75f), 0.2f, Vector3.zero, Vector3.zero);
            highlight = new GameObject("Highlight").transform; highlight.SetParent(transform, false);
            var ring = highlight.gameObject.AddComponent<LineRenderer>();
            ring.useWorldSpace = false; ring.loop = true; ring.positionCount = 32; ring.widthMultiplier = 0.35f;
            ring.sharedMaterial = unlit; ring.startColor = ring.endColor = new Color(1f, 0.82f, 0.25f);
            for (int i = 0; i < 32; i++) { float a = i / 32f * Mathf.PI * 2; ring.SetPosition(i, new Vector3(Mathf.Cos(a) * 4, 0.3f, Mathf.Sin(a) * 4)); }
        }

        void Prim(PrimitiveType t, Transform parent, Vector3 pos, Vector3 scale, Material m)
        {
            var g = GameObject.CreatePrimitive(t); Destroy(g.GetComponent<Collider>());
            g.transform.SetParent(parent, false); g.transform.localPosition = pos; g.transform.localScale = scale;
            g.GetComponent<MeshRenderer>().sharedMaterial = m;
        }
        void Label(Transform parent, string text, Vector3 pos, float size, Color color)
        {
            var t = new GameObject("Label").AddComponent<TextMesh>();
            t.transform.SetParent(parent, false); t.transform.localPosition = pos;
            t.text = text; t.fontSize = 64; t.characterSize = size; t.anchor = TextAnchor.LowerCenter; t.color = color;
            t.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            t.GetComponent<MeshRenderer>().sharedMaterial = t.font.material;
            t.gameObject.AddComponent<Billboard>();
        }
        // Dönüş yönü: şamandıranın etrafında 3/4 yay ve ok başı. side 1 = iskelede bırak (saat yönünün tersi dönülür).
        void Arrow(Transform m, int side)
        {
            var lr = new GameObject("Arrow").AddComponent<LineRenderer>();
            lr.transform.SetParent(m, false); lr.useWorldSpace = false; lr.sharedMaterial = unlit;
            lr.widthMultiplier = 0.25f; lr.startColor = lr.endColor = new Color(1, 1, 1, 0.9f);
            const int n = 24; lr.positionCount = n + 3;
            float dir = side == -1 ? -1 : 1;   // iskele: saat yönünün tersi (yukarıdan bakınca)
            Vector3 P(float a) { return new Vector3(Mathf.Cos(a) * 3.2f, 0.25f, Mathf.Sin(a) * 3.2f); }
            float a0 = -0.6f, sweep = 1.5f * Mathf.PI * dir;
            for (int i = 0; i <= n; i++) lr.SetPosition(i, P(a0 + sweep * i / n));
            float aEnd = a0 + sweep; var end = P(aEnd);
            var tangent = new Vector3(-Mathf.Sin(aEnd), 0, Mathf.Cos(aEnd)) * dir;
            var normal = new Vector3(Mathf.Cos(aEnd), 0, Mathf.Sin(aEnd));
            lr.SetPosition(n + 1, end - tangent * 0.8f + normal * 0.6f);
            lr.SetPosition(n + 2, end);
        }
        LineRenderer Line(string name, Color c, float width, Vector3 a, Vector3 b)
        {
            var lr = new GameObject(name).AddComponent<LineRenderer>();
            lr.transform.SetParent(transform, false);
            lr.sharedMaterial = unlit; lr.widthMultiplier = width; lr.startColor = lr.endColor = c;
            lr.positionCount = 2; lr.SetPosition(0, a + Vector3.up * 0.3f); lr.SetPosition(1, b + Vector3.up * 0.3f);
            lr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return lr;
        }

        // RaceScene her karede çağırır.
        public void Tick(BoatState? me, double windDir, bool helpers)
        {
            var water = WaterSurface.Instance;
            if (water != null)
                foreach (var f in floats)
                {
                    Vector3 n; var p = f.position;
                    float h = water.HeightAt(p.x, p.z, out n);
                    f.position = new Vector3(p.x, h, p.z);
                    var yaw = Quaternion.Euler(0, f.eulerAngles.y, 0);
                    f.rotation = Quaternion.FromToRotation(Vector3.up, Vector3.Lerp(Vector3.up, n, 0.6f)) * yaw;
                }
            bool show = me.HasValue && !me.Value.IsFinished;
            var target = show ? CourseLogic.Next(course, me.Value) : default(NavTarget);
            highlight.gameObject.SetActive(show && target.Kind == TargetKind.Mark);
            if (show && target.Kind == TargetKind.Mark) highlight.position = marks[target.MarkIndex].position;
            guide.enabled = show && helpers;
            layA.enabled = layB.enabled = false;
            if (!show || !helpers) return;
            var b = me.Value;
            guide.SetPosition(0, U(b.X, b.Y) + Vector3.up * 0.3f); guide.SetPosition(1, U(target.X, target.Y) + Vector3.up * 0.3f);
            var lays = CourseLogic.Laylines(course, b, b.Wd);
            if (lays.Count == 2)
            {
                layA.enabled = layB.enabled = true;
                layA.SetPosition(0, U(lays[0][0], lays[0][1]) + Vector3.up * 0.3f); layA.SetPosition(1, U(lays[0][2], lays[0][3]) + Vector3.up * 0.3f);
                layB.SetPosition(0, U(lays[1][0], lays[1][1]) + Vector3.up * 0.3f); layB.SetPosition(1, U(lays[1][2], lays[1][3]) + Vector3.up * 0.3f);
            }
        }

        public Vector3 MarkPosition(int i) { return marks[i].position; }
    }
}
