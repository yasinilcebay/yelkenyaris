// Kamera (Cinemachine 3): takip (teknenin arkası ve üstü, rüzgâr yönünü de gösterecek şekilde),
// üstten taktik görünüm, serbest izleme. Kameralar arası geçişi Cinemachine yumuşatır.
// Her kamera kendi "çapa" (anchor) nesnesine kilitlidir; çapaları bu betik konumlandırır.
using Unity.Cinemachine;
using UnityEngine;
using UnityEngine.InputSystem;

namespace OptiRegata
{
    public enum CamMode { Follow = 0, Tactical = 1, Free = 2 }

    public sealed class CameraRig : MonoBehaviour
    {
        public Transform Target;          // kendi teknen (yoksa parkur merkezi)
        public Vector3 CourseCenter;
        public float WindDir;             // derece (geldiği yön)
        public CamMode Mode { get; private set; }

        Camera cam;
        readonly Transform[] anchors = new Transform[3];
        readonly CinemachineCamera[] vcams = new CinemachineCamera[3];
        float zoom = 1, freeYaw = 30, freePitch = 35, freeDist = 160, pinchStart;
        Vector3 freeCenter;
        Vector2 lastMouse;

        public static CameraRig Create()
        {
            var go = new GameObject("CameraRig");
            var rig = go.AddComponent<CameraRig>();
            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            rig.cam = camGo.AddComponent<Camera>();
            rig.cam.nearClipPlane = 0.2f; rig.cam.farClipPlane = 6000;
            camGo.AddComponent<AudioListener>();
            var brain = camGo.AddComponent<CinemachineBrain>();
            brain.DefaultBlend = new CinemachineBlendDefinition(CinemachineBlendDefinition.Styles.EaseInOut, 0.8f);
            string[] names = { "Takip", "Taktik", "Serbest" };
            for (int i = 0; i < 3; i++)
            {
                rig.anchors[i] = new GameObject("Anchor " + names[i]).transform;
                rig.anchors[i].SetParent(go.transform, false);
                var vgo = new GameObject("CM " + names[i]);
                vgo.transform.SetParent(go.transform, false);
                var vc = vgo.AddComponent<CinemachineCamera>();
                vc.Follow = rig.anchors[i];
                vc.Lens = LensSettings.Default;
                vc.Lens.FieldOfView = i == 1 ? 50 : 55;
                vc.Lens.NearClipPlane = 0.2f; vc.Lens.FarClipPlane = 6000;
                vgo.AddComponent<CinemachineHardLockToTarget>();
                vgo.AddComponent<CinemachineRotateWithFollowTarget>();
                rig.vcams[i] = vc;
            }
            rig.SetMode(CamMode.Follow);
            return rig;
        }

        public void Cycle() { SetMode((CamMode)(((int)Mode + 1) % 3)); }
        public void ZoomBy(float k) { zoom = Mathf.Clamp(zoom * k, 0.35f, 3f); }
        public void SetMode(CamMode m)
        {
            if (m == CamMode.Free) { freeCenter = Target != null ? Target.position : CourseCenter; }
            Mode = m;
            for (int i = 0; i < 3; i++) vcams[i].gameObject.SetActive(i == (int)m);
        }
        public static string ModeName(CamMode m) { return m == CamMode.Follow ? "Takip" : m == CamMode.Tactical ? "Taktik" : "Serbest"; }

        void Update()
        {
            // yakınlaştırma: fare tekerleği ve iki parmak
            var mouse = Mouse.current;
            if (mouse != null)
            {
                float s = mouse.scroll.ReadValue().y;
                if (Mathf.Abs(s) > 0.01f) zoom = Mathf.Clamp(zoom * Mathf.Exp(-s * 0.0015f), 0.35f, 3f);
                if (Mode == CamMode.Free && mouse.rightButton.isPressed)
                {
                    var d = mouse.position.ReadValue() - lastMouse;
                    freeYaw += d.x * 0.25f; freePitch = Mathf.Clamp(freePitch - d.y * 0.2f, 8, 85);
                }
                lastMouse = mouse.position.ReadValue();
            }
            var ts = Touchscreen.current;
            if (ts != null)
            {
                int n = 0; Vector2 a = default, b = default;
                foreach (var t in ts.touches) if (t.press.isPressed) { if (n == 0) a = t.position.ReadValue(); else if (n == 1) b = t.position.ReadValue(); n++; }
                if (n == 2)
                {
                    float d = Vector2.Distance(a, b);
                    if (pinchStart <= 0) pinchStart = d;
                    else { zoom = Mathf.Clamp(zoom * pinchStart / Mathf.Max(1, d), 0.35f, 3f); pinchStart = d; }
                }
                else pinchStart = 0;
            }
            var kb = Keyboard.current;
            if (kb != null)
            {
                if (kb.equalsKey.isPressed || kb.numpadPlusKey.isPressed) zoom = Mathf.Clamp(zoom * (1 - Time.deltaTime), 0.35f, 3f);
                if (kb.minusKey.isPressed || kb.numpadMinusKey.isPressed) zoom = Mathf.Clamp(zoom * (1 + Time.deltaTime), 0.35f, 3f);
                if (Mode == CamMode.Free)
                {
                    float sp = 40 * zoom * Time.deltaTime;
                    var f = Quaternion.Euler(0, freeYaw, 0);
                    if (kb.iKey.isPressed) freeCenter += f * Vector3.forward * sp;
                    if (kb.kKey.isPressed) freeCenter -= f * Vector3.forward * sp;
                    if (kb.jKey.isPressed) freeCenter -= f * Vector3.right * sp;
                    if (kb.lKey.isPressed) freeCenter += f * Vector3.right * sp;
                }
            }
        }

        void LateUpdate()
        {
            Vector3 focus = Target != null ? Target.position : CourseCenter;
            float sway = 0, swayRoll = 0;
            if (AppSettings.CameraSway && WaterSurface.Instance != null)
            {
                float h = WaterSurface.Instance.HeightAt(focus.x, focus.z);
                sway = h * 0.5f; swayRoll = Mathf.Sin(Time.time * 0.9f) * WaterSurface.Instance.Model.Height.ToFloat() * 1.2f;
            }
            // Takip: tekne pruvasıyla rüzgâr yönü arası bir açıdan, arkadan ve yukarıdan
            float hdg = Target != null ? Target.eulerAngles.y : WindDir + 180;
            float windTo = WindDir + 180;
            float yaw = Mathf.LerpAngle(hdg, windTo, 0.25f);
            var rot = Quaternion.Euler(22, yaw, swayRoll);
            float dist = 18 * zoom;
            anchors[0].position = focus - rot * Vector3.forward * dist + Vector3.up * (2 + sway);
            anchors[0].rotation = Quaternion.LookRotation(focus + Vector3.up * 1.5f - anchors[0].position) * Quaternion.Euler(0, 0, swayRoll);
            // Taktik: tepeden, rüzgâr ekranın üstünden gelecek şekilde
            anchors[1].position = focus + Vector3.up * (140 * zoom);
            anchors[1].rotation = Quaternion.Euler(90, WindDir + 180, 0);
            // Serbest
            var frot = Quaternion.Euler(freePitch, freeYaw, 0);
            anchors[2].position = freeCenter - frot * Vector3.forward * (freeDist * zoom);
            anchors[2].rotation = frot;
        }
    }

    static class FloatExt { public static float ToFloat(this double d) { return (float)d; } }
}
