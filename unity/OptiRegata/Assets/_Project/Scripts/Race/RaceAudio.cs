// Sesler kodla üretilir (dosya gerekmez, WebGL boyutu küçük kalır): start kornası ve düdük, rüzgâr, dalga, yelken çırpması.
// Start sinyalleri geri sayıma göre: sayım başında uzun korna, 60 ve 30 sn'de kısa korna, son 5 sn bip, startta uzun korna.
using UnityEngine;

namespace OptiRegata
{
    public sealed class RaceAudio : MonoBehaviour
    {
        AudioSource wind, waves, luff, oneShot;
        AudioClip hornLong, hornShort, beep;
        double lastLeft = double.MaxValue;

        public static RaceAudio Create(Transform parent)
        {
            var a = new GameObject("Audio").AddComponent<RaceAudio>();
            a.transform.SetParent(parent, false);
            a.Init();
            return a;
        }

        void Init()
        {
            const int sr = 22050;
            wind = Loop("Wind", Noise(sr, 4, 0.06f, sr), 0);
            waves = Loop("Waves", Noise(sr, 5, 0.02f, sr, true), 0);
            luff = Loop("Luff", Flap(sr), 0);
            oneShot = gameObject.AddComponent<AudioSource>(); oneShot.spatialBlend = 0;
            hornLong = Tone(sr, 1.6f, 233, 0.5f); hornShort = Tone(sr, 0.5f, 233, 0.5f); beep = Tone(sr, 0.12f, 880, 0.35f);
        }

        AudioSource Loop(string name, AudioClip clip, float vol)
        {
            var s = gameObject.AddComponent<AudioSource>();
            s.clip = clip; s.loop = true; s.volume = vol; s.spatialBlend = 0; s.Play();
            return s;
        }

        // Rüzgâr/dalga uğultusu: alçak geçiren süzgeçli beyaz gürültü (dalga için yavaş genlik dalgalanması)
        static AudioClip Noise(int sr, float seconds, float smooth, int seed, bool swell = false)
        {
            int n = (int)(sr * seconds); var data = new float[n];
            var rng = new System.Random(seed); float y = 0;
            for (int i = 0; i < n; i++)
            {
                y += (float)(rng.NextDouble() * 2 - 1 - y) * smooth;
                float env = swell ? 0.55f + 0.45f * Mathf.Sin(i / (float)n * Mathf.PI * 2 * 2) : 1;
                data[i] = y * 3f * env;
            }
            // döngü sınırında tık olmasın
            for (int i = 0; i < 200; i++) { float k = i / 200f; data[i] *= k; data[n - 1 - i] *= k; }
            var c = AudioClip.Create(swell ? "waves" : "wind", n, 1, sr, false); c.SetData(data, 0); return c;
        }
        static AudioClip Flap(int sr)
        {
            int n = sr; var data = new float[n]; var rng = new System.Random(7);
            for (int i = 0; i < n; i++)
            {
                float t = i / (float)sr, burst = Mathf.Pow(Mathf.Max(0, Mathf.Sin(t * Mathf.PI * 2 * 7)), 8);
                data[i] = (float)(rng.NextDouble() * 2 - 1) * burst * 0.5f;
            }
            var c = AudioClip.Create("luff", n, 1, sr, false); c.SetData(data, 0); return c;
        }
        static AudioClip Tone(int sr, float seconds, float freq, float vol)
        {
            int n = (int)(sr * seconds); var data = new float[n];
            for (int i = 0; i < n; i++)
            {
                float t = i / (float)sr, env = Mathf.Min(1, t * 30) * Mathf.Min(1, (seconds - t) * 12);
                data[i] = (Mathf.Sin(2 * Mathf.PI * freq * t) * 0.6f + Mathf.Sin(2 * Mathf.PI * freq * 2.01f * t) * 0.3f + Mathf.Sin(2 * Mathf.PI * freq * 3.02f * t) * 0.1f) * env * vol;
            }
            var c = AudioClip.Create("tone", n, 1, sr, false); c.SetData(data, 0); return c;
        }

        public void PlayHorn(bool longHorn) { oneShot.PlayOneShot(longHorn ? hornLong : hornShort); }
        public void PlayBeep() { oneShot.PlayOneShot(beep); }

        // Her karede: geri sayım sinyalleri ve ortam sesleri.
        public void Tick(double secondsToGun, bool pre, float tws, float waveH, float spd, bool luffing)
        {
            if (pre && !double.IsInfinity(secondsToGun))
            {
                double left = secondsToGun;
                foreach (var mark in new[] { 60.0, 30.0 }) if (lastLeft > mark && left <= mark) PlayHorn(false);
                for (int s = 5; s >= 1; s--) if (lastLeft > s && left <= s) PlayBeep();
                lastLeft = left;
            }
            else lastLeft = double.MaxValue;
            float k = 1 - Mathf.Exp(-Time.deltaTime * 2);
            wind.volume = Mathf.Lerp(wind.volume, Mathf.Clamp01(tws / 22f) * 0.55f, k);
            wind.pitch = 0.8f + Mathf.Clamp01(tws / 22f) * 0.5f;
            waves.volume = Mathf.Lerp(waves.volume, Mathf.Clamp01(0.15f + waveH * 0.5f + spd * 0.05f) * 0.5f, k);
            luff.volume = Mathf.Lerp(luff.volume, luffing ? 0.45f : 0, k * 3);
        }
    }
}
