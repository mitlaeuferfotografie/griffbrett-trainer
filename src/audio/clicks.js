// Metronom-Klick über den AudioContext des Mikrofons. Der Klick liegt weit über den Gitarrentönen
// (5 bis 6,5 kHz); solange er läuft, filtert mic.js diesen Bereich vor der Erkennung weg.
import { getAudioContext, setClickFilter } from './mic.js';

const AHEAD_SEC = 0.25; // so weit im Voraus planen, damit das Tempo nicht vom Bildaufbau abhängt

function click(ctx, at, accent) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = accent ? 6500 : 5000;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(accent ? 0.6 : 0.4, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.035);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.04);
}

/** Startet das Metronom. onBeat(i) zu jedem Schlag (0 = erster Einzähler). Rückgabe: stop() oder null (kein Audio bereit). */
export function startClicks({ bpm, sound = true, onBeat }) {
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return null;
  setClickFilter(sound);
  const beat = 60 / bpm;
  const start = ctx.currentTime + 0.15;
  let next = 0;
  const timers = new Set();
  const plan = () => {
    while (start + next * beat < ctx.currentTime + AHEAD_SEC) {
      const at = start + next * beat;
      const i = next++;
      if (at < ctx.currentTime - 0.05) continue; // nach einem Aussetzer nicht nachholen
      if (sound) click(ctx, Math.max(at, ctx.currentTime), i % 4 === 0);
      const id = setTimeout(() => {
        timers.delete(id);
        onBeat?.(i);
      }, Math.max(0, (at - ctx.currentTime) * 1000));
      timers.add(id);
    }
  };
  plan();
  const loop = setInterval(plan, 60);
  return () => {
    clearInterval(loop);
    timers.forEach(clearTimeout);
    timers.clear();
    setClickFilter(false);
  };
}
