// Optimist teknesini kodla kurar (Blender modeli gerekmez), gerçek oranlarda:
// boy 2,31 m, en 1,13 m; düz kıçlı ve düz başlı (pram) gövde: dışı renkli, içi beyaz, ahşap küpeşte;
// oturak, orza kutusu, direk, sprit, bum, orza, dümen, yeke ve uzatması, iki yüzü doğru aydınlanan sprit yelken,
// iskota halatı ve can yelekli, şapkalı çocuk denizci (kollar yeke uzatmasını ve iskotayı tutar).
// Yerel eksenler: +Z pruva, +X sancak, +Y yukarı. Birim metre.
using System.Collections.Generic;
using UnityEngine;

namespace OptiRegata
{
    public sealed class BoatParts
    {
        public Transform Root, Heel, BoomPivot, Sailor, SailorTorso, Tiller, TillerTip, BoomTip, HandFront, HandAft;
        public Mesh SailMesh;
        public Vector3[] SailBase;          // yelken ızgarasının düz hâli (tek yüz)
        public Vector2[] SailUV;            // (u: direk→arka kenar, v: alt→üst)
        public LineRenderer Mainsheet, Extension;
        public TextMesh Label;
        public Transform SprayPoint;
    }

    public static class BoatBuilder
    {
        public const float Length = 2.31f, Beam = 1.13f, MastZ = 0.80f, BoomY = 0.50f;
        public const int SailU = 10, SailV = 10;

        // Gövde kesitleri: z, küpeşte yarı genişliği, alt (rocker) yüksekliği, küpeşte yüksekliği
        static readonly float[,] Sections = {
            { -1.155f, 0.50f, 0.07f, 0.36f }, { -0.85f, 0.545f, 0.02f, 0.35f }, { -0.45f, 0.565f, 0.00f, 0.345f },
            { 0.00f, 0.565f, 0.00f, 0.345f }, { 0.40f, 0.545f, 0.02f, 0.35f }, { 0.75f, 0.49f, 0.07f, 0.36f },
            { 1.00f, 0.42f, 0.14f, 0.38f }, { 1.155f, 0.35f, 0.22f, 0.40f }
        };
        static readonly Color[] Vests = { new Color(1f, 0.33f, 0.18f), new Color(0.98f, 0.78f, 0.1f), new Color(0.15f, 0.45f, 0.85f), new Color(0.85f, 0.15f, 0.3f), new Color(0.1f, 0.6f, 0.45f) };
        static readonly Color[] Shirts = { new Color(0.95f, 0.95f, 0.97f), new Color(0.12f, 0.2f, 0.35f), new Color(0.75f, 0.1f, 0.12f), new Color(0.3f, 0.3f, 0.32f) };
        static readonly Color[] Skins = { new Color(0.96f, 0.80f, 0.67f), new Color(0.87f, 0.68f, 0.52f), new Color(0.65f, 0.47f, 0.34f) };

        static Material maskMat;
        static Material MaskMaterial()
        {
            if (maskMat != null) return maskMat;
            maskMat = Resources.Load<Material>("Materials/WaterMask");
#if UNITY_EDITOR
            // "Projeyi kur" henüz yeniden çalıştırılmadıysa editörde shader'dan oluştur (derlemede malzeme Resources'tan gelir)
            if (maskMat == null) { var sh = Shader.Find("OptiRegata/WaterMask"); if (sh != null) maskMat = new Material(sh); }
#endif
            return maskMat;
        }

        static Material Mat(Color c, float smooth = 0.4f, bool twoSided = false)
        {
            var m = new Material(Resources.Load<Material>("Materials/Hull")) { color = c };
            m.SetFloat("_Smoothness", smooth);
            m.SetFloat("_Cull", twoSided ? 0 : 2);
            return m;
        }

