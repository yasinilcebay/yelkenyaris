// Optimist teknesini kodla kurar (Blender modeli gerekmez): gerçek oranlarda düşük poligonlu gövde,
// direk, sprit, bum, orza, dümen, sprit yelken (deforme edilebilir ızgara) ve oturan çocuk denizci.
// Yerel eksenler: +Z pruva, +X sancak, +Y yukarı. Birim metre.
using System.Collections.Generic;
using UnityEngine;

namespace OptiRegata
{
    public sealed class BoatParts
    {
        public Transform Root, Heel, BoomPivot, Sailor, SailorTorso, Tiller;
        public Mesh SailMesh;
        public Vector3[] SailBase;          // yelken ızgarasının düz hâli
        public Vector2[] SailUV;            // (u: luff→leech, v: alt→üst)
        public TextMesh Label;
        public Transform SprayPoint, WakePoint;
        public Renderer HullRenderer;
    }

    public static class BoatBuilder
    {
        public const float Length = 2.31f, Beam = 1.13f, MastZ = 0.78f, BoomY = 0.48f;
        public const int SailU = 7, SailV = 7;

        // Gövde kesitleri: z, gunwale yarı genişliği, alt (rocker) yüksekliği, küpeşte yüksekliği
        static readonly float[,] Sections = {
            { -1.155f, 0.50f, 0.06f, 0.36f },
            { -0.70f, 0.555f, 0.01f, 0.35f },
            { -0.10f, 0.565f, 0.00f, 0.34f },
            { 0.50f, 0.535f, 0.03f, 0.35f },
            { 0.95f, 0.43f, 0.12f, 0.38f },
            { 1.155f, 0.34f, 0.22f, 0.40f }
        };

