// Kontroller (Unity Input System): klavye, gamepad, dokunmatik.
// Klavye: ←/→ ya da A/D dümen, Boşluk/W tack ya da kavança, C ceza dönüşü, X protesto, V kamera.
// Telefon: ekranın sol ve sağ yarısına basılı tutma dümen; ortadaki büyük düğme tack/kavança (RaceHud).
// Gamepad: sol çubuk / d-pad dümen, A tack, B ceza, Y protesto, sağ omuz kamera.
using UnityEngine;
using UnityEngine.InputSystem;

namespace OptiRegata
{
    public sealed class BoatInput : MonoBehaviour
    {
        public static int Rudder { get; private set; }
        public static bool TouchActive { get; private set; }

        public System.Action OnTurn, OnPenalty, OnProtest, OnCamera;
        public System.Func<Vector2, bool> IsOverUi;   // dokunma bir arayüz düğmesinin üstündeyse dümen sayılmaz

        void OnDisable() { Rudder = 0; }

        void Update()
        {
            int rud = 0;
            var kb = Keyboard.current;
            if (kb != null)
            {
                if (kb.leftArrowKey.isPressed || kb.aKey.isPressed) rud -= 1;
                if (kb.rightArrowKey.isPressed || kb.dKey.isPressed) rud += 1;
                if (kb.spaceKey.wasPressedThisFrame || kb.wKey.wasPressedThisFrame || kb.upArrowKey.wasPressedThisFrame) OnTurn?.Invoke();
                if (kb.cKey.wasPressedThisFrame) OnPenalty?.Invoke();
                if (kb.xKey.wasPressedThisFrame) OnProtest?.Invoke();
                if (kb.vKey.wasPressedThisFrame) OnCamera?.Invoke();
            }
            var gp = Gamepad.current;
            if (gp != null)
            {
                float x = gp.leftStick.ReadValue().x + gp.dpad.ReadValue().x;
                if (x < -0.35f) rud -= 1; else if (x > 0.35f) rud += 1;
                if (gp.buttonSouth.wasPressedThisFrame) OnTurn?.Invoke();
                if (gp.buttonEast.wasPressedThisFrame) OnPenalty?.Invoke();
                if (gp.buttonNorth.wasPressedThisFrame) OnProtest?.Invoke();
                if (gp.rightShoulder.wasPressedThisFrame) OnCamera?.Invoke();
            }
            var ts = Touchscreen.current;
            TouchActive = ts != null;
            if (ts != null)
            {
                foreach (var t in ts.touches)
                {
                    if (!t.press.isPressed) continue;
                    var pos = t.position.ReadValue();
                    if (IsOverUi != null && IsOverUi(pos)) continue;
                    float fx = pos.x / Screen.width;
                    if (fx < 0.4f) rud -= 1; else if (fx > 0.6f) rud += 1;
                }
            }
            Rudder = Mathf.Clamp(rud, -1, 1);
        }
    }
}
