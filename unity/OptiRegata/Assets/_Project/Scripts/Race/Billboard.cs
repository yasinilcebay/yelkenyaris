using UnityEngine;

namespace OptiRegata
{
    // Yazıyı her zaman kameraya döndürür (şamandıra numaraları, etiketler).
    public sealed class Billboard : MonoBehaviour
    {
        void LateUpdate()
        {
            var cam = Camera.main; if (cam == null) return;
            transform.rotation = Quaternion.LookRotation(transform.position - cam.transform.position);
        }
    }
}
