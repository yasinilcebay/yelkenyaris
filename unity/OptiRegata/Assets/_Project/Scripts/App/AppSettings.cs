using UnityEngine;

namespace OptiRegata
{
    public enum Quality { Low = 0, Medium = 1, High = 2 }

    // Oyuncu ayarları (PlayerPrefs'te saklanır).
    public static class AppSettings
    {
        public const string KeyServer = "opti.server", KeyName = "opti.name", KeyQuality = "opti.quality",
            KeyVolume = "opti.volume", KeyCamSway = "opti.camSway", KeyTokenPrefix = "opti.token.";

        public static event System.Action Changed;

        public static Quality Quality
        {
            get { return (Quality)PlayerPrefs.GetInt(KeyQuality, DefaultQuality()); }
            set { PlayerPrefs.SetInt(KeyQuality, (int)value); PlayerPrefs.Save(); Apply(); Changed?.Invoke(); }
        }
        public static float Volume
        {
            get { return PlayerPrefs.GetFloat(KeyVolume, 0.8f); }
            set { PlayerPrefs.SetFloat(KeyVolume, Mathf.Clamp01(value)); PlayerPrefs.Save(); AudioListener.volume = Volume; Changed?.Invoke(); }
        }
        public static bool CameraSway
        {
            get { return PlayerPrefs.GetInt(KeyCamSway, 1) == 1; }
            set { PlayerPrefs.SetInt(KeyCamSway, value ? 1 : 0); PlayerPrefs.Save(); Changed?.Invoke(); }
        }
        public static string PlayerName
        {
            get { return PlayerPrefs.GetString(KeyName, ""); }
            set { PlayerPrefs.SetString(KeyName, value ?? ""); PlayerPrefs.Save(); }
        }
        public static string TokenFor(string code) { return PlayerPrefs.GetString(KeyTokenPrefix + code, null); }
        public static void SaveToken(string code, string token) { PlayerPrefs.SetString(KeyTokenPrefix + code, token); PlayerPrefs.Save(); }

        static int DefaultQuality()
        {
#if UNITY_ANDROID || UNITY_IOS
            return (int)Quality.Low;
#elif UNITY_WEBGL
            return Application.isMobilePlatform ? (int)Quality.Low : (int)Quality.Medium;
#else
            return (int)Quality.High;
#endif
        }

        // Kaliteye bağlı genel ayarlar. Su, partikül ve arazi kendi kalitesini ayrıca okur.
        public static void Apply()
        {
            var q = Quality;
            Application.targetFrameRate = q == Quality.Low ? 30 : 60;
            QualitySettings.shadows = q == Quality.High ? ShadowQuality.All : q == Quality.Medium ? ShadowQuality.HardOnly : ShadowQuality.Disable;
            QualitySettings.shadowDistance = q == Quality.High ? 120 : 60;
            QualitySettings.antiAliasing = q == Quality.High ? 4 : q == Quality.Medium ? 2 : 0;
            QualitySettings.lodBias = q == Quality.High ? 1.5f : 1f;
            AudioListener.volume = Volume;
        }

        public static string QualityName(Quality q) { return q == Quality.Low ? "Düşük" : q == Quality.Medium ? "Orta" : "Yüksek"; }
    }
}
