import { KN, clamp } from './math.js';

// Optimist polar eğrisi: gerçek rüzgâr açısına (TWA) göre azami hızın oranı.
export const POLAR = [[0, 0], [32, 0], [38, 0.3], [44, 0.7], [50, 0.78], [60, 0.87], [90, 1], [120, 0.97], [150, 0.87], [180, 0.8]];

export function polar(a) {
  a = Math.abs(a);
  for (let i = 1; i < POLAR.length; i++) {
    if (a <= POLAR[i][0]) {
      const [a0, f0] = POLAR[i - 1], [a1, f1] = POLAR[i];
      return f0 + (f1 - f0) * (a - a0) / (a1 - a0);
    }
  }
  return 0.8;
}

// Rüzgâr hızına (knot) göre teknenin ulaşabileceği azami hız (m/s).
export function hullSpeed(tws) { return 5.2 * Math.pow(clamp(tws / 11, 0, 1.3), 0.55) * KN; }