        public static BoatParts Build(string name, Color hullColor, string sailNo, bool me, int id)
        {
            var p = new BoatParts();
            var hullMat = Mat(hullColor, 0.65f);
            var whiteMat = Mat(new Color(0.95f, 0.95f, 0.93f), 0.5f);
            var woodMat = Mat(new Color(0.72f, 0.52f, 0.30f), 0.35f);
            var darkMat = Mat(new Color(0.25f, 0.28f, 0.31f), 0.5f);
            var sailMat = new Material(Resources.Load<Material>("Materials/Sail")) { color = new Color(0.97f, 0.97f, 0.95f) };
            sailMat.SetFloat("_Cull", 2);   // iki ayrı yüz var, arka yüz kendi normaliyle aydınlanır

            p.Root = new GameObject("Boat " + name).transform;
            p.Heel = new GameObject("Heel").transform; p.Heel.SetParent(p.Root, false);
            var hull = new GameObject("Hull").transform; hull.SetParent(p.Heel, false); hull.localPosition = new Vector3(0, -0.12f, 0);

            Mesh outer, inner, rim, lid; HullMeshes(out outer, out inner, out rim, out lid);
            MeshObj("Outer", hull, outer, hullMat);
            MeshObj("Inner", hull, inner, whiteMat);
            MeshObj("Gunwale", hull, rim, woodMat);
            var mask = MeshObj("WaterMask", hull, lid, MaskMaterial());
            var mr = mask.GetComponent<MeshRenderer>();
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; mr.receiveShadows = false;
            Box("Thwart", hull, new Vector3(0, 0.25f, 0.18f), new Vector3(1.08f, 0.025f, 0.22f), woodMat);
            Box("CentreCase", hull, new Vector3(0, 0.14f, 0.18f), new Vector3(0.06f, 0.22f, 0.45f), whiteMat);

            Part(PrimitiveType.Cylinder, "Mast", p.Heel, new Vector3(0, 1.17f, MastZ), new Vector3(0.045f, 1.17f, 0.045f), darkMat);
            Box("Daggerboard", p.Heel, new Vector3(0, -0.38f, 0.18f), new Vector3(0.018f, 0.78f, 0.30f), whiteMat);
            Box("Rudder", p.Heel, new Vector3(0, -0.20f, -1.24f), new Vector3(0.018f, 0.62f, 0.24f), whiteMat);
            p.Tiller = new GameObject("Tiller").transform; p.Tiller.SetParent(p.Heel, false); p.Tiller.localPosition = new Vector3(0, 0.30f, -1.2f);
            Box("TillerBar", p.Tiller, new Vector3(0, 0, 0.38f), new Vector3(0.03f, 0.03f, 0.76f), woodMat);
            p.TillerTip = new GameObject("TillerTip").transform; p.TillerTip.SetParent(p.Tiller, false); p.TillerTip.localPosition = new Vector3(0, 0.01f, 0.74f);

            // bum + sprit + yelken: direk ekseninde döner
            p.BoomPivot = new GameObject("BoomPivot").transform; p.BoomPivot.SetParent(p.Heel, false);
            p.BoomPivot.localPosition = new Vector3(0, 0, MastZ);
            Part(PrimitiveType.Cylinder, "Boom", p.BoomPivot, new Vector3(0, BoomY, -0.99f), new Vector3(0.032f, 0.99f, 0.032f), darkMat).transform.localRotation = Quaternion.Euler(90, 0, 0);
            p.BoomTip = new GameObject("BoomTip").transform; p.BoomTip.SetParent(p.BoomPivot, false); p.BoomTip.localPosition = new Vector3(0, BoomY - 0.02f, -1.75f);
            var spritA = new Vector3(0, 0.78f, 0); var spritB = new Vector3(0, 2.64f, -1.46f);
            var sprit = Part(PrimitiveType.Cylinder, "Sprit", p.BoomPivot, (spritA + spritB) / 2, new Vector3(0.022f, Vector3.Distance(spritA, spritB) / 2, 0.022f), darkMat).transform;
            sprit.localRotation = Quaternion.FromToRotation(Vector3.up, (spritB - spritA).normalized);

            BuildSail(p);
            var sail = MeshObj("Sail", p.BoomPivot, p.SailMesh, sailMat);
            sail.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.TwoSided;
            for (int s = -1; s <= 1; s += 2)
            {
                var t = new GameObject("SailNo").AddComponent<TextMesh>();
                t.transform.SetParent(p.BoomPivot, false);
                t.text = (sailNo ?? "").Replace("TUR ", "TUR\n"); t.fontSize = 64; t.characterSize = 0.02f; t.anchor = TextAnchor.MiddleCenter;
                t.fontStyle = FontStyle.Bold; t.lineSpacing = 0.85f; t.alignment = TextAlignment.Center;
                t.color = new Color(0.08f, 0.1f, 0.18f);
                t.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
                t.GetComponent<MeshRenderer>().sharedMaterial = t.font.material;
                t.transform.localPosition = new Vector3(0.03f * s, 1.45f, -0.85f);
                t.transform.localRotation = Quaternion.Euler(0, s > 0 ? -90 : 90, 0);
            }

            BuildSailor(p, id, hullColor);

            p.Mainsheet = Line("Mainsheet", p.Root, new Color(0.15f, 0.2f, 0.45f), 0.012f);
            p.Extension = Line("Extension", p.Root, new Color(0.2f, 0.2f, 0.22f), 0.022f);

            var label = new GameObject("Label").AddComponent<TextMesh>();
            label.transform.SetParent(p.Root, false);
            label.transform.localPosition = new Vector3(0, 3.4f, 0);
            label.text = name; label.fontSize = 64; label.characterSize = 0.05f; label.anchor = TextAnchor.LowerCenter;
            label.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            label.GetComponent<MeshRenderer>().sharedMaterial = label.font.material;
            label.color = me ? new Color(1f, 0.82f, 0.25f) : Color.white;
            p.Label = label;

            p.SprayPoint = new GameObject("Spray").transform; p.SprayPoint.SetParent(p.Root, false); p.SprayPoint.localPosition = new Vector3(0, 0.05f, 1.15f);
            return p;
        }

