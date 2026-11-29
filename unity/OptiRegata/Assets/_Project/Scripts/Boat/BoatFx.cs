// Tekne efektleri: pruvada su sıçraması (hıza ve dalgaya bağlı, yumuşak damlalar) ve Kelvin izi (WakeView).
// Partikül sayısı kaliteye bağlı.
using UnityEngine;

namespace OptiRegata
{
    public sealed class BoatFx
    {
        ParticleSystem spray;
        WakeView wake;
        float maxRate;

        public static BoatFx Attach(BoatParts p, string name, bool me)
        {
            var q = AppSettings.Quality;
            var fx = new BoatFx();
            if (q != Quality.Low || me)
            {
                var go = p.SprayPoint.gameObject;
                var ps = go.AddComponent<ParticleSystem>();
                ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
                var main = ps.main;
                main.startLifetime = new ParticleSystem.MinMaxCurve(0.35f, 0.7f);
                main.startSpeed = new ParticleSystem.MinMaxCurve(0.8f, 2.0f);
                main.startSize = new ParticleSystem.MinMaxCurve(0.05f, 0.14f);
                main.gravityModifier = 1.0f;
                main.simulationSpace = ParticleSystemSimulationSpace.World;
                main.maxParticles = q == Quality.High ? 120 : 50;
                main.startColor = new Color(0.92f, 0.97f, 1f, 0.8f);
                var em = ps.emission; em.rateOverTime = 0;
                var shape = ps.shape; shape.shapeType = ParticleSystemShapeType.Cone; shape.angle = 28; shape.radius = 0.12f;
                shape.rotation = new Vector3(-35, 0, 0);
                var size = ps.sizeOverLifetime; size.enabled = true; size.size = new ParticleSystem.MinMaxCurve(1, new AnimationCurve(new Keyframe(0, 0.6f), new Keyframe(1, 1.4f)));
                var col = ps.colorOverLifetime; col.enabled = true;
                var grad = new Gradient(); grad.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) }, new[] { new GradientAlphaKey(0.85f, 0), new GradientAlphaKey(0, 1) });
                col.color = grad;
                var mat = new Material(Resources.Load<Material>("Materials/Particles")) { mainTexture = FxTextures.SoftDot };
                go.GetComponent<ParticleSystemRenderer>().sharedMaterial = mat;
                ps.Play();
                fx.spray = ps;
                fx.maxRate = q == Quality.High ? 70 : 30;
            }
            fx.wake = WakeView.Create(name, Resources.Load<Material>("Materials/Wake"));
            return fx;
        }

        // bow: pruva noktası, fwd: yatay pruva yönü
        public void Tick(Vector3 bow, Vector3 fwd, float speed, float waveH)
        {
            float kn = speed / 0.514444f;
            if (spray != null)
            {
                var em = spray.emission;
                em.rateOverTime = Mathf.Clamp01((kn - 3f) / 3f) * maxRate * (0.3f + waveH);
            }
            wake.Push(bow, fwd, speed);
        }

        public void Destroy() { if (wake != null) Object.Destroy(wake.gameObject); }
    }
}
