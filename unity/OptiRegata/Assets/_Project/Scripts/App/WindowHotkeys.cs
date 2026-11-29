// Her sahnede geçerli kısayollar: F11 ya da Alt+Enter tam ekran / pencere.
using UnityEngine;
using UnityEngine.InputSystem;

namespace OptiRegata
{
    public sealed class WindowHotkeys : MonoBehaviour
    {
        void Update()
        {
            var kb = Keyboard.current; if (kb == null || !AppWindow.CanToggleFullscreen) return;
            bool alt = kb.leftAltKey.isPressed || kb.rightAltKey.isPressed;
            if (kb.f11Key.wasPressedThisFrame || (alt && kb.enterKey.wasPressedThisFrame)) AppWindow.ToggleFullscreen();
        }
    }
}
