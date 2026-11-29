// Girdi gönderme kuralı ve kendi teknenin görsel tahmini.
using System;

namespace OptiRegata.Core
{
    // Dümen yalnızca değişince ve saniyede en fazla MaxRate kez gönderilir.
    public sealed class InputThrottle
    {
        public double MaxRate = 20;
        int sent;
        double lastTime = double.NegativeInfinity;
        bool forced;

        public int LastSent { get { return sent; } }
        public void Reset() { sent = 0; lastTime = double.NegativeInfinity; forced = true; }

        // nowSec anında rud gönderilmeli mi? (Bekleyen değişiklik bir sonraki çağrıda gönderilir.)
        public bool ShouldSend(int rud, double nowSec)
        {
            rud = Math.Sign(rud);
            if (rud == sent && !forced) return false;
            if (nowSec - lastTime < 1.0 / MaxRate) return false;
            sent = rud; lastTime = nowSec; forced = false;
            return true;
        }
    }

    // Fizik istemcide çoğaltılmaz. Yalnızca dümen basılıyken tekne modeli hemen dönmeye başlar;
    // sunucudan gelen yön yetiştikçe bu fark sönümlenir.
    public sealed class VisualPredictor
    {
        public double MaxOffset = 18;   // derece
        public double Decay = 0.35;     // sn: fark bu sürede ~%63 söner
        public double Offset { get; private set; }

        public double Apply(double serverHdg, int rud, double spd, bool autoTurning, double dt)
        {
            double rate = 16 + 34 * Geo.Clamp(spd / 1.8, 0, 1);       // sunucudaki dönüş hızı (°/sn)
            if (!autoTurning) Offset += Math.Sign(rud) * rate * dt * 0.9;
            Offset *= Math.Exp(-dt / Decay);
            Offset = Geo.Clamp(Offset, -MaxOffset, MaxOffset);
            return Geo.Norm360(serverHdg + Offset);
        }
        public void Reset() { Offset = 0; }
    }
}
