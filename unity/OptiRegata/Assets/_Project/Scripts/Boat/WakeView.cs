// Tekne izi: pruvadan ~19,5° açılan iki köpük kolu (Kelvin dalgası) ve kıçta çalkantı.
// Teknenin geçtiği yolu izler (dönüşte kıvrılır), her karede dalga yüzeyine oturtulur, zamanla söner.
using System.Collections.Generic;
using UnityEngine;

namespace OptiRegata
{
    public sealed class WakeView : MonoBehaviour
    {
        struct P { public Vector3 pos, fwd; public float t, spd; }

        const int MaxPts = 30;
        const float Life = 7f, SampleEvery = 0.2f, KelvinTan = 0.354f;   // tan(19,5°)
        readonly List<P> hist = new List<P>();
        Mesh mesh;
        Vector3[] verts; Color[] cols; Vector2[] uvs;
        float lastSample = -1;

        public static WakeView Create(string name, Material baseMat)
        {
            var go = new GameObject("Wake " + name);
            var w = go.AddComponent<WakeView>();
            go.AddComponent<MeshFilter>().sharedMesh = w.Build();
            var mr = go.AddComponent<MeshRenderer>();
            var m = new Material(baseMat) { mainTexture = FxTextures.Foam };
            mr.sharedMaterial = m;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            return w;
        }

        Mesh Build()
        {
            int strips = 3, n = MaxPts;
            verts = new Vector3[strips * n * 2]; cols = new Color[verts.Length]; uvs = new Vector2[verts.Length];
            var tris = new List<int>();
            for (int s = 0; s < strips; s++)
                for (int i = 0; i < n - 1; i++)
                {
                    int a = (s * n + i) * 2;
                    tris.AddRange(new[] { a, a + 2, a + 1, a + 1, a + 2, a + 3 });
                }
            mesh = new Mesh { name = "Wake" };
            mesh.MarkDynamic();
            mesh.vertices = verts; mesh.colors = cols; mesh.uv = uvs; mesh.SetTriangles(tris, 0);
            return mesh;
        }

        // BoatView her karede çağırır: pruva noktası (dünya), pruva yönü (yatay birim), hız (m/sn)
        public void Push(Vector3 bow, Vector3 fwd, float spd)
        {
            var p = new P { pos = bow, fwd = fwd, t = Time.time, spd = spd };
            if (hist.Count == 0 || Time.time - lastSample >= SampleEvery) { hist.Insert(0, p); lastSample = Time.time; }
            else hist[0] = p;   // en yeni nokta her zaman pruvada
            while (hist.Count > MaxPts || (hist.Count > 2 && Time.time - hist[hist.Count - 1].t > Life)) hist.RemoveAt(hist.Count - 1);
        }

        void LateUpdate()
        {
            if (mesh == null) return;
            var water = WaterSurface.Instance;
            float now = Time.time, dist = 0;
            int n = MaxPts;
            for (int i = 0; i < n; i++)
            {
                bool valid = i < hist.Count;
                P p = valid ? hist[i] : (hist.Count > 0 ? hist[hist.Count - 1] : default(P));
                if (valid && i > 0) dist += Vector3.Distance(hist[i - 1].pos, p.pos);
                float age = now - p.t;
                float speedK = Mathf.Clamp01((p.spd - 0.4f) / 2.2f);
                var right = new Vector3(p.fwd.z, 0, -p.fwd.x);
                // 0, 1: Kelvin kolları; 2: kıçtaki çalkantı
                float armOff = 0.45f + KelvinTan * dist, armW = 0.10f + 0.05f * dist;
                float armA = valid ? speedK * Mathf.Clamp01(1 - age / Life) * 0.7f : 0;
                Strip(0, i, p.pos - right * armOff, right, armW, armA, dist, water);
                Strip(1, i, p.pos + right * armOff, right, armW, armA, dist, water);
                var stern = p.pos - p.fwd * 2.2f;
                float washA = valid ? speedK * Mathf.Clamp01(1 - age / 3.5f) * 0.8f : 0;
                Strip(2, i, stern, right, 0.30f + 0.09f * dist, washA, dist, water);
            }
            mesh.vertices = verts; mesh.colors = cols; mesh.uv = uvs;
            mesh.RecalculateBounds();
        }

        void Strip(int s, int i, Vector3 c, Vector3 right, float halfW, float alpha, float dist, WaterSurface water)
        {
            int k = (s * MaxPts + i) * 2;
            Vector3 a = c - right * halfW, b = c + right * halfW;
            if (water != null) { a.y = water.HeightAt(a.x, a.z) + 0.03f; b.y = water.HeightAt(b.x, b.z) + 0.03f; }
            verts[k] = a; verts[k + 1] = b;
            var col = new Color(1, 1, 1, alpha);
            cols[k] = col; cols[k + 1] = col;
            float u = dist / 5f + s * 0.37f;
            uvs[k] = new Vector2(u, 0); uvs[k + 1] = new Vector2(u, 1);
        }
    }
}
