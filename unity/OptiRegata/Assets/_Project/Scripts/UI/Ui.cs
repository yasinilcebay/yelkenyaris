// UI Toolkit yardımcıları. Arayüz kodla kurulur (UXML yok); stil: Resources/UI/Theme.uss.
using System;
using UnityEngine;
using UnityEngine.UIElements;

namespace OptiRegata
{
    public static class Ui
    {
        public static VisualElement CreateDocument(GameObject owner, string name, int sortingOrder = 0)
        {
            var go = new GameObject("UI " + name);
            go.SetActive(false);
            go.transform.SetParent(owner.transform, false);
            var doc = go.AddComponent<UIDocument>();
            doc.panelSettings = Resources.Load<PanelSettings>("UI/PanelSettings");
            doc.sortingOrder = sortingOrder;
            go.SetActive(true);
            var root = doc.rootVisualElement;
            var sheet = Resources.Load<StyleSheet>("UI/Theme");
            if (sheet != null) root.styleSheets.Add(sheet);
            root.AddToClassList("root");
            root.pickingMode = PickingMode.Ignore;
            var safe = new VisualElement { name = "safe", pickingMode = PickingMode.Ignore };
            safe.AddToClassList("safe");
            root.Add(safe);
            go.AddComponent<SafeAreaUpdater>().Init(safe);
            return safe;
        }

        public static VisualElement Card(VisualElement parent, string cls = null)
        {
            var c = new VisualElement(); c.AddToClassList("card"); if (cls != null) c.AddToClassList(cls);
            parent.Add(c); return c;
        }
        public static VisualElement Row(VisualElement parent, string cls = null)
        {
            var r = new VisualElement(); r.AddToClassList("row"); if (cls != null) r.AddToClassList(cls);
            parent.Add(r); return r;
        }
        public static Label Title(string text, string cls = null) { var l = new Label(text); l.AddToClassList("title"); if (cls != null) l.AddToClassList(cls); return l; }
        // Etiketler dokunmayı yakalamaz (dokunmatik dümen bölgesini kapatmasın).
        public static Label Text(string text, string cls = null) { var l = new Label(text) { pickingMode = PickingMode.Ignore }; l.AddToClassList("text"); if (cls != null) l.AddToClassList(cls); return l; }
        public static Button Button(string text, string cls, Action onClick)
        {
            var b = new Button(onClick) { text = text };
            b.AddToClassList("btn"); if (cls != null) foreach (var c in cls.Split(' ')) b.AddToClassList(c);
            return b;
        }
        public static void Show(VisualElement e, bool on) { e.style.display = on ? DisplayStyle.Flex : DisplayStyle.None; }

        public static Color Hex(string hex, Color fallback)
        {
            float r, g, b;
            return Core.Colors.TryParseHex(hex, out r, out g, out b) ? new Color(r, g, b) : fallback;
        }
    }

}
