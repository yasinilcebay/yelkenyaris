// Projeyi kur: Unity'nin elle oluşturulması zor (GUID'li YAML) dosyalarını kodla üretir.
// Menü: OptiRegata/Projeyi kur. Proje ilk açıldığında GameConfig yoksa kendiliğinden çalışır.
// Komut satırı: Unity -batchmode -projectPath unity/OptiRegata -executeMethod OptiRegata.EditorTools.ProjectSetup.RunBatch -quit
using System.IO;
using OptiRegata;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;

namespace OptiRegata.EditorTools
{
    [InitializeOnLoad]
    public static class ProjectSetup
    {
        const string Root = "Assets/_Project";
        const string Res = Root + "/Resources";

        static ProjectSetup()
        {
            if (Application.isBatchMode) return;
            if (!File.Exists(Res + "/GameConfig.asset")) EditorApplication.delayCall += () => Run(false);
        }

        [MenuItem("OptiRegata/Projeyi kur", priority = 0)]
        public static void RunMenu() { Run(true); }

        public static void RunBatch() { Run(true); }

        static void Run(bool force)
        {
            Dir(Root + "/Settings"); Dir(Res + "/Materials"); Dir(Res + "/UI"); Dir(Root + "/Scenes");
            SetupUrp();
            SetupConfig();
            SetupPanel();
            SetupMaterials();
            SetupScenes(force);
            SetupPlayer();
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("Opti Regata: proje kurulumu tamam. Sahne: Assets/_Project/Scenes/Boot.unity");
        }

        static void Dir(string p) { if (!Directory.Exists(p)) Directory.CreateDirectory(p); }

        static T LoadOrCreate<T>(string path, System.Func<T> make) where T : Object
        {
            var a = AssetDatabase.LoadAssetAtPath<T>(path);
            if (a != null) return a;
            a = make();
            AssetDatabase.CreateAsset(a, path);
            return a;
        }

        // ---------- URP ----------
        static void SetupUrp()
        {
            var urp = GraphicsSettings.defaultRenderPipeline as UniversalRenderPipelineAsset;
            if (urp == null)
            {
                var rd = LoadOrCreate(Root + "/Settings/URP_Renderer.asset", () => ScriptableObject.CreateInstance<UniversalRendererData>());
                urp = LoadOrCreate(Root + "/Settings/URP.asset", () => UniversalRenderPipelineAsset.Create(rd));
                GraphicsSettings.defaultRenderPipeline = urp;
            }
            urp.shadowDistance = 120;
            urp.supportsHDR = true;
            for (int i = 0; i < QualitySettings.names.Length; i++)
            {
                QualitySettings.SetQualityLevel(i, false);
                QualitySettings.renderPipeline = urp;
            }
            EditorUtility.SetDirty(urp);
        }

        static void SetupConfig()
        {
            LoadOrCreate(Res + "/GameConfig.asset", () => ScriptableObject.CreateInstance<GameConfig>());
        }

        static void SetupPanel()
        {
            var theme = AssetDatabase.LoadAssetAtPath<ThemeStyleSheet>(Res + "/UI/OptiTheme.tss");
            var ps = LoadOrCreate(Res + "/UI/PanelSettings.asset", () => ScriptableObject.CreateInstance<PanelSettings>());
            ps.themeStyleSheet = theme;
            ps.scaleMode = PanelScaleMode.ScaleWithScreenSize;
            ps.referenceResolution = new Vector2Int(1280, 720);
            ps.screenMatchMode = PanelScreenMatchMode.MatchWidthOrHeight;
            ps.match = 0.5f;
            EditorUtility.SetDirty(ps);
        }

