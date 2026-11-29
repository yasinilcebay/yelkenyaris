// Kullanıcının yazdığı sunucu adresini WebSocket adresine çevirir (affedici):
//   localhost:3000             → ws://localhost:3000/ws
//   ws://localhost:3000        → ws://localhost:3000/ws
//   https://alan/yelken/       → wss://alan/yelken/ws
//   games.ilcebay.com/yelken   → wss://games.ilcebay.com/yelken/ws
using System;

namespace OptiRegata.Core
{
    public static class ServerUrl
    {
        public static string Normalize(string input)
        {
            if (string.IsNullOrWhiteSpace(input)) return null;
            string s = input.Trim();
            if (s.StartsWith("http://", StringComparison.OrdinalIgnoreCase)) s = "ws://" + s.Substring(7);
            else if (s.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) s = "wss://" + s.Substring(8);
            else if (!s.StartsWith("ws://", StringComparison.OrdinalIgnoreCase) && !s.StartsWith("wss://", StringComparison.OrdinalIgnoreCase))
            {
                // şema yok: yerel adreslerde ws, diğerlerinde wss
                string host = s.Split('/', ':')[0].ToLowerInvariant();
                bool local = host == "localhost" || host.StartsWith("127.") || host.StartsWith("192.168.") || host.StartsWith("10.") || host.EndsWith(".local");
                s = (local ? "ws://" : "wss://") + s;
            }
            Uri u;
            if (!Uri.TryCreate(s, UriKind.Absolute, out u)) return null;
            string path = u.AbsolutePath.TrimEnd('/');
            int play = path.IndexOf("/play", StringComparison.Ordinal);
            if (play >= 0) path = path.Substring(0, play);          // oyun sayfası adresi yapıştırıldıysa
            if (!path.EndsWith("/ws", StringComparison.Ordinal)) path += "/ws";
            return u.Scheme.ToLowerInvariant() + "://" + u.Authority + path;
        }
    }
}
