using UnityEngine;

namespace OptiRegata
{
    // Sunucu adresleri. Asset: Assets/_Project/Resources/GameConfig.asset (OptiRegata/Projeyi kur menüsü oluşturur).
    [CreateAssetMenu(menuName = "OptiRegata/Game Config", fileName = "GameConfig")]
    public sealed class GameConfig : ScriptableObject
    {
        [Tooltip("Yayındaki oyun sunucusu (Android ve masaüstü derlemeleri bunu kullanır)")]
        public string serverUrl = "wss://games.ilcebay.com/yelken/ws";
        [Tooltip("Unity Editor'da çalışırken (yerelde npm start)")]
        public string editorUrl = "ws://localhost:3000/ws";
        [Tooltip("WebGL'de sayfa adresinden türet: https://alan/yelken/play/ → wss://alan/yelken/ws")]
        public bool webglSameOrigin = true;

        static GameConfig cached;
        public static GameConfig Load()
        {
            if (cached == null) cached = Resources.Load<GameConfig>("GameConfig");
            if (cached == null) cached = CreateInstance<GameConfig>();
            return cached;
        }

        // Bağlanılacak adres: önce kullanıcının Boot ekranında kaydettiği, yoksa ortama göre varsayılan.
        public string ResolveServerUrl()
        {
            string saved = Core.ServerUrl.Normalize(PlayerPrefs.GetString(AppSettings.KeyServer, ""));
            if (!string.IsNullOrEmpty(saved)) return saved;
#if UNITY_EDITOR
            return editorUrl;
#elif UNITY_WEBGL
            if (webglSameOrigin && !string.IsNullOrEmpty(Application.absoluteURL)) return FromPageUrl(Application.absoluteURL) ?? serverUrl;
            return serverUrl;
#else
            return serverUrl;
#endif
        }

        // https://alan/yelken/play/?oda=123456 → wss://alan/yelken/ws
        public static string FromPageUrl(string page)
        {
            try
            {
                var u = new System.Uri(page);
                string path = u.AbsolutePath;
                int i = path.IndexOf("/play", System.StringComparison.Ordinal);
                string basePath = i >= 0 ? path.Substring(0, i) : path.TrimEnd('/');
                string scheme = u.Scheme == "https" ? "wss" : "ws";
                return scheme + "://" + u.Authority + basePath + "/ws";
            }
            catch { return null; }
        }
    }
}
