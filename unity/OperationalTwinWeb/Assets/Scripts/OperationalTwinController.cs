using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using GLTFast;
using UnityEngine;

namespace Ibee.OperationalTwin
{
    [Serializable]
    public sealed class TwinSignalState
    {
        public string signalType;
        public string state;
    }

    [Serializable]
    public sealed class TwinViewModel
    {
        public string health;
        public string connectivity;
        public string selectedSensor;
        public TwinSignalState[] signals;
    }

    public sealed class TwinSignalAnchor : MonoBehaviour
    {
        public string SignalType { get; set; }
    }

    public sealed class OperationalTwinController : MonoBehaviour
    {
        private static readonly IReadOnlyDictionary<string, string[]> SignalMeshes =
            new Dictionary<string, string[]>
            {
                ["HIVE_AT_REFERENCE"] = new[] { "SENSOR_HIVE_PRESENCE", "PRESENCE_MAGNET", "INDICATOR_PRESENCE" },
                ["LID_CLOSED"] = new[] { "HIVE_DOOR", "SENSOR_DOOR", "INDICATOR_DOOR" },
                ["MAIN_POWER_PRESENT"] = new[] { "IOT_CONTROL_BOX", "SENSOR_BATTERY", "INDICATOR_BATTERY" },
                ["BACKUP_POWER_AVAILABLE"] = new[] { "IOT_CONTROL_BOX", "SENSOR_BATTERY", "INDICATOR_BATTERY" },
                ["INSIDE_GEOFENCE"] = new[] { "SENSOR_TILT", "INDICATOR_TILT" },
            };

        private readonly Dictionary<string, List<Renderer>> _renderersBySignal = new();
        private Transform _modelRoot;
        private Camera _camera;
        private TwinViewModel _state = new();

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")]
        private static extern void IbeeUnitySignalSelected(string signalType);
#endif

        private async void Start()
        {
            CreateLightingAndCamera();
            await LoadHiveAsync();
        }

        public void ApplyTwinState(string json)
        {
            var nextState = JsonUtility.FromJson<TwinViewModel>(json);
            if (nextState == null) return;
            _state = nextState;
            ApplyVisualState();
        }

        private async Task LoadHiveAsync()
        {
            var import = new GltfImport();
            var modelUrl = $"{Application.streamingAssetsPath}/ibee_connected_hive.glb";
            if (!await import.Load(modelUrl))
            {
                Debug.LogError($"Unable to load the I-BEE GLB from {modelUrl}");
                return;
            }

            var root = new GameObject("I-BEE Connected Hive");
            root.transform.SetParent(transform, false);
            if (!await import.InstantiateMainSceneAsync(root.transform))
            {
                Debug.LogError("Unable to instantiate the I-BEE GLB scene");
                Destroy(root);
                return;
            }

            _modelRoot = root.transform;
            FitModelToScene();
            IndexSignalMeshes();
            ApplyVisualState();
        }

        private void CreateLightingAndCamera()
        {
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.9f, 0.95f, 0.86f);

            var keyLight = new GameObject("Key Light").AddComponent<Light>();
            keyLight.type = LightType.Directional;
            keyLight.intensity = 1.9f;
            keyLight.transform.rotation = Quaternion.Euler(48f, -32f, 0f);

            var fillLight = new GameObject("Fill Light").AddComponent<Light>();
            fillLight.type = LightType.Point;
            fillLight.color = new Color(1f, 0.75f, 0.4f);
            fillLight.intensity = 4f;
            fillLight.range = 8f;
            fillLight.transform.position = new Vector3(-2.5f, 2f, -2f);

            var floor = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            floor.name = "Operational State Ring";
            floor.transform.position = new Vector3(0f, -0.06f, 0f);
            floor.transform.localScale = new Vector3(2.2f, 0.04f, 2.2f);
            floor.GetComponent<Renderer>().material.color = new Color(0.87f, 0.94f, 0.82f);

            var cameraObject = new GameObject("Operational Twin Camera");
            _camera = cameraObject.AddComponent<Camera>();
            _camera.clearFlags = CameraClearFlags.SolidColor;
            _camera.backgroundColor = new Color(0.968f, 0.985f, 0.93f);
            _camera.fieldOfView = 38f;
            cameraObject.tag = "MainCamera";
            cameraObject.AddComponent<TwinOrbitCamera>().Configure(transform);
        }

