using UnityEngine;
using UnityEngine.UIElements;

namespace OptiRegata
{
    // Boot sahnesi: bağlantı ayarı. Kalıcı RoomSession'ı kurar, sunucuya bağlanır ve menüye geçer.
    // Sunucuya ulaşılamazsa adresi değiştirme imkânı verir.
    public sealed class BootScene : MonoBehaviour
    {
        VisualElement root;
        Label status;
        TextField urlField;
        float started;
        bool shownForm;

        void Start()
        {
            AppSettings.Apply();
            var session = RoomSession.Ensure();
            root = Ui.CreateDocument(gameObject, "Boot");
            var card = Ui.Card(root, "boot-card");
            card.Add(Ui.Title("Opti Regata", "brand"));
            card.Add(Ui.Text("Optimist yarış antrenmanı · 3D", "muted"));
            status = Ui.Text("Sunucuya bağlanılıyor…", "status");
            card.Add(status);
            urlField = new TextField("Sunucu adresi") { value = GameConfig.Load().ResolveServerUrl() };
            urlField.AddToClassList("field"); urlField.style.display = DisplayStyle.None;
            card.Add(urlField);
            var retry = Ui.Button("Bağlan", "primary", () =>
            {
                string url = Core.ServerUrl.Normalize(urlField.value);
                if (url == null) { status.text = "Adres anlaşılamadı. Örnek: ws://localhost:3000/ws"; return; }
                urlField.value = url;
                PlayerPrefs.SetString(AppSettings.KeyServer, url); PlayerPrefs.Save();
                session.Connect(url); started = Time.time; shownForm = true; status.text = "Bağlanılıyor: " + url;
            });
            retry.style.display = DisplayStyle.None; retry.name = "retry";
            card.Add(retry);
            var reset = Ui.Button("Varsayılan adres", "small", () =>
            {
                PlayerPrefs.DeleteKey(AppSettings.KeyServer); urlField.value = GameConfig.Load().ResolveServerUrl();
            });
            reset.style.display = DisplayStyle.None; reset.name = "reset";
            card.Add(reset);
            session.Connect(GameConfig.Load().ResolveServerUrl());
            started = Time.time;
        }

        void Update()
        {
            var s = RoomSession.Instance;
            if (s == null) return;
            if (s.Hello != null) { SceneLoader.Load(s.HasRoom ? (s.Race != null ? SceneLoader.Race : SceneLoader.Lobby) : SceneLoader.Menu); return; }
            if (!shownForm && Time.time - started > 6f)
            {
                shownForm = true;
                status.text = "Sunucuya ulaşılamadı. Adresi kontrol et.";
                urlField.style.display = DisplayStyle.Flex;
                root.Q<Button>("retry").style.display = DisplayStyle.Flex;
                root.Q<Button>("reset").style.display = DisplayStyle.Flex;
            }
        }
    }
}
