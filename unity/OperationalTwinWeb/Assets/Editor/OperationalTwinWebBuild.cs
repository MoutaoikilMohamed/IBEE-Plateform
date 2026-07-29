using System.IO;
using Ibee.OperationalTwin;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Ibee.OperationalTwin.Editor
{
    public static class OperationalTwinWebBuild
    {
        private const string ScenePath = "Assets/Scenes/OperationalTwin.unity";

        public static void BuildWebGl()
        {
            EnsureScene();
            var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../../../frontend/public/unity/operational-twin"));
            Directory.CreateDirectory(output);
            PlayerSettings.productName = "OperationalTwin";
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
                locationPathName = output,
                target = BuildTarget.WebGL,
                options = BuildOptions.None,
            });
            if (report.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
            {
                throw new BuildFailedException($"Unity WebGL build failed: {report.summary.result}");
            }
        }

        private static void EnsureScene()
        {
            Directory.CreateDirectory("Assets/Scenes");
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var root = new GameObject("OperationalTwinController");
            root.AddComponent<OperationalTwinController>();
            EditorSceneManager.SaveScene(scene, ScenePath);
        }
    }
}
