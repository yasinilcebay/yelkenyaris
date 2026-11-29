// WebSocket bağlantısı (NativeWebSocket: WebGL, Android ve masaüstünde çalışır).
// Kopunca 1, 2, 5, 10 sn bekleyerek yeniden bağlanır; 2 sn'de bir ping ile gecikmeyi ölçer.
using System;
using System.Text;
using NativeWebSocket;
using UnityEngine;

namespace OptiRegata
{
    public sealed class NetClient
    {
        static readonly float[] Backoff = { 1f, 2f, 5f, 10f };

        WebSocket ws;
        string url;
        bool want;
        int retry;
        float retryAt = -1, pingAt;

        public event Action Opened;
        public event Action Closed;
        public event Action<string> Message;

        public double RttMs { get; private set; } = 120;
        public bool IsOpen { get { return ws != null && ws.State == WebSocketState.Open; } }
        public bool IsConnecting { get { return ws != null && ws.State == WebSocketState.Connecting; } }
        public string Url { get { return url; } }

        public void Connect(string address)
        {
            url = address; want = true; retry = 0; retryAt = -1;
            Open();
        }

        async void Open()
        {
            Drop();
            WebSocket sock;
            try { sock = new WebSocket(url); }
            catch (Exception e) { Debug.LogWarning("WebSocket adresi geçersiz: " + e.Message); ScheduleRetry(); return; }
            ws = sock;
            sock.OnOpen += () => { if (ws != sock) return; retry = 0; pingAt = 0; Opened?.Invoke(); };
            sock.OnMessage += bytes => { if (ws != sock) return; Message?.Invoke(Encoding.UTF8.GetString(bytes)); };
            sock.OnError += err => Debug.LogWarning("WebSocket hatası: " + err);
            sock.OnClose += code => { if (ws != sock) return; ws = null; Closed?.Invoke(); ScheduleRetry(); };
            try { await sock.Connect(); }
            catch (Exception e)
            {
                Debug.LogWarning("WebSocket bağlanamadı: " + e.Message);
                if (ws == sock) { ws = null; Closed?.Invoke(); ScheduleRetry(); }
            }
        }

        void ScheduleRetry()
        {
            if (!want) return;
            retryAt = Time.realtimeSinceStartup + Backoff[Mathf.Min(retry, Backoff.Length - 1)];
            retry++;
        }

        void Drop()
        {
            var old = ws; ws = null;
            if (old != null) { try { old.Close(); } catch { } }
        }

        // RoomSession.Update her karede çağırır.
        public void Tick()
        {
#if !UNITY_WEBGL || UNITY_EDITOR
            ws?.DispatchMessageQueue();
#endif
            float now = Time.realtimeSinceStartup;
            if (want && ws == null && retryAt > 0 && now >= retryAt) { retryAt = -1; Open(); }
            if (IsOpen && now >= pingAt) { pingAt = now + 2f; Send(Core.Outgoing.Ping(now * 1000.0)); }
        }

        public void OnPong(double c)
        {
            double r = Time.realtimeSinceStartup * 1000.0 - c;
            if (r >= 0 && r < 10000) RttMs = RttMs * 0.8 + r * 0.2;
        }

        public void Send(string json)
        {
            if (!IsOpen) return;
            ws.SendText(json);   // Task döner; sonucunu beklemeye gerek yok
        }

        public void Close() { want = false; retryAt = -1; Drop(); }
    }
}