        private void FitModelToScene()
        {
            var renderers = _modelRoot.GetComponentsInChildren<Renderer>();
            if (renderers.Length == 0) return;
            var bounds = renderers[0].bounds;
            foreach (var renderer in renderers) bounds.Encapsulate(renderer.bounds);
            var scale = 2.4f / Mathf.Max(bounds.size.x, bounds.size.y, bounds.size.z, 0.01f);
            _modelRoot.localScale = Vector3.one * scale;
            _modelRoot.localPosition = new Vector3(-bounds.center.x * scale, -bounds.min.y * scale, -bounds.center.z * scale);
        }

        private void IndexSignalMeshes()
        {
            foreach (var signal in SignalMeshes)
            {
                var renderers = new List<Renderer>();
                foreach (var nodeName in signal.Value)
                {
                    var node = FindNode(_modelRoot, nodeName);
                    if (node == null) continue;
                    var anchor = node.gameObject.GetComponent<TwinSignalAnchor>() ?? node.gameObject.AddComponent<TwinSignalAnchor>();
                    anchor.SignalType = signal.Key;
                    var collider = node.gameObject.GetComponent<Collider>() ?? node.gameObject.AddComponent<BoxCollider>();
                    collider.isTrigger = false;
                    renderers.AddRange(node.GetComponentsInChildren<Renderer>());
                }
                _renderersBySignal[signal.Key] = renderers;
            }
        }

        private void ApplyVisualState()
        {
            if (_modelRoot == null) return;
            var stateBySignal = new Dictionary<string, string>();
            if (_state.signals != null)
            {
                foreach (var signal in _state.signals) stateBySignal[signal.signalType] = signal.state;
            }
            foreach (var entry in _renderersBySignal)
            {
                var color = ColorForState(stateBySignal.TryGetValue(entry.Key, out var state) ? state : "normal");
                var selected = entry.Key == _state.selectedSensor;
                foreach (var renderer in entry.Value) ApplyRendererColor(renderer, color, selected);
            }
        }

        private void Update()
        {
            if (!Input.GetMouseButtonUp(0) || _camera == null) return;
            var ray = _camera.ScreenPointToRay(Input.mousePosition);
            if (!Physics.Raycast(ray, out var hit)) return;
            var anchor = hit.collider.GetComponentInParent<TwinSignalAnchor>();
            if (anchor == null || string.IsNullOrWhiteSpace(anchor.SignalType)) return;
#if UNITY_WEBGL && !UNITY_EDITOR
            IbeeUnitySignalSelected(anchor.SignalType);
#endif
        }

        private static Transform FindNode(Transform root, string nodeName)
        {
            if (root.name == nodeName) return root;
            foreach (Transform child in root)
            {
                var found = FindNode(child, nodeName);
                if (found != null) return found;
            }
            return null;
        }

        private static void ApplyRendererColor(Renderer renderer, Color color, bool selected)
        {
            foreach (var material in renderer.materials)
            {
                if (material == null) continue;
                if (material.HasProperty("_BaseColor")) material.SetColor("_BaseColor", Color.Lerp(material.GetColor("_BaseColor"), color, 0.6f));
                if (material.HasProperty("_Color")) material.color = Color.Lerp(material.color, color, 0.6f);
                if (material.HasProperty("_EmissionColor"))
                {
                    material.EnableKeyword("_EMISSION");
                    material.SetColor("_EmissionColor", color * (selected ? 1.5f : 0.45f));
                }
            }
        }

        private static Color ColorForState(string state)
        {
            return state?.ToLowerInvariant() switch
            {
                "critical" or "rejected" or "unavailable" => new Color(0.88f, 0.22f, 0.23f),
                "warning" or "candidate" => new Color(0.93f, 0.56f, 0.08f),
                "degraded" or "stale" => new Color(0.25f, 0.48f, 0.84f),
                _ => new Color(0.08f, 0.62f, 0.34f),
            };
        }
    }
}