        public static BoatParts Build(string name, Color hullColor, string sailNo, bool me)
        {
            var p = new BoatParts();
            var hullMat = new Material(Resources.Load<Material>("Materials/Hull")) { color = hullColor };
            var darkMat = new Material(Resources.Load<Material>("Materials/Hull")) { color = new Color(0.22f, 0.27f, 0.31f) };
            var woodMat = new Material(Resources.Load<Material>("Materials/Hull")) { color = new Color(0.78f, 0.62f, 0.40f) };
            var sailMat = new Material(Resources.Load<Material>("Materials/Sail")) { color = me ? new Color(1f, 0.98f, 0.9f) : new Color(0.97f, 0.98f, 1f) };

            p.Root = new GameObject("Boat " + name).transform;
            p.Heel = new GameObject("Heel").transform; p.Heel.SetParent(p.Root, false);

            // gövde
            var hull = new GameObject("Hull"); hull.transform.SetParent(p.Heel, false);
            hull.AddComponent<MeshFilter>().sharedMesh = HullMesh();
            p.HullRenderer = hull.AddComponent<MeshRenderer>(); p.HullRenderer.sharedMaterial = hullMat;
            hull.transform.localPosition = new Vector3(0, -0.12f, 0);   // su hattı

            // direk, orza, dümen, yeke
            Part(PrimitiveType.Cylinder, "Mast", p.Heel, new Vector3(0, 1.15f, MastZ), new Vector3(0.05f, 1.15f, 0.05f), darkMat);
            Part(PrimitiveType.Cube, "Daggerboard", p.Heel, new Vector3(0, -0.35f, 0.25f), new Vector3(0.02f, 0.75f, 0.28f), woodMat);
            Part(PrimitiveType.Cube, "Rudder", p.Heel, new Vector3(0, -0.22f, -1.22f), new Vector3(0.02f, 0.55f, 0.22f), woodMat);
            p.Tiller = Part(PrimitiveType.Cube, "Tiller", p.Heel, new Vector3(0, 0.28f, -0.85f), new Vector3(0.03f, 0.03f, 0.75f), woodMat).transform;

            // bum + sprit + yelken: direk ekseninde döner
            p.BoomPivot = new GameObject("BoomPivot").transform; p.BoomPivot.SetParent(p.Heel, false);
            p.BoomPivot.localPosition = new Vector3(0, 0, MastZ);
            Part(PrimitiveType.Cylinder, "Boom", p.BoomPivot, new Vector3(0, BoomY, -0.98f), new Vector3(0.035f, 0.98f, 0.035f), darkMat).transform.localRotation = Quaternion.Euler(90, 0, 0);
            var spritA = new Vector3(0, 0.75f, 0); var spritB = new Vector3(0, 2.62f, -1.45f);
            var sprit = Part(PrimitiveType.Cylinder, "Sprit", p.BoomPivot, (spritA + spritB) / 2, new Vector3(0.025f, Vector3.Distance(spritA, spritB) / 2, 0.025f), darkMat).transform;
            sprit.localRotation = Quaternion.FromToRotation(Vector3.up, (spritB - spritA).normalized);

            var sail = new GameObject("Sail"); sail.transform.SetParent(p.BoomPivot, false);
            BuildSail(p);
            sail.AddComponent<MeshFilter>().sharedMesh = p.SailMesh;
            var sr = sail.AddComponent<MeshRenderer>(); sr.sharedMaterial = sailMat;
            sr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.TwoSided;

            // yelken numarası (iki yüzde)
            for (int s = -1; s <= 1; s += 2)
            {
                var t = new GameObject("SailNo").AddComponent<TextMesh>();
                t.transform.SetParent(p.BoomPivot, false);
                t.text = sailNo ?? ""; t.fontSize = 48; t.characterSize = 0.022f; t.anchor = TextAnchor.MiddleCenter;
                t.color = new Color(0.1f, 0.15f, 0.25f);
                t.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
                t.GetComponent<MeshRenderer>().sharedMaterial = t.font.material;
                t.transform.localPosition = new Vector3(0.012f * s, 1.55f, -0.9f);
                t.transform.localRotation = Quaternion.Euler(0, s > 0 ? -90 : 90, 0);
            }

            // denizci (basit figür): gövde, can yeleği, baş
            p.Sailor = new GameObject("Sailor").transform; p.Sailor.SetParent(p.Heel, false);
            p.Sailor.localPosition = new Vector3(-0.3f, 0.2f, -0.45f);
            p.SailorTorso = new GameObject("Torso").transform; p.SailorTorso.SetParent(p.Sailor, false);
            var skin = new Material(Resources.Load<Material>("Materials/Hull")) { color = new Color(0.93f, 0.76f, 0.62f) };
            var vest = new Material(Resources.Load<Material>("Materials/Hull")) { color = new Color(1f, 0.35f, 0.21f) };
            var pants = new Material(Resources.Load<Material>("Materials/Hull")) { color = new Color(0.07f, 0.23f, 0.32f) };
            Part(PrimitiveType.Capsule, "Legs", p.Sailor, new Vector3(0.12f, 0.02f, 0.22f), new Vector3(0.16f, 0.25f, 0.16f), pants).transform.localRotation = Quaternion.Euler(90, 0, 0);
            Part(PrimitiveType.Capsule, "Body", p.SailorTorso, new Vector3(0, 0.32f, 0), new Vector3(0.26f, 0.24f, 0.2f), vest);
            Part(PrimitiveType.Sphere, "Head", p.SailorTorso, new Vector3(0, 0.66f, 0), new Vector3(0.17f, 0.19f, 0.17f), skin);

            // isim etiketi
            var label = new GameObject("Label").AddComponent<TextMesh>();
            label.transform.SetParent(p.Root, false);
            label.transform.localPosition = new Vector3(0, 3.4f, 0);
            label.text = name; label.fontSize = 64; label.characterSize = 0.05f; label.anchor = TextAnchor.LowerCenter;
            label.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            label.GetComponent<MeshRenderer>().sharedMaterial = label.font.material;
            label.color = me ? new Color(1f, 0.82f, 0.25f) : Color.white;
            p.Label = label;

            p.SprayPoint = new GameObject("Spray").transform; p.SprayPoint.SetParent(p.Root, false); p.SprayPoint.localPosition = new Vector3(0, 0.05f, 1.15f);
            p.WakePoint = new GameObject("Wake").transform; p.WakePoint.SetParent(p.Root, false); p.WakePoint.localPosition = new Vector3(0, 0.02f, -1.1f);
            return p;
        }

