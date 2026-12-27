// Töne vorspielen (Nachspielen). Der Klang wird berechnet, es gibt keine Audiodateien.
// `playSequence` nutzt den AudioContext des Mikrofons: Er läuft bereits (iOS erlaubt den Start nur nach einem Tipp).
// Während des Vorspielens darf das Mikrofon nicht werten (MicAnswer: `muted`).
// `playAlone` spielt ohne Mikrofon (Licks anhören), auf Wunsch in Schleife.
import { midiToFreq } from '../lib/notes.js';
import { getAudioContext } from './mic.js';

const LEAD_SEC = 0.15; // Pause vor dem ersten Ton, bis die Oberfläche auf „hört nicht“ steht
const GAP_SEC = 0.04;
const PEAK = 0.7;

/** Tonfolge als Samples, gezupfter Klang mit 8 Teiltönen, Töne sauber getrennt. Reine Rechnung (in Node testbar). */
export function renderSequence(midis, { sampleRate, noteSec = 0.8, a4 = 440 }) {
  const lead = Math.round(LEAD_SEC * sampleRate);
  const len = Math.round(noteSec * sampleRate);
  const on = len - Math.round(GAP_SEC * sampleRate);
  const fade = Math.round(0.03 * sampleRate);
  const out = new Float32Array(lead + len * midis.length);
  let peak = 0;
  midis.forEach((midi, i) => {
    const f0 = midiToFreq(midi, a4);
    for (let h = 1; h <= 8; h++) {
      if (f0 * h > sampleRate * 0.45) break;
      const w = (2 * Math.PI * f0 * h) / sampleRate;
      const amp = 1 / h ** 1.1;
      const decay = (0.8 + 0.5 * h) / sampleRate;
      for (let k = 0; k < on; k++) {
        const env = Math.min(1, k / (0.005 * sampleRate)) * Math.min(1, (on - k) / fade) * Math.exp(-k * decay);
        out[lead + i * len + k] += amp * env * Math.sin(w * k);
      }
    }
  });
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  if (peak) for (let k = 0; k < out.length; k++) out[k] *= PEAK / peak;
  return out;
}

let current = null;
let noteTimers = [];
let ownCtx = null; // Ausgabe ohne Mikrofon

/** iOS: „playback“ klingt auch bei Stummschaltung; für das Mikrofon muss es wieder „auto“ sein. */
function setAudioSession(type) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = type;
  } catch {
    /* nicht unterstützt */
  }
}

export function stopPlayback() {
  noteTimers.forEach(clearTimeout);
  noteTimers = [];
  if (ownCtx) {
    ownCtx.close().catch(() => {});
    ownCtx = null;
    setAudioSession('auto');
  }
  if (!current) return;
  const src = current;
  current = null;
  src.onended = null;
  try {
    src.stop();
  } catch {
    /* schon beendet */
  }
  src.disconnect();
}

/** Spielt die Folge ab; onNote(i), sobald Ton i beginnt (Anzeige); onEnd nur, wenn sie zu Ende lief. Rückgabe: Dauer in Sekunden oder 0 (kein Audio bereit). */
export function playSequence(midis, { noteSec = 0.8, a4, onNote, onEnd } = {}) {
  stopPlayback();
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return 0;
  const samples = renderSequence(midis, { sampleRate: ctx.sampleRate, noteSec, a4 });
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.copyToChannel(samples, 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.onended = () => {
    if (current !== src) return;
    current = null;
    src.disconnect();
    onEnd?.();
  };
  current = src;
  src.start();
  if (onNote) noteTimers = midis.map((_, i) => setTimeout(() => onNote(i), (LEAD_SEC + i * noteSec) * 1000));
  return buffer.duration;
}

/**
 * Folge ohne Mikrofon abspielen (direkt aus einem Tipp heraus aufrufen). slots = Länge in Tönen
 * samt Pause am Ende, loop = endlos. onNote(i | null) folgt der Audiouhr (null = Pause).
 */
export function playAlone(midis, { noteSec, a4, slots = midis.length, loop = false, onNote, onEnd }) {
  stopPlayback();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  setAudioSession('playback');
  const ctx = new AC();
  ownCtx = ctx;
  ctx.resume().catch(() => {});
  const samples = renderSequence(midis, { sampleRate: ctx.sampleRate, noteSec, a4 });
  const lead = Math.round(LEAD_SEC * ctx.sampleRate);
  const buffer = ctx.createBuffer(1, lead + slots * Math.round(noteSec * ctx.sampleRate), ctx.sampleRate);
  buffer.copyToChannel(samples, 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = loop;
  src.loopStart = lead / ctx.sampleRate;
  src.loopEnd = buffer.duration;
  src.connect(ctx.destination);
  src.onended = () => {
    if (current !== src) return;
    stopPlayback();
    onEnd?.();
  };
  current = src;
  const startAt = ctx.currentTime;
  src.start();
  let last;
  noteTimers = [
    setInterval(() => {
      const pos = ctx.currentTime - startAt - (ctx.outputLatency || 0) - LEAD_SEC;
      const i = pos < 0 ? null : Math.floor(pos / noteSec) % slots;
      const shown = i != null && i < midis.length ? i : null;
      if (shown !== last) onNote?.((last = shown));
    }, 25),
  ];
  return true;
}
