// Tekne efektleri: pruvada su sıçraması (hıza ve dalgaya bağlı) ve kıçta iz. Partikül sayısı kaliteye bağlı.
using UnityEngine;

namespace OptiRegata
{
    public sealed class BoatFx
    {
        ParticleSystem spray;
        TrailRenderer wake;
        float maxRate;

        public static BoatFx Attach(BoatParts p, bool me)
        {
            var q = AppSettings.Quality;
            var fx = new BoatFx();
            if (q != Quality.Low || me)
            {
                var go = p.SprayPoint.gameObject;
                var ps = go.AddComponent<ParticleSystem>();
                ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
                var main = ps.main;
                main.startLifetime = 0.7f; main.startSpeed = new ParticleSystem.MinMaxCurve(1.2f, 2.6f);
                main.startSize = new ParticleSystem.MinMaxCurve(0.08f, 0.22f); main.gravityModifier = 0.8f;
                main.simulationSpace = ParticleSystemSimulationSpace.World;
                main.maxParticles = q == Quality.High ? 160 : 60;
                main.startColor = new Color(1, 1, 1, 0.85f);
                var em = ps.emission; em.rateOverTime = 0;
                var shape = ps.shape; shape.shapeType = ParticleSystemShapeType.Cone; shape.angle = 35; shape.radius = 0.15f;
                shape.rotation = new Vector3(-50, 0, 0);
                var col = ps.colorOverLifetime; col.enabled = true;
                var grad = new Gradient(); grad.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) }, new[] { new GradientAlphaKey(0.9f, 0), new GradientAlphaKey(0, 1) });
                col.color = grad;
                go.GetComponent<ParticleSystemRenderer>().sharedMaterial = Resources.Load<Material>("Materials/Particles");
                ps.Play();
                fx.spray = ps;
                fx.maxRate = q == Quality.High ? 90 : 40;
            }
            var w = p.WakePoint.gameObject.AddComponent<TrailRenderer>();
            w.sharedMaterial = Resources.Load<Material>("Materials/Wake");
            w.time = q == Quality.Low ? 2.5f : 5f; w.minVertexDistance = 0.6f;
            w.widthCurve = new AnimationCurve(new Keyframe(0, 0.9f), new Keyframe(1, 2.6f));
            var wg = new Gradient(); wg.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) }, new[] { new GradientAlphaKey(0.55f, 0), new GradientAlphaKey(0, 1) });
            w.colorGradient = wg;
            w.alignment = LineAlignment.TransformZ;
            p.WakePoint.localRotation = Quaternion.Euler(90, 0, 0);   // iz su yüzeyine yatık
            w.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            fx.wake = w;
            return fx;
        }

        public void Tick(float speed, float waveH, float dt)
        {
            float kn = speed / 0.514444f;
            if (spray != null)
            {
                var em = spray.emission;
                em.rateOverTime = Mathf.Clamp01((kn - 2.5f) / 3.5f) * maxRate * (0.4f + waveH);
            }
            if (wake != null) wake.emitting = kn > 0.6f;
        }
    }
}