        // ---------- malzemeler (Resources'ta durdukları için shader'ları derlemeye girer) ----------
        static Material Mat(string name, string shader, System.Action<Material> setup)
        {
            string path = Res + "/Materials/" + name + ".mat";
            var sh = Shader.Find(shader);
            if (sh == null) { Debug.LogError("Shader bulunamadı: " + shader); return null; }
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m == null) { m = new Material(sh); AssetDatabase.CreateAsset(m, path); }
            m.shader = sh;
            setup?.Invoke(m);
            EditorUtility.SetDirty(m);
            return m;
        }
        static void Transparent(Material m)
        {
            m.SetFloat("_Surface", 1); m.SetFloat("_Blend", 0);
            m.SetOverrideTag("RenderType", "Transparent");
            m.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha); m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
            m.SetFloat("_ZWrite", 0);
            m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
            m.renderQueue = (int)RenderQueue.Transparent;
        }
        static void SetupMaterials()
        {
            Mat("Hull", "Universal Render Pipeline/Lit", m => { m.SetFloat("_Cull", 0); m.SetFloat("_Smoothness", 0.45f); m.enableInstancing = true; });
            Mat("Sail", "Universal Render Pipeline/Lit", m => { m.SetFloat("_Cull", 0); m.SetFloat("_Smoothness", 0.15f); });
            Mat("Unlit", "Universal Render Pipeline/Particles/Unlit", Transparent);
            Mat("Particles", "Universal Render Pipeline/Particles/Unlit", Transparent);
            Mat("Wake", "Universal Render Pipeline/Particles/Unlit", Transparent);
            Mat("Water", "OptiRegata/Water", m => m.renderQueue = -1);   // kuyruk shader'dan (Geometry+2)
            Mat("WaterMask", "OptiRegata/WaterMask", null);
            Mat("Instanced", "OptiRegata/VertexColorLit", m => m.enableInstancing = true);
            Mat("Terrain", "Universal Render Pipeline/Terrain/Lit", null);
            Mat("Skybox", "Skybox/Procedural", m => { m.SetFloat("_SunSize", 0.04f); m.SetFloat("_AtmosphereThickness", 0.9f); m.SetColor("_SkyTint", new Color(0.5f, 0.6f, 0.75f)); m.SetColor("_GroundColor", new Color(0.28f, 0.38f, 0.46f)); m.SetFloat("_Exposure", 1.25f); });
        }

        // ---------- sahneler ----------
        static void SetupScenes(bool force)
        {
            Scene<BootScene>(SceneLoader.Boot, force, true);
            Scene<MenuScene>(SceneLoader.Menu, force, true);
            Scene<LobbyScene>(SceneLoader.Lobby, force, true);
            Scene<RaceScene>(SceneLoader.Race, force, false);
            EditorBuildSettings.scenes = new[] {
                new EditorBuildSettingsScene(Root + "/Scenes/Boot.unity", true),
                new EditorBuildSettingsScene(Root + "/Scenes/Menu.unity", true),
                new EditorBuildSettingsScene(Root + "/Scenes/Lobby.unity", true),
                new EditorBuildSettingsScene(Root + "/Scenes/Race.unity", true)
            };
            if (!Application.isBatchMode && SceneManager.GetActiveScene().path == "") EditorSceneManager.OpenScene(Root + "/Scenes/Boot.unity");
        }
        static void Scene<T>(string name, bool force, bool uiCamera) where T : MonoBehaviour
        {
            string path = Root + "/Scenes/" + name + ".unity";
            if (File.Exists(path) && !force) return;
            if (File.Exists(path)) return;   // var olan sahneyi ezme (kullanıcı düzenlemiş olabilir)
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            new GameObject(name).AddComponent<T>();
            if (uiCamera)
            {
                var cam = new GameObject("Camera").AddComponent<Camera>();
                cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = new Color(0.11f, 0.49f, 0.65f);
                cam.tag = "MainCamera";
            }
            EditorSceneManager.SaveScene(scene, path);
        }

        // ---------- oyuncu ayarları ----------
        static void SetupPlayer()
        {
            PlayerSettings.companyName = "ilcebay";
            PlayerSettings.productName = "Opti Regata";
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, "com.ilcebay.optiregata");
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Standalone, "com.ilcebay.optiregata");
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Brotli;
            PlayerSettings.WebGL.decompressionFallback = true;   // Hostinger'da sunucu başlığı ayarına gerek kalmasın
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.WebGL.template = "PROJECT:OptiRegata";
            PlayerSettings.runInBackground = true;
            // Masaüstü: tam ekran açılır; F11 / Alt+Enter / menüden pencere moduna geçilir, pencere boyutlandırılabilir.
            PlayerSettings.fullScreenMode = FullScreenMode.FullScreenWindow;
            PlayerSettings.defaultScreenWidth = 1280; PlayerSettings.defaultScreenHeight = 720;
            PlayerSettings.resizableWindow = true;
            // Input System (yeni) + eski ikisi birden: 2. Unity yeniden başlatmayı önerir.
            var settings = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset");
            if (settings != null && settings.Length > 0)
            {
                var so = new SerializedObject(settings[0]);
                var p = so.FindProperty("activeInputHandler");
                if (p != null && p.intValue == 0) { p.intValue = 2; so.ApplyModifiedProperties(); }
            }
        }
    }
}
