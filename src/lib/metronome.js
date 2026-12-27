// Metronom für „Muster spielen“: Tempo-Grenzen und Auswertung des Timings. Reine Logik.

export const BPM_MIN = 40;
export const BPM_MAX = 200;
export const COUNT_IN = 4;
export const MAX_NOTES_PER_SEC = 8; // schneller kommt die Erkennung nicht zuverlässig mit
export const SUBDIVISIONS = [
  { value: 1, label: 'Viertel' },
  { value: 2, label: 'Achtel' },
  { value: 3, label: 'Triolen' },
  { value: 4, label: '16tel' },
];
const CLEAN_SHARE = 0.9;

export const stepMs = (bpm, sub) => 60000 / bpm / sub;
export const maxBpm = (sub) => Math.min(BPM_MAX, Math.floor((MAX_NOTES_PER_SEC * 60) / sub));
export const clampBpm = (bpm, sub) => Math.max(BPM_MIN, Math.min(maxBpm(sub), bpm));

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * times: Zeitpunkt (ms) jedes richtigen Tons der Reihe nach, step: Soll-Abstand (ms).
 * Laufzeiten von Lautsprecher, Mikrofon und Erkennung sind unbekannt, aber gleichbleibend. Der
 * mittlere Versatz wird deshalb abgezogen; bewertet wird, wie gleichmäßig im Tempo gespielt wurde.
 * Rückgabe: { share (Anteil im Takt), spread (mittlere Abweichung ms), bpmFactor (> 1 = zu schnell), clean }
 */
export function rateTiming(times, step, misses = 0) {
  const n = times.length;
  if (n < 2) return { share: 0, spread: 0, bpmFactor: 1, clean: false };
  const dev = times.map((t, i) => t - i * step);
  const offset = median(dev);
  const tol = Math.min(90, Math.max(45, step * 0.3));
  const off = dev.map((d) => Math.abs(d - offset));
  const share = off.filter((d) => d <= tol).length / n;
  return {
    share,
    spread: Math.round(off.reduce((a, b) => a + b, 0) / n),
    bpmFactor: ((n - 1) * step) / (times[n - 1] - times[0]),
    clean: share >= CLEAN_SHARE && misses <= 1,
  };
}