        // ---------- denizci ----------
        // Kök, rüzgârüstü küpeştesinde oturur. Yerel +X her zaman dışarıyı (suyu) gösterir: iskelede otururken
        // kök X ekseninde aynalanır (BoatView). Gövde (torso) dışarı yatarak çocuğun "hiking" yapmasını sağlar.
        static void BuildSailor(BoatParts p, int id, Color capColor)
        {
            var vest = Mat(Vests[Mathf.Abs(id) % Vests.Length], 0.3f);
            var shirt = Mat(Shirts[Mathf.Abs(id * 7) % Shirts.Length], 0.2f);
            var skin = Mat(Skins[Mathf.Abs(id * 3) % Skins.Length], 0.25f);
            var shorts = Mat(new Color(0.08f, 0.14f, 0.24f), 0.2f);
            var cap = Mat(capColor * 0.9f, 0.3f);

            p.Sailor = new GameObject("Sailor").transform; p.Sailor.SetParent(p.Heel, false);
            p.Sailor.localPosition = new Vector3(0.48f, 0.24f, -0.5f);
            // bacaklar: kalçadan içeri-ileri uyluk, dizden döşemeye inen baldır (ayaklar hiking kayışının altında)
            Vector3 hip = new Vector3(0, 0.02f, 0);
            for (int k = -1; k <= 1; k += 2)
            {
                Vector3 h = hip + new Vector3(0, 0, k * 0.08f), knee = new Vector3(-0.36f, 0.08f, 0.22f + k * 0.08f), foot = new Vector3(-0.50f, -0.30f, 0.12f + k * 0.08f);
                Limb("Thigh", p.Sailor, h, knee, 0.075f, shorts);
                Limb("Shin", p.Sailor, knee, foot, 0.06f, skin);
                Box("Foot", p.Sailor, foot + new Vector3(0, -0.02f, 0.05f), new Vector3(0.08f, 0.05f, 0.2f), Mat(new Color(0.9f, 0.9f, 0.92f), 0.3f));
            }
            p.SailorTorso = new GameObject("Torso").transform; p.SailorTorso.SetParent(p.Sailor, false);
            p.SailorTorso.localPosition = hip;
            var t = p.SailorTorso;
            Part(PrimitiveType.Capsule, "Body", t, new Vector3(0, 0.27f, 0), new Vector3(0.22f, 0.22f, 0.18f), shirt);
            Box("LifeJacket", t, new Vector3(0, 0.30f, 0), new Vector3(0.27f, 0.32f, 0.23f), vest);
            Box("JacketCollar", t, new Vector3(0, 0.47f, -0.02f), new Vector3(0.22f, 0.06f, 0.2f), vest);
            Part(PrimitiveType.Sphere, "Neck", t, new Vector3(0, 0.52f, 0), new Vector3(0.07f, 0.07f, 0.07f), skin);
            Part(PrimitiveType.Sphere, "Head", t, new Vector3(0, 0.63f, 0.01f), new Vector3(0.17f, 0.19f, 0.18f), skin);
            Part(PrimitiveType.Sphere, "Cap", t, new Vector3(0, 0.69f, 0.0f), new Vector3(0.18f, 0.1f, 0.19f), cap);
            Box("Visor", t, new Vector3(0, 0.665f, 0.12f), new Vector3(0.14f, 0.012f, 0.09f), cap);
            // eller: arka el yeke uzatmasını, ön el iskotayı tutar
            p.HandAft = new GameObject("HandAft").transform; p.HandAft.SetParent(t, false); p.HandAft.localPosition = new Vector3(-0.16f, 0.18f, -0.12f);
            p.HandFront = new GameObject("HandFront").transform; p.HandFront.SetParent(t, false); p.HandFront.localPosition = new Vector3(-0.20f, 0.30f, 0.26f);
            foreach (var (shoulder, hand) in new[] { (new Vector3(-0.1f, 0.42f, -0.06f), p.HandAft.localPosition), (new Vector3(-0.1f, 0.42f, 0.08f), p.HandFront.localPosition) })
            {
                var elbow = Vector3.Lerp(shoulder, hand, 0.5f) + new Vector3(0.06f, -0.08f, 0);
                Limb("UpperArm", t, shoulder, elbow, 0.055f, shirt);
                Limb("Forearm", t, elbow, hand, 0.048f, skin);
                Part(PrimitiveType.Sphere, "Hand", t, hand, new Vector3(0.06f, 0.06f, 0.06f), skin);
            }
        }

