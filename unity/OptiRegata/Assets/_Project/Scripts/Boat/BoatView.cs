// Bir teknenin görünümü: snapshot'lar arasında 100 ms geriden ara değer, sunucudan gelen yatma (heel),
// dalgada inip kalkma ve baş-kıç vurma, yelken trimi, tack/kavançada bum geçişi, çırpma, denizci.
using OptiRegata.Core;
using UnityEngine;

namespace OptiRegata
{
    public sealed class BoatView : MonoBehaviour
    {
        public int Id;
        public bool IsMe;
        public BoatMeta Meta;
        public BoatParts Parts;
        public BoatState State;      // son çizilen durum (HUD ve kamera okur)
        public bool HasState;
        public Vector3 Velocity;

        readonly VisualPredictor predictor = new VisualPredictor();
        float boomAngle, heel, sailorX = -0.3f, hike, lastX, lastZ;
        BoatFx fx;
        string labelBase;

        public static BoatView Create(BoatMeta meta, bool me)
        {
            var color = me ? new Color(1f, 0.82f, 0.25f) : Ui.Hex(meta.Color, new Color(1f, 0.42f, 0.1f));
            var parts = BoatBuilder.Build(meta.Name, color, meta.SailNo, me);
            var v = parts.Root.gameObject.AddComponent<BoatView>();
            v.Id = meta.Id; v.IsMe = me; v.Meta = meta; v.Parts = parts;
            v.labelBase = meta.Name + (me ? " (sen)" : "");
            v.fx = BoatFx.Attach(parts, me);
            return v;
        }

        void Update()
        {
            var s = RoomSession.Instance; if (s == null) return;
            double now = Time.realtimeSinceStartupAsDouble;
            BoatState st;
            if (!s.Buffer.TrySample(Id, now, out st)) return;
            State = st; HasState = true;
            float dt = Mathf.Max(1e-4f, Time.deltaTime);

            double hdg = st.Hdg;
            if (IsMe && !st.IsFinished && !st.IsAutopilot) hdg = predictor.Apply(st.Hdg, BoatInput.Rudder, st.Spd, st.AutoKind != 0, dt);

            float ux, uz; Geo.ToUnity(st.X, st.Y, out ux, out uz);
            Velocity = new Vector3((ux - lastX) / dt, 0, (uz - lastZ) / dt); lastX = ux; lastZ = uz;

            // dalga: merkez yüksekliği, baş-kıç ve iki borda farkından eğim
            var water = WaterSurface.Instance;
            float y = 0, pitch = 0, roll = 0;
            if (water != null)
            {
                double fx_, fz_; Geo.BvecUnity(hdg, out fx_, out fz_);
                Vector3 f = new Vector3((float)fx_, 0, (float)fz_), r = new Vector3(f.z, 0, -f.x);
                y = water.HeightAt(ux, uz);
                float hb = water.HeightAt(ux + f.x * 1.1f, uz + f.z * 1.1f), hs = water.HeightAt(ux - f.x * 1.1f, uz - f.z * 1.1f);
                float hp = water.HeightAt(ux - r.x * 0.55f, uz - r.z * 0.55f), hsb = water.HeightAt(ux + r.x * 0.55f, uz + r.z * 0.55f);
                pitch = -Mathf.Atan2(hb - hs, 2.2f) * Mathf.Rad2Deg;
                roll = Mathf.Atan2(hsb - hp, 1.1f) * Mathf.Rad2Deg * 0.7f;
            }
            heel = Mathf.Lerp(heel, (float)st.Heel, 1 - Mathf.Exp(-dt * 4));
            transform.position = new Vector3(ux, y, uz);
            transform.rotation = Quaternion.Euler(0, (float)hdg, 0);
            Parts.Heel.localRotation = Quaternion.Euler(pitch, 0, -heel + roll);

            // yelken: bum rüzgâraltına, açı TWA'ya göre (2D oyundaki trim)
            float twa = (float)st.Twa, side = twa >= 0 ? 1 : -1;
            float sa = Mathf.Clamp((Mathf.Abs(twa) - 10) * 0.55f, 4, 86);
            float target = -side * sa;
            float rate = st.AutoKind == 2 ? 260 : 140;   // kavançada bum hızlı geçer
            boomAngle = Mathf.MoveTowardsAngle(boomAngle, target, rate * dt);
            Parts.BoomPivot.localRotation = Quaternion.Euler(0, boomAngle, 0);
            bool luff = Mathf.Abs(twa) < 37;
            float flap = luff ? 1 : Mathf.Clamp01((40 - Mathf.Abs(twa)) / 6f);
            float depth = luff ? 0.04f : 0.17f + 0.04f * Mathf.Clamp01((float)st.Ws / 15f);
            BoatBuilder.ShapeSail(Parts, side, depth, flap, Time.time, Id);
            Parts.Tiller.localRotation = Quaternion.Euler(0, (float)st.Rud * 25, 0);

            // denizci: rüzgârüstü bordada; sert rüzgârda dışarı yatar; tack'te karşıya geçer
            float targetHike = Mathf.Clamp01(((float)st.Ws - 7) / 9f) * (Mathf.Abs(twa) < 120 ? 1 : 0.25f) * (luff ? 0.2f : 1);
            hike = Mathf.Lerp(hike, targetHike, 1 - Mathf.Exp(-dt * 2));
            float targetX = -side * (0.3f + hike * 0.18f);
            sailorX = Mathf.MoveTowards(sailorX, targetX, dt * 1.6f);
            Parts.Sailor.localPosition = new Vector3(sailorX, 0.2f, -0.45f);
            Parts.SailorTorso.localRotation = Quaternion.Euler(0, 0, Mathf.Sign(sailorX) * hike * 38f);

            // etiket: kameraya dönük, durum bilgisi
            var cam = Camera.main;
            if (cam != null)
            {
                Parts.Label.transform.rotation = Quaternion.LookRotation(Parts.Label.transform.position - cam.transform.position);
                float d = Vector3.Distance(cam.transform.position, transform.position);
                Parts.Label.characterSize = Mathf.Clamp(d * 0.0035f, 0.03f, 0.6f);
                Parts.Label.gameObject.SetActive(IsMe || Meta.Human || d < 120);
            }
            string extra = st.IsAutopilot ? " (bağlantı yok)" : st.InPenaltyTurn ? " · ceza dönüşü" : st.OwesPenalty ? " · ceza borçlu" : st.IsOcs ? " · erken çıkış" : st.IsDsq ? " · DSQ" : "";
            Parts.Label.text = labelBase + extra;

            fx.Tick((float)st.Spd, water != null ? (float)water.Model.Height : 0, dt);
        }
    }
}
