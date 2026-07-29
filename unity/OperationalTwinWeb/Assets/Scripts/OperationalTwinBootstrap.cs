using UnityEngine;

namespace Ibee.OperationalTwin
{
    public static class OperationalTwinBootstrap
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void CreateOperationalTwin()
        {
            if (Object.FindAnyObjectByType<OperationalTwinController>() != null) return;
            var root = new GameObject("OperationalTwinController");
            root.AddComponent<OperationalTwinController>();
        }
    }
}