        // ---------- yardımcılar ----------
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
        static GameObject Box(string name, Transform parent, Vector3 pos, Vector3 size, Material mat) { return Part(PrimitiveType.Cube, name, parent, pos, size, mat); }
        static void Limb(string name, Transform parent, Vector3 a, Vector3 b, float radius, Material mat)
        {
            var go = Part(PrimitiveType.Capsule, name, parent, (a + b) / 2, new Vector3(radius * 2, Vector3.Distance(a, b) / 2 + radius * 0.5f, radius * 2), mat);
            go.transform.localRotation = Quaternion.FromToRotation(Vector3.up, (b - a).normalized);
        }
        static GameObject MeshObj(string name, Transform parent, Mesh mesh, Material mat)
        {
            var go = new GameObject(name); go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            go.AddComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }
        static LineRenderer Line(string name, Transform parent, Color c, float width)
        {
            var lr = new GameObject(name).AddComponent<LineRenderer>();
            lr.transform.SetParent(parent, false);
            lr.useWorldSpace = true; lr.positionCount = 2; lr.widthMultiplier = width;
            lr.sharedMaterial = Resources.Load<Material>("Materials/Unlit");
            lr.startColor = lr.endColor = c;
            lr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return lr;
        }

        // Dış kabuk, iç kabuk (beyaz, içe kaydırılmış, ters yüzlü) ve ikisini birleştiren ahşap küpeşte.
        static void HullMeshes(out Mesh outer, out Mesh inner, out Mesh rim, out Mesh lid)
        {
            int n = Sections.GetLength(0);
            List<Vector3> Shell(float inset, float lift)
            {
                var v = new List<Vector3>();
                for (int i = 0; i < n; i++)
                {
                    float z = Sections[i, 0], hw = Sections[i, 1] - inset, bot = Sections[i, 2] + lift, top = Sections[i, 3], cw = (Sections[i, 1] - inset) * 0.82f;
                    if (i == 0) z += inset; if (i == n - 1) z -= inset;
                    v.Add(new Vector3(-hw, top, z)); v.Add(new Vector3(-cw, bot + 0.07f, z)); v.Add(new Vector3(0, bot, z));
                    v.Add(new Vector3(cw, bot + 0.07f, z)); v.Add(new Vector3(hw, top, z));
                }
                return v;
            }
            List<int> Tris(bool flip)
            {
                var t = new List<int>();
                void Tri(int a, int b, int c) { if (flip) { t.Add(a); t.Add(c); t.Add(b); } else { t.Add(a); t.Add(b); t.Add(c); } }
                for (int i = 0; i < n - 1; i++)
                    for (int k = 0; k < 4; k++) { int a = i * 5 + k, b = a + 1, c = a + 5, d = b + 5; Tri(a, c, b); Tri(b, c, d); }
                int last = (n - 1) * 5;
                for (int k = 1; k < 4; k++) Tri(0, k, k + 1);
                for (int k = 1; k < 4; k++) Tri(last, last + k + 1, last + k);
                return t;
            }
            Mesh Make(string name, List<Vector3> v, List<int> t) { var m = new Mesh { name = name }; m.SetVertices(v); m.SetTriangles(t, 0); m.RecalculateNormals(); m.RecalculateBounds(); return m; }
            var ov = Shell(0, 0); var iv = Shell(0.035f, 0.035f);
            // Kabuk sargısının yönünü bilinen bir dış noktaya göre seç (dış kabuk dışa bakmalı)
            var probe = Make("probe", ov, Tris(false));
            bool flipOuter = Vector3.Dot(probe.normals[(n / 2) * 5 + 2], Vector3.down) < 0;   // ortadaki omurga noktasının normali aşağı bakmalı
            Object.Destroy(probe);
            outer = Make("HullOuter", ov, Tris(flipOuter));
            inner = Make("HullInner", iv, Tris(!flipOuter));
            // küpeşte: her kesitte dış ve iç küpeşte noktaları arasında yukarı bakan şerit, ayrıca iki aynanın üst kenarı
            var rv = new List<Vector3>(); var rt = new List<int>();
            void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d) { int s = rv.Count; rv.Add(a); rv.Add(b); rv.Add(c); rv.Add(d); rt.AddRange(new[] { s, s + 1, s + 2, s, s + 2, s + 3, s, s + 2, s + 1, s, s + 3, s + 2 }); }
            Vector3 up = new Vector3(0, 0.025f, 0);
            for (int side = 0; side <= 4; side += 4)
                for (int i = 0; i < n - 1; i++)
                    Quad(ov[i * 5 + side] + up, ov[(i + 1) * 5 + side] + up, iv[(i + 1) * 5 + side] + up, iv[i * 5 + side] + up);
            int L = (n - 1) * 5;
            Quad(ov[0] + up, ov[4] + up, iv[4] + up, iv[0] + up);
            Quad(ov[L] + up, ov[L + 4] + up, iv[L + 4] + up, iv[L] + up);
            rim = Make("Gunwale", rv, rt);
            // su maskesi kapağı: dış küpeşte çizgisinde düz yüzey (iki yönden de derinlik yazar)
            var lv = new List<Vector3>(); var lt = new List<int>();
            for (int i = 0; i < n; i++) { lv.Add(ov[i * 5] + new Vector3(0.01f, 0, 0)); lv.Add(ov[i * 5 + 4] - new Vector3(0.01f, 0, 0)); }
            for (int i = 0; i < n - 1; i++) { int a = i * 2; lt.AddRange(new[] { a, a + 2, a + 1, a + 1, a + 2, a + 3 }); }
            lid = Make("WaterMaskLid", lv, lt);
        }

