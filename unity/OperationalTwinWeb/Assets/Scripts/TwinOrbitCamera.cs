using UnityEngine;

namespace Ibee.OperationalTwin
{
    public sealed class TwinOrbitCamera : MonoBehaviour
    {
        [SerializeField] private Transform target;
        [SerializeField] private float distance = 4.4f;
        [SerializeField] private float yaw = 38f;
        [SerializeField] private float pitch = 18f;

        private Vector3 _lastPointer;
        private bool _dragging;

        public void Configure(Transform focus)
        {
            target = focus;
            UpdatePosition();
        }

        private void LateUpdate()
        {
            if (target == null) return;

            if (Input.GetMouseButtonDown(0))
            {
                _lastPointer = Input.mousePosition;
                _dragging = true;
            }
            if (Input.GetMouseButton(0) && _dragging)
            {
                var delta = (Vector3)Input.mousePosition - _lastPointer;
                yaw += delta.x * 0.32f;
                pitch = Mathf.Clamp(pitch - delta.y * 0.25f, -8f, 55f);
                _lastPointer = Input.mousePosition;
            }
            if (Input.GetMouseButtonUp(0)) _dragging = false;

            distance = Mathf.Clamp(distance - Input.mouseScrollDelta.y * 0.35f, 2.6f, 7f);
            UpdatePosition();
        }

        private void UpdatePosition()
        {
            var rotation = Quaternion.Euler(pitch, yaw, 0f);
            transform.position = target.position + rotation * new Vector3(0f, 0f, -distance);
            transform.LookAt(target.position + Vector3.up * 0.5f);
        }
    }
}
