using UnityEngine.SceneManagement;

namespace OptiRegata
{
    public static class SceneLoader
    {
        public const string Boot = "Boot", Menu = "Menu", Lobby = "Lobby", Race = "Race";

        public static string Current { get { return SceneManager.GetActiveScene().name; } }

        static bool loading;
        public static void Load(string scene)
        {
            if (Current == scene || loading) return;
            loading = true;
            var op = SceneManager.LoadSceneAsync(scene, LoadSceneMode.Single);
            op.completed += _ => loading = false;
        }
        // Aynı sahneyi baştan kur (yeni yarış başladığında)
        public static void Reload()
        {
            if (loading) return;
            loading = true;
            var op = SceneManager.LoadSceneAsync(Current, LoadSceneMode.Single);
            op.completed += _ => loading = false;
        }
    }
}