        static GameObject Part(PrimitiveType type, string name, Transform parent, Vector3 pos, Vector3 scale, Material mat)
        {
            var go = GameObject.CreatePrimitive(type);
            go.name = name;
            Object.Destroy(go.GetComponent<Collider>());
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos; go.transform.localScale = scale;
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        // Düz kıçlı ve düz başlı (pram) gövde: kesitler arasında dörtgenler, iki uçta ayna.
        static Mesh HullMesh()
        {
            int n = Sections.GetLength(0);
            var v = new List<Vector3>(); var t = new List<int>();
            // her kesit 5 nokta: iskele küpeşte, iskele çine, omurga, sancak çine, sancak küpeşte
            for (int i = 0; i < n; i++)
            {
                float z = Sections[i, 0], hw = Sections[i, 1], bot = Sections[i, 2], top = Sections[i, 3], cw = hw * 0.82f;
                v.Add(new Vector3(-hw, top, z)); v.Add(new Vector3(-cw, bot + 0.07f, z)); v.Add(new Vector3(0, bot, z));
                v.Add(new Vector3(cw, bot + 0.07f, z)); v.Add(new Vector3(hw, top, z));
            }
            for (int i = 0; i < n - 1; i++)
                for (int k = 0; k < 4; k++)
                {
                    int a = i * 5 + k, b = a + 1, c = a + 5, d = b + 5;
                    t.Add(a); t.Add(c); t.Add(b); t.Add(b); t.Add(c); t.Add(d);
                }
            // kıç ve baş aynaları (üçgen yelpaze)
            int last = (n - 1) * 5;
            for (int k = 1; k < 4; k++) { t.Add(0); t.Add(k); t.Add(k + 1); }
            for (int k = 1; k < 4; k++) { t.Add(last); t.Add(last + k + 1); t.Add(last + k); }
            var m = new Mesh { name = "OptimistHull" };
            m.SetVertices(v); m.SetTriangles(t, 0); m.RecalculateNormals(); m.RecalculateBounds();
            return m;
        }

        // Sprit yelken: tack (bum başı), throat (direk üstü), peak (sprit ucu), clew (bum sonu).
        static void BuildSail(BoatParts p)
        {
            Vector3 tack = new Vector3(0, BoomY + 0.03f, -0.03f), throat = new Vector3(0, 2.22f, -0.03f),
                    peak = new Vector3(0, 2.62f, -1.45f), clew = new Vector3(0, BoomY + 0.03f, -1.93f);
            int nu = SailU, nv = SailV;
            var verts = new Vector3[(nu + 1) * (nv + 1)]; var uv = new Vector2[verts.Length];
            for (int j = 0; j <= nv; j++)
                for (int i = 0; i <= nu; i++)
                {
                    float u = i / (float)nu, w = j / (float)nv;
                    Vector3 bottom = Vector3.Lerp(tack, clew, u), top = Vector3.Lerp(throat, peak, u);
                    verts[j * (nu + 1) + i] = Vector3.Lerp(bottom, top, w);
                    uv[j * (nu + 1) + i] = new Vector2(u, w);
                }
            var tris = new int[nu * nv * 6]; int t = 0;
            for (int j = 0; j < nv; j++)
                for (int i = 0; i < nu; i++)
                {
                    int a = j * (nu + 1) + i;
                    tris[t++] = a; tris[t++] = a + nu + 1; tris[t++] = a + 1;
                    tris[t++] = a + 1; tris[t++] = a + nu + 1; tris[t++] = a + nu + 2;
                }
            var m = new Mesh { name = "Sail" };
            m.vertices = verts; m.uv = uv; m.triangles = tris; m.RecalculateNormals(); m.MarkDynamic();
            p.SailMesh = m; p.SailBase = verts; p.SailUV = uv;
        }

        // Yelken şekli: side = rüzgâraltı yönü (+1 sancak), depth = torba derinliği, flap = çırpma şiddeti 0..1
        static Vector3[] scratch;
        public static void ShapeSail(BoatParts p, float side, float depth, float flap, float time, int seed)
        {
            var b = p.SailBase; var uv = p.SailUV;
            if (scratch == null || scratch.Length != b.Length) scratch = new Vector3[b.Length];
            for (int i = 0; i < b.Length; i++)
            {
                float u = uv[i].x, w = uv[i].y;
                float belly = Mathf.Sin(Mathf.PI * Mathf.Min(1, u * 1.15f)) * Mathf.Sin(Mathf.PI * (0.15f + 0.85f * w)) * depth * side;
                float flutter = flap * Mathf.Sin(time * 17f + u * 7f + w * 3f + seed) * 0.16f * u;
                scratch[i] = new Vector3(b[i].x + belly + flutter, b[i].y, b[i].z);
            }
            p.SailMesh.vertices = scratch;
            p.SailMesh.RecalculateNormals();
        }
    }
}