        // Sprit yelken: tack (bum başı), throat (direk üstü), peak (sprit ucu), clew (bum sonu).
        // İki yüz ayrı köşelerle kurulur (ön ve arka); her biri kendi normaliyle doğru aydınlanır.
        static void BuildSail(BoatParts p)
        {
            Vector3 tack = new Vector3(0, BoomY + 0.03f, -0.03f), throat = new Vector3(0, 2.24f, -0.03f),
                    peak = new Vector3(0, 2.64f, -1.46f), clew = new Vector3(0, BoomY + 0.03f, -1.93f);
            int nu = SailU, nv = SailV, one = (nu + 1) * (nv + 1);
            var face = new Vector3[one]; var uv1 = new Vector2[one];
            for (int j = 0; j <= nv; j++)
                for (int i = 0; i <= nu; i++)
                {
                    float u = i / (float)nu, w = j / (float)nv;
                    Vector3 bottom = Vector3.Lerp(tack, clew, u), top = Vector3.Lerp(throat, peak, u);
                    // arka kenarda hafif kavis (roach)
                    Vector3 pt = Vector3.Lerp(bottom, top, w);
                    pt.z -= Mathf.Sin(w * Mathf.PI) * 0.08f * u;
                    face[j * (nu + 1) + i] = pt; uv1[j * (nu + 1) + i] = new Vector2(u, w);
                }
            var verts = new Vector3[one * 2]; var uv = new Vector2[one * 2];
            face.CopyTo(verts, 0); face.CopyTo(verts, one); uv1.CopyTo(uv, 0); uv1.CopyTo(uv, one);
            var tris = new List<int>();
            for (int j = 0; j < nv; j++)
                for (int i = 0; i < nu; i++)
                {
                    int a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
                    tris.AddRange(new[] { a, c, b, b, c, d });                                   // ön yüz
                    tris.AddRange(new[] { a + one, b + one, c + one, b + one, d + one, c + one }); // arka yüz (ters sargı)
                }
            var m = new Mesh { name = "Sail" };
            m.vertices = verts; m.uv = uv; m.SetTriangles(tris, 0); m.RecalculateNormals(); m.MarkDynamic();
            p.SailMesh = m; p.SailBase = face; p.SailUV = uv1;
        }

