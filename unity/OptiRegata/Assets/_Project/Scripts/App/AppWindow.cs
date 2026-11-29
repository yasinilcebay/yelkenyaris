// Pencere: tam ekran / pencere geçişi ve uygulamadan çıkış.
using UnityEngine;

namespace OptiRegata
{
    public static class AppWindow
    {
        // Tarayıcıda (WebGL) ve telefonda "çık" düğmesi gösterilmez.
        public static bool CanQuit
        {
            get
            {
#if UNITY_WEBGL || UNITY_IOS
                return false;
#else
                return true;
#endif
            }
        }
        public static bool CanToggleFullscreen { get { return !Application.isMobilePlatform; } }
        public static bool IsFullscreen { get { return Screen.fullScreenMode != FullScreenMode.Windowed; } }
        public static string FullscreenLabel { get { return IsFullscreen ? "Pencere moduna geç" : "Tam ekran"; } }

        public static void ToggleFullscreen()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            Screen.fullScreen = !Screen.fullScreen;   // tarayıcı tam ekranı (düğmeye tıklayınca çalışır)
#else
            if (IsFullscreen) Screen.SetResolution(Mathf.Min(1280, Display.main.systemWidth), Mathf.Min(720, Display.main.systemHeight), FullScreenMode.Windowed);
            else Screen.SetResolution(Display.main.systemWidth, Display.main.systemHeight, FullScreenMode.FullScreenWindow);
#endif
        }

        public static void Quit()
        {
            if (RoomSession.Instance != null && RoomSession.Instance.HasRoom) RoomSession.Instance.Leave();
#if UNITY_EDITOR
            UnityEditor.EditorApplication.isPlaying = false;
#else
            Application.Quit();
#endif
        }
    }
}
