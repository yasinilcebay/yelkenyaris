using UnityEngine;
using UnityEngine.UIElements;

namespace OptiRegata
{
    // Çentik / yuvarlak köşe güvenli alanı: ekran döndükçe arayüzün kenar boşluklarını günceller.
    public sealed class SafeAreaUpdater : MonoBehaviour
    {
        VisualElement target;
        Rect last;
        Vector2Int lastSize;

        public void Init(VisualElement t) { target = t; Apply(); }

        void Update()
        {
            if (Screen.safeArea != last || lastSize.x != Screen.width || lastSize.y != Screen.height) Apply();
        }

        void Apply()
        {
            if (target == null || target.panel == null) return;
            var panelSize = target.panel.visualTree.layout.size;
            if (panelSize.x <= 0 || Screen.width <= 0) return;   // panel henüz ölçülmedi: sonraki karede tekrar dene
            last = Screen.safeArea; lastSize = new Vector2Int(Screen.width, Screen.height);
            float kx = panelSize.x / Screen.width, ky = panelSize.y / Screen.height;
            target.style.paddingLeft = last.xMin * kx;
            target.style.paddingRight = (Screen.width - last.xMax) * kx;
            target.style.paddingTop = (Screen.height - last.yMax) * ky;
            target.style.paddingBottom = last.yMin * ky;
        }
    }
}