        // Yelken şekli: side = rüzgâraltı yönü (+1 sancak), depth = torba derinliği, flap = çırpma şiddeti 0..1.
        // Torba en derin yeri direkten %40 geride (gerçek yelken profili).
        static Vector3[] scratch;
        public static void ShapeSail(BoatParts p, float side, float depth, float flap, float time, int seed)
        {
            var b = p.SailBase; var uv = p.SailUV; int one = b.Length;
            if (scratch == null || scratch.Length != one * 2) scratch = new Vector3[one * 2];
            for (int i = 0; i < one; i++)
            {
                float u = uv[i].x, w = uv[i].y;
                float chord = u < 0.4f ? Mathf.Sin(u / 0.4f * Mathf.PI * 0.5f) : Mathf.Cos((u - 0.4f) / 0.6f * Mathf.PI * 0.5f);
                float belly = chord * Mathf.Sin(Mathf.PI * (0.12f + 0.88f * w)) * depth * side;
                float flutter = flap * (Mathf.Sin(time * 15f + u * 8f + w * 3f + seed) * 0.6f + Mathf.Sin(time * 23f + u * 13f + seed) * 0.4f) * 0.14f * u;
                var v = new Vector3(b[i].x + belly + flutter, b[i].y, b[i].z);
                scratch[i] = v; scratch[i + one] = v;
            }
            p.SailMesh.vertices = scratch;
            p.SailMesh.RecalculateNormals();
        }
    }
}
