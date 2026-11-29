// Yarış yerini 3D sahneye getirir. Veri: Resources/Venues/<id>/ (tools/venue-builder üretir)
//   height.bytes : 16-bit RAW (little-endian), size x size, metre = değer / 65535 * (max - min) + min, satır 0 = kuzey
//   meta.json    : { id, size, extent, min, max, center, light }
//   coast.json   : kara poligonları (oyun metresi; sunucudaki shared/data/venues.js ile aynı)
// Veri yoksa yalnızca sunucudan gelen kıyı poligonundan basit bir arazi kurulur.
using System.Collections.Generic;
using OptiRegata.Core;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace OptiRegata
{
    public sealed class VenueLoader : MonoBehaviour
    {
        public VenueData Venue;
        public Terrain Terrain;
        readonly List<Matrix4x4> houses = new List<Matrix4x4>(), trees = new List<Matrix4x4>();
        Mesh houseMesh, treeMesh;
        Material houseMat, treeMat;

        public static VenueLoader Create(VenueData venue)
        {
            var v = new GameObject("Venue").AddComponent<VenueLoader>();
            v.Venue = venue;
            v.Build();
            return v;
        }

        static JObject LoadJson(string path) { var t = Resources.Load<TextAsset>(path); return t == null ? null : JObject.Parse(t.text); }

        void Build()
        {
            string id = Venue != null ? Venue.Id : null;
            var meta = id != null ? LoadJson("Venues/" + id + "/meta") : null;
            var raw = id != null ? Resources.Load<TextAsset>("Venues/" + id + "/height") : null;
            ApplyLighting(meta != null ? (string)meta["light"] : null);
            if (Venue == null) return;

            int size; float extent, hmin, hmax;
            float[,] heights;
            if (meta != null && raw != null)
            {
                size = (int)meta["size"]; extent = (float)meta["extent"]; hmin = (float)meta["min"]; hmax = (float)meta["max"];
                heights = new float[size, size];
                var bytes = raw.bytes;
                for (int r = 0; r < size; r++)
                    for (int c = 0; c < size; c++)
                    {
                        int i = (r * size + c) * 2;
                        // RAW satır 0 kuzey; Unity TerrainData satır 0 güney (z = 0)
                        heights[size - 1 - r, c] = (bytes[i] | (bytes[i + 1] << 8)) / 65535f;
                    }
            }
            else
            {
                // Yedek: kıyı poligonundan düz yükselen arazi (kıyıdan içeri 20 m'ye kadar)
                size = 129; extent = 6000; hmin = -8; hmax = 40;
                heights = new float[size, size];
                for (int r = 0; r < size; r++)
                    for (int c = 0; c < size; c++)
                    {
                        double x = -extent / 2 + c * extent / (size - 1), y = extent / 2 - r * extent / (size - 1);
                        bool land = false;
                        foreach (var poly in Venue.Land) if (CourseLogic.PointInPoly(x, y, poly)) { land = true; break; }
                        heights[size - 1 - r, c] = Mathf.InverseLerp(hmin, hmax, land ? 12 : -6);
                    }
            }
            var q = AppSettings.Quality;
            var data = new TerrainData();
            data.heightmapResolution = size;
            data.size = new Vector3(extent, hmax - hmin, extent);
            data.SetHeights(0, 0, heights);
            data.alphamapResolution = q == Quality.Low ? 128 : 256;
            data.baseMapResolution = q == Quality.Low ? 256 : 512;
            data.terrainLayers = MakeLayers();
            Splat(data, hmin, hmax);
            var go = Terrain.CreateTerrainGameObject(data);
            go.name = "Terrain";
            go.transform.SetParent(transform, false);
            go.transform.position = new Vector3(-extent / 2, hmin, -extent / 2);
            Terrain = go.GetComponent<Terrain>();
            Terrain.materialTemplate = Resources.Load<Material>("Materials/Terrain");
            Terrain.heightmapPixelError = q == Quality.Low ? 12 : q == Quality.Medium ? 6 : 3;
            Terrain.basemapDistance = q == Quality.High ? 1500 : 600;
            Terrain.drawInstanced = true;
            var col = go.GetComponent<TerrainCollider>(); if (col != null) Destroy(col);

            MakeShoreTexture(extent);
            ScatterProps(data, hmin, hmax, extent, q);
        }

        // Kıyı yakınlığı dokusu (su rengi için): kara maskesinden yaklaşık uzaklık
        void MakeShoreTexture(float extent)
        {
            const int N = 256;
            var land = new bool[N, N];
            for (int r = 0; r < N; r++)
                for (int c = 0; c < N; c++)
                {
                    double x = -extent / 2 + (c + 0.5) * extent / N, y = -(-extent / 2 + (r + 0.5) * extent / N);
                    foreach (var poly in Venue.Land) if (CourseLogic.PointInPoly(x, y, poly)) { land[r, c] = true; break; }
                }
            // iki geçişli chamfer uzaklık dönüşümü (hücre cinsinden)
            var d = new float[N, N];
            for (int r = 0; r < N; r++) for (int c = 0; c < N; c++) d[r, c] = land[r, c] ? 0 : 9999;
            for (int r = 0; r < N; r++) for (int c = 0; c < N; c++)
                {
                    if (r > 0) d[r, c] = Mathf.Min(d[r, c], d[r - 1, c] + 1);
                    if (c > 0) d[r, c] = Mathf.Min(d[r, c], d[r, c - 1] + 1);
                    if (r > 0 && c > 0) d[r, c] = Mathf.Min(d[r, c], d[r - 1, c - 1] + 1.414f);
                    if (r > 0 && c < N - 1) d[r, c] = Mathf.Min(d[r, c], d[r - 1, c + 1] + 1.414f);
                }
            for (int r = N - 1; r >= 0; r--) for (int c = N - 1; c >= 0; c--)
                {
                    if (r < N - 1) d[r, c] = Mathf.Min(d[r, c], d[r + 1, c] + 1);
                    if (c < N - 1) d[r, c] = Mathf.Min(d[r, c], d[r, c + 1] + 1);
                    if (r < N - 1 && c < N - 1) d[r, c] = Mathf.Min(d[r, c], d[r + 1, c + 1] + 1.414f);
                    if (r < N - 1 && c > 0) d[r, c] = Mathf.Min(d[r, c], d[r + 1, c - 1] + 1.414f);
                }
            float cell = extent / N;
            var tex = new Texture2D(N, N, TextureFormat.R8, false) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear };
            var px = new Color32[N * N];
            for (int r = 0; r < N; r++) for (int c = 0; c < N; c++)
                {
                    float shallow = Mathf.Clamp01(1 - d[r, c] * cell / 350f);
                    px[r * N + c] = new Color32((byte)(shallow * 255), 0, 0, 255);
                }
            tex.SetPixels32(px); tex.Apply();
            // satır r → Unity z = -extent/2 + (r + 0.5) * extent / N  (y = -z)
            if (WaterSurface.Instance != null) WaterSurface.Instance.SetShore(tex, -extent / 2, -extent / 2, extent, extent);
        }

        static Texture2D NoiseTex(Color a, Color b, int seed)
        {
            const int N = 64; var t = new Texture2D(N, N, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Repeat };
            var rng = new System.Random(seed); var px = new Color[N * N];
            for (int i = 0; i < px.Length; i++) px[i] = Color.Lerp(a, b, (float)rng.NextDouble() * 0.6f + Mathf.PerlinNoise((i % N) * 0.15f, (i / N) * 0.15f) * 0.4f);
            t.SetPixels(px); t.Apply(true); return t;
        }
        static TerrainLayer[] MakeLayers()
        {
            TerrainLayer L(Color a, Color b, int seed, float tile) { return new TerrainLayer { diffuseTexture = NoiseTex(a, b, seed), tileSize = new Vector2(tile, tile) }; }
            return new[] {
                L(new Color(0.86f, 0.80f, 0.62f), new Color(0.76f, 0.69f, 0.52f), 1, 8),    // kum
                L(new Color(0.42f, 0.55f, 0.28f), new Color(0.30f, 0.42f, 0.20f), 2, 12),   // yeşil
                L(new Color(0.52f, 0.50f, 0.47f), new Color(0.40f, 0.38f, 0.36f), 3, 16)    // kaya
            };
        }
        // Kıyıda kum, yamaçta yeşil, diklerde ve yükseklerde kaya.
        static void Splat(TerrainData data, float hmin, float hmax)
        {
            int n = data.alphamapResolution;
            var map = new float[n, n, 3];
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float u = x / (float)(n - 1), v = y / (float)(n - 1);
                    float h = data.GetInterpolatedHeight(u, v) + hmin, slope = data.GetSteepness(u, v);
                    float sand = Mathf.Clamp01(1 - (h - 1.5f) / 4f), rock = Mathf.Clamp01((slope - 28) / 12f) + Mathf.Clamp01((h - 350) / 150f);
                    float grass = Mathf.Max(0, 1 - sand - rock);
                    float sum = sand + grass + rock + 1e-4f;
                    map[y, x, 0] = sand / sum; map[y, x, 1] = grass / sum; map[y, x, 2] = rock / sum;
                }
            data.SetAlphamaps(0, 0, map);
        }

        // Düşük poligonlu evler (kıyıya yakın, alçak ve düz yerler) ve zeytin ağaçları: GPU instancing
        void ScatterProps(TerrainData data, float hmin, float hmax, float extent, Quality q)
        {
            int count = q == Quality.Low ? 150 : q == Quality.Medium ? 400 : 900;
            var rng = new System.Random(Venue.Id.GetHashCode());
            houseMat = Resources.Load<Material>("Materials/Instanced"); treeMat = houseMat;
            houseMesh = BuildHouseMesh(); treeMesh = BuildTreeMesh();
            for (int i = 0; i < count * 4 && houses.Count + trees.Count < count; i++)
            {
                float u = (float)rng.NextDouble(), v = (float)rng.NextDouble();
                float h = data.GetInterpolatedHeight(u, v) + hmin, slope = data.GetSteepness(u, v);
                if (h < 2.5f || slope > 22) continue;
                var pos = new Vector3(-extent / 2 + u * extent, h, -extent / 2 + v * extent);
                if (pos.magnitude < 600) continue;   // yarış alanının çok yakınına koyma
                float yaw = (float)rng.NextDouble() * 360;
                bool house = h < 60 && rng.NextDouble() < 0.45;
                float s = house ? 0.8f + (float)rng.NextDouble() * 0.7f : 0.7f + (float)rng.NextDouble() * 0.8f;
                var m = Matrix4x4.TRS(pos, Quaternion.Euler(0, yaw, 0), Vector3.one * s);
                (house ? houses : trees).Add(m);
            }
        }

        static Mesh BuildHouseMesh()
        {
            // 8 x 6 x 5 m beyaz duvar + kiremit çatı (köşe renkleri ile)
            var v = new List<Vector3>(); var c = new List<Color>(); var t = new List<int>();
            void Box(Vector3 min, Vector3 max, Color col)
            {
                Vector3[] p = { new Vector3(min.x, min.y, min.z), new Vector3(max.x, min.y, min.z), new Vector3(max.x, max.y, min.z), new Vector3(min.x, max.y, min.z),
                                new Vector3(min.x, min.y, max.z), new Vector3(max.x, min.y, max.z), new Vector3(max.x, max.y, max.z), new Vector3(min.x, max.y, max.z) };
                int[][] faces = { new[] { 0, 3, 2, 1 }, new[] { 4, 5, 6, 7 }, new[] { 0, 4, 7, 3 }, new[] { 1, 2, 6, 5 }, new[] { 3, 7, 6, 2 } };
                foreach (var f in faces) { int b = v.Count; foreach (var k in f) { v.Add(p[k]); c.Add(col); } t.AddRange(new[] { b, b + 1, b + 2, b, b + 2, b + 3 }); }
            }
            Box(new Vector3(-4, 0, -3), new Vector3(4, 5, 3), new Color(0.95f, 0.93f, 0.88f));
            int r0 = v.Count; var roof = new Color(0.72f, 0.33f, 0.22f);
            v.AddRange(new[] { new Vector3(-4.4f, 5, -3.4f), new Vector3(4.4f, 5, -3.4f), new Vector3(4.4f, 7, 0), new Vector3(-4.4f, 7, 0),
                               new Vector3(-4.4f, 5, 3.4f), new Vector3(4.4f, 5, 3.4f) });
            for (int i = 0; i < 6; i++) c.Add(roof);
            t.AddRange(new[] { r0, r0 + 3, r0 + 2, r0, r0 + 2, r0 + 1, r0 + 4, r0 + 5, r0 + 2, r0 + 4, r0 + 2, r0 + 3 });
            var m = new Mesh { name = "House" }; m.SetVertices(v); m.SetColors(c); m.SetTriangles(t, 0); m.RecalculateNormals(); return m;
        }
        static Mesh BuildTreeMesh()
        {
            // zeytin ağacı: kısa gövde + yuvarlağa yakın gri-yeşil taç (sekizgen piramitler)
            var v = new List<Vector3>(); var c = new List<Color>(); var t = new List<int>();
            void Cone(float y0, float y1, float r, Color col, int seg = 8)
            {
                int b = v.Count; v.Add(new Vector3(0, y1, 0)); c.Add(col);
                for (int i = 0; i < seg; i++) { float a = i / (float)seg * Mathf.PI * 2; v.Add(new Vector3(Mathf.Cos(a) * r, y0, Mathf.Sin(a) * r)); c.Add(col * 0.85f); }
                for (int i = 0; i < seg; i++) { t.Add(b); t.Add(b + 1 + (i + 1) % seg); t.Add(b + 1 + i); }
            }
            Cone(0, 2.2f, 0.25f, new Color(0.42f, 0.33f, 0.24f), 5);
            Cone(1.6f, 5.2f, 2.4f, new Color(0.45f, 0.55f, 0.38f));
            Cone(3.2f, 1.4f, 2.2f, new Color(0.40f, 0.50f, 0.34f));
            var m = new Mesh { name = "Olive" }; m.SetVertices(v); m.SetColors(c); m.SetTriangles(t, 0); m.RecalculateNormals(); return m;
        }

        void Update()
        {
            if (houseMat == null) return;
            Draw(houseMesh, houses); Draw(treeMesh, trees);
        }
        void Draw(Mesh mesh, List<Matrix4x4> list)
        {
            if (list.Count == 0) return;
            var rp = new RenderParams(houseMat) { shadowCastingMode = AppSettings.Quality == Quality.High ? UnityEngine.Rendering.ShadowCastingMode.On : UnityEngine.Rendering.ShadowCastingMode.Off };
            for (int i = 0; i < list.Count; i += 1023) Graphics.RenderMeshInstanced(rp, mesh, 0, list, Mathf.Min(1023, list.Count - i), i);
        }

        // Yerin tipik ışığı: güneş açısı, rengi, sis
        static void ApplyLighting(string preset)
        {
            var sun = Object.FindFirstObjectByType<Light>();
            if (sun == null) { sun = new GameObject("Sun").AddComponent<Light>(); sun.type = LightType.Directional; sun.shadows = LightShadows.Soft; }
            Color col = new Color(1f, 0.96f, 0.88f); float elev = 45, az = 210, intensity = 1.2f; Color fog = new Color(0.72f, 0.82f, 0.9f);
            switch (preset)
            {
                case "afternoon": elev = 32; az = 240; col = new Color(1f, 0.9f, 0.76f); intensity = 1.15f; fog = new Color(0.8f, 0.82f, 0.85f); break;   // Mudanya öğleden sonra
                case "bright": elev = 60; az = 200; col = new Color(1f, 0.98f, 0.92f); intensity = 1.45f; fog = new Color(0.75f, 0.86f, 0.95f); break;    // Ege, parlak güneş
                case "mountain": elev = 28; az = 250; col = new Color(1f, 0.92f, 0.82f); intensity = 1.0f; fog = new Color(0.68f, 0.76f, 0.84f); break;  // Garda, dağ gölgesi
                case "tropical": elev = 55; az = 180; col = new Color(1f, 0.97f, 0.9f); intensity = 1.4f; fog = new Color(0.78f, 0.88f, 0.96f); break;
                case "grey": elev = 35; az = 200; col = new Color(0.9f, 0.93f, 0.97f); intensity = 0.9f; fog = new Color(0.7f, 0.74f, 0.78f); break;    // Hollanda baharı
            }
            sun.transform.rotation = Quaternion.Euler(elev, az, 0);
            sun.color = col; sun.intensity = intensity;
            RenderSettings.sun = sun;
            RenderSettings.fog = true; RenderSettings.fogMode = FogMode.Linear; RenderSettings.fogColor = fog;
            RenderSettings.fogStartDistance = 600; RenderSettings.fogEndDistance = 5500;
            var skyAsset = Resources.Load<Material>("Materials/Skybox");
            if (skyAsset != null)
            {
                var sky = new Material(skyAsset);
                sky.SetColor("_GroundColor", new Color(0.28f, 0.38f, 0.46f));   // ufuk altı: deniz mavisi-gri (kahverengi değil)
                RenderSettings.skybox = sky; DynamicGI.UpdateEnvironment();
            }
        }
    }
}
