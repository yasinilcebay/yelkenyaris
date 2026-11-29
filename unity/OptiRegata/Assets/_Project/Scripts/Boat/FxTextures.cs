// Efektler için kodla üretilen küçük dokular (dosya gerekmez).
using UnityEngine;

namespace OptiRegata
{
    public static class FxTextures
    {
        static Texture2D softDot, foam;

        // Yumuşak kenarlı damla (su sıçraması partikülleri kare görünmesin)
        public static Texture2D SoftDot
        {
            get
            {
                if (softDot != null) return softDot;
                const int N = 32; softDot = new Texture2D(N, N, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp, name = "SoftDot" };
                var px = new Color[N * N];
                for (int y = 0; y < N; y++) for (int x = 0; x < N; x++)
                    {
                        float dx = (x + 0.5f) / N * 2 - 1, dy = (y + 0.5f) / N * 2 - 1, r = Mathf.Sqrt(dx * dx + dy * dy);
                        float a = Mathf.Clamp01(1 - r); a = a * a * (3 - 2 * a);
                        px[y * N + x] = new Color(1, 1, 1, a);
                    }
                softDot.SetPixels(px); softDot.Apply(true);
                return softDot;
            }
        }

        // Köpük şeridi: u boyunca tekrar eden kabarcık deseni, v (genişlik) boyunca kenarlara doğru söner.
        public static Texture2D Foam
        {
            get
            {
                if (foam != null) return foam;
                const int W = 128, H = 32; foam = new Texture2D(W, H, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Repeat, name = "Foam" };
                var px = new Color[W * H];
                for (int y = 0; y < H; y++) for (int x = 0; x < W; x++)
                    {
                        float v = (y + 0.5f) / H, edge = Mathf.Sin(v * Mathf.PI); edge = Mathf.Pow(edge, 0.8f);
                        float n = Mathf.PerlinNoise(x * 0.11f, y * 0.35f) * 0.6f + Mathf.PerlinNoise(x * 0.37f + 9, y * 0.9f + 3) * 0.4f;
                        float bubbles = Mathf.Clamp01((n - 0.35f) * 2.2f);
                        px[y * W + x] = new Color(1, 1, 1, edge * (0.25f + 0.75f * bubbles));
                    }
                foam.SetPixels(px); foam.Apply(true);
                return foam;
            }
        }
    }
}
