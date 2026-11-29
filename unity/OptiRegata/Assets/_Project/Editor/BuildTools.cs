// Derleme menüsü. WebGL çıktısı depo kökündeki client/play/ klasörüne kopyalanır;
// Node sunucusu onu https://games.ilcebay.com/yelken/play/ adresinden sunar.
// Komut satırı: Unity -batchmode -projectPath unity/OptiRegata -executeMethod OptiRegata.EditorTools.BuildTools.BuildWebGL -quit
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace OptiRegata.EditorTools
{
    public static class BuildTools
    {
        static string ProjectDir { get { return Path.GetFullPath(Path.Combine(Application.dataPath, "..")); } }
        static string RepoDir { get { return Path.GetFullPath(Path.Combine(ProjectDir, "..", "..")); } }
        static string[] Scenes { get { return EditorBuildSettings.scenes.Where(s => s.enabled).Select(s => s.path).ToArray(); } }

        static bool Build(BuildTarget target, BuildTargetGroup group, string path)
        {
            if (Scenes.Length == 0) ProjectSetup.RunBatch();
            var opts = new BuildPlayerOptions { scenes = Scenes, locationPathName = path, target = target, targetGroup = group, options = BuildOptions.None };
            var report = BuildPipeline.BuildPlayer(opts);
            bool ok = report.summary.result == BuildResult.Succeeded;
            Debug.Log("Opti Regata derleme (" + target + "): " + report.summary.result + ", " + (report.summary.totalSize / (1024 * 1024)) + " MB → " + path);
            if (!ok && Application.isBatchMode) EditorApplication.Exit(1);
            return ok;
        }

        [MenuItem("OptiRegata/Build WebGL", priority = 20)]
        public static void BuildWebGL()
        {
            string outDir = Path.Combine(ProjectDir, "Builds", "WebGL");
            if (!Build(BuildTarget.WebGL, BuildTargetGroup.WebGL, outDir)) return;
            string play = Path.Combine(RepoDir, "client", "play");
            if (Directory.Exists(play)) Directory.Delete(play, true);
            CopyDir(outDir, play);
            Debug.Log("WebGL derlemesi kopyalandı: " + play + " (sunucu /play altında sunar)");
            if (!Application.isBatchMode) EditorUtility.RevealInFinder(play);
        }

        [MenuItem("OptiRegata/Build Android (APK)", priority = 21)]
        public static void BuildAndroid() { Build(BuildTarget.Android, BuildTargetGroup.Android, Path.Combine(ProjectDir, "Builds", "Android", "OptiRegata.apk")); }

        [MenuItem("OptiRegata/Build Windows", priority = 22)]
        public static void BuildWindows() { Build(BuildTarget.StandaloneWindows64, BuildTargetGroup.Standalone, Path.Combine(ProjectDir, "Builds", "Windows", "OptiRegata.exe")); }

        [MenuItem("OptiRegata/Build Mac", priority = 23)]
        public static void BuildMac() { Build(BuildTarget.StandaloneOSX, BuildTargetGroup.Standalone, Path.Combine(ProjectDir, "Builds", "Mac", "OptiRegata.app")); }

        static void CopyDir(string from, string to)
        {
            Directory.CreateDirectory(to);
            foreach (var f in Directory.GetFiles(from)) File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
            foreach (var d in Directory.GetDirectories(from)) CopyDir(d, Path.Combine(to, Path.GetFileName(d)));
        }
    }
}
