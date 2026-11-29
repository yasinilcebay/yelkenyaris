// Deniz yüzeyi: kamerayı izleyen sonlu ızgara (merkezde sık, uzakta seyrek) ve shader'a dalga, rüzgâr, puf verisi.
// Tekneler aynı WaveModel ile suyun üstünde sallanır (Instance.HeightAt).
using OptiRegata.Core;
using UnityEngine;

namespace OptiRegata
{
    [RequireComponent(typeof(MeshFilter), typeof(MeshRenderer))]
    public sealed class WaterSurface : MonoBehaviour
    {
        public static WaterSurface Instance { get; private set; }

        public readonly WaveModel Model = new WaveModel();
        public float GameTime { get; private set; }
        public Transform Follow;
        public float Radius = 1500;

        Mesh mesh;
        int gridN;
        float windStrength;
        readonly Vector4[] waveA = new Vector4[4], waveB = new Vector4[4], puffs = new Vector4[16];

        static readonly int IdA = Shader.PropertyToID("_OptiWaveA"), IdB = Shader.PropertyToID("_OptiWaveB"), IdCount = Shader.PropertyToID("_OptiWaveCount"),
            IdTime = Shader.PropertyToID("_OptiTime"), IdWind = Shader.PropertyToID("_OptiWind"), IdWindDir = Shader.PropertyToID("_OptiWindDir"),
            IdPuffs = Shader.PropertyToID("_OptiPuffs"), IdPuffCount = Shader.PropertyToID("_OptiPuffCount"),
            IdShoreRect = Shader.PropertyToID("_OptiShoreRect"), IdShoreTex = Shader.PropertyToID("_OptiShoreTex");

        public static WaterSurface Create(Transform follow)
        {
            var go = new GameObject("Water");
            // MeshFilter/MeshRenderer önce eklenmeli: WaterSurface.Awake ızgarayı hemen MeshFilter'a yazar.
            go.AddComponent<MeshFilter>();
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = Resources.Load<Material>("Materials/Water");
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            var w = go.AddComponent<WaterSurface>();
            w.Follow = follow;
            return w;
        }

        void Awake()
        {
            Instance = this;
            Shader.SetGlobalTexture(IdShoreTex, Texture2D.blackTexture);
            Shader.SetGlobalVector(IdShoreRect, new Vector4(0, 0, 0, 0));
            AppSettings.Changed += Rebuild;
            Rebuild();
        }
        void OnDestroy() { AppSettings.Changed -= Rebuild; if (Instance == this) Instance = null; }

        void Rebuild()
        {
            var q = AppSettings.Quality;
            int n = q == Quality.Low ? 64 : q == Quality.Medium ? 112 : 176;
            if (mesh != null && n == gridN) return;
            gridN = n;
            mesh = BuildGrid(n, Radius);
            GetComponent<MeshFilter>().sharedMesh = mesh;
            Shader.SetGlobalFloat(IdCount, q == Quality.Low ? 2 : 4);
        }

        // Kareköklü dağılım: merkezde ~0,3 m, kenarda seyrek.
        static Mesh BuildGrid(int n, float radius)
        {
            var verts = new Vector3[(n + 1) * (n + 1)];
            for (int z = 0; z <= n; z++)
                for (int x = 0; x <= n; x++)
                {
                    float u = x / (float)n * 2 - 1, v = z / (float)n * 2 - 1;
                    verts[z * (n + 1) + x] = new Vector3(Mathf.Sign(u) * u * u * radius, 0, Mathf.Sign(v) * v * v * radius);
                }
            var tris = new int[n * n * 6];
            int t = 0;
            for (int z = 0; z < n; z++)
                for (int x = 0; x < n; x++)
                {
                    int i = z * (n + 1) + x;
                    tris[t++] = i; tris[t++] = i + n + 1; tris[t++] = i + 1;
                    tris[t++] = i + 1; tris[t++] = i + n + 1; tris[t++] = i + n + 2;
                }
            var m = new Mesh { name = "WaterGrid" };
            if (verts.Length > 65000) m.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            m.vertices = verts; m.triangles = tris;
            m.bounds = new Bounds(Vector3.zero, new Vector3(radius * 2, 40, radius * 2));
            return m;
        }

        // Kıyıya yakınlık dokusu (VenueLoader üretir): R = 1 kıyıda, 0 açıkta.
        public void SetShore(Texture2D tex, float x0, float z0, float width, float depth)
        {
            Shader.SetGlobalTexture(IdShoreTex, tex);
            Shader.SetGlobalVector(IdShoreRect, new Vector4(x0, z0, 1f / width, 1f / depth));
        }

        // Her karede RaceScene çağırır: dalga ve rüzgâr ayarları + pufların konumu.
        public void SetConditions(double waveH, double waveFrom, double tws, double windFrom)
        {
            if (System.Math.Abs(Model.Height - waveH) > 0.005 || System.Math.Abs(Geo.Norm180(Model.From - waveFrom)) > 0.5) Model.Set(waveH, waveFrom);
            windStrength = Mathf.Clamp01((float)tws / 20f);
            double wx, wz; Geo.BvecUnity(windFrom + 180, out wx, out wz);
            Shader.SetGlobalVector(IdWindDir, new Vector4((float)wx, (float)wz, 0, 0));
        }
        public void SetPuffs(Puff[] list)
        {
            int n = 0;
            if (list != null)
                for (int i = 0; i < list.Length && n < 16; i++)
                {
                    float ux, uz; Geo.ToUnity(list[i].X, list[i].Y, out ux, out uz);
                    puffs[n++] = new Vector4(ux, uz, (float)list[i].R, (float)(list[i].S * list[i].F));
                }
            Shader.SetGlobalVectorArray(IdPuffs, puffs);
            Shader.SetGlobalFloat(IdPuffCount, n);
        }
        public void SetTime(float gameTime) { GameTime = gameTime; }

        public float HeightAt(float x, float z, out Vector3 normal)
        {
            double nx, ny, nz;
            double h = Model.HeightAndNormal(x, z, GameTime, out nx, out ny, out nz);
            normal = new Vector3((float)nx, (float)ny, (float)nz);
            return (float)h;
        }
        public float HeightAt(float x, float z) { Vector3 n; return HeightAt(x, z, out n); }

        void LateUpdate()
        {
            if (Follow != null)
            {
                float step = Radius / (gridN * gridN) * 4;   // en küçük hücreye kilitle (yüzme etkisini azaltır)
                var p = Follow.position;
                transform.position = new Vector3(Mathf.Round(p.x / step) * step, 0, Mathf.Round(p.z / step) * step);
            }
            for (int i = 0; i < 4; i++)
            {
                var c = Model.C[i];
                waveA[i] = new Vector4((float)c.DirX, (float)c.DirZ, (float)c.K, (float)c.Omega);
                waveB[i] = new Vector4((float)c.Amp, (float)c.Q, (float)c.Phase, 0);
            }
            Shader.SetGlobalVectorArray(IdA, waveA);
            Shader.SetGlobalVectorArray(IdB, waveB);
            Shader.SetGlobalFloat(IdTime, GameTime);
            Shader.SetGlobalFloat(IdWind, windStrength);
        }
    }
}
