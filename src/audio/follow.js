// Mithören bei einer bekannten Tonfolge (Muster, Licks). Anders als beim freien Spiel ist klar,
// welcher Ton kommen soll: Dafür genügen zwei passende Messungen. Wird ein Ton überhört (klingt
// ineinander, sehr schnell), geht es beim nächsten weiter, statt hängen zu bleiben (maxSkip).
// Reine Logik → in Node testbar. Gedacht für den schnellen Modus (Messung alle 16 ms).
import { freqToMidi } from '../lib/notes.js';
import { rmsToDb } from './detector.js';

export const FOLLOW_DEFAULTS = {
  minDb: -75,
  minClarity: 0.72,
  toleranceSemis: 0.45,
  hitFrames: 2,
  floorDb: 12,
  peakRelDb: 24,
  minGapMs: 0, // frühester Abstand zum vorigen Treffer (gegen Raumhall), z. B. 40 % des Notenwerts
  wrongHoldMs: 300, // so lange muss ein falscher Ton stehen, bis er zählt
};

/**
 * midis: erwartete Folge, maxSkip: so viele überhörte Töne darf es auf einmal überspringen (0 = streng).
 * update(frame) → { db, hit: { index, time, skipped } | null, wrong: MIDI | null, done }
 */
export function createFollower(midis, { maxSkip = 2, a4 = 440, ...options } = {}) {
  const o = { ...FOLLOW_DEFAULTS, ...options };
  const lowest = Math.min(...midis) - 5; // tiefer liegt nur Brummen
  let index;
  let floor = -90;
  let peak = -120;
  let run; // Messungen in Folge: { midi, count, since, counted }
  let lastHit; // Zeitpunkt des letzten Treffers
  let sounding; // zuletzt gewerteter Ton, klingt noch

  function reset() {
    index = 0;
    run = null;
    sounding = null;
    lastHit = -Infinity;
  }
  reset();

  function update(frame) {
    const db = rmsToDb(frame.rms);
    floor = db < floor ? db : floor + 0.025;
    const none = { db, hit: null, wrong: null, done: index >= midis.length };
    if (none.done) return none;
    const m = frame.freq == null ? null : freqToMidi(frame.freq, a4);
    const ok = m != null && frame.clarity >= o.minClarity && db >= o.minDb && db >= floor + o.floorDb && db >= peak - o.peakRelDb && m >= lowest;
    peak = ok ? Math.max(db, peak - 0.05) : peak - 0.05;
    if (!ok) {
      // einzelne unklare Messungen (Anschlag, Übergang) unterbrechen nicht sofort
      if (run && ++run.gap > 2) run = null;
      return none;
    }
    const near = Math.round(m);
    if (Math.abs(m - near) > o.toleranceSemis) return none;
    if (run && run.midi === near) {
      run.count++;
      run.gap = 0;
    } else run = { midi: near, count: 1, since: frame.time, gap: 0, counted: false };
    if (sounding != null && near !== sounding && run.count >= o.hitFrames) sounding = null;

    for (let k = 0; k <= maxSkip && index + k < midis.length; k++) {
      if (midis[index + k] !== near) continue;
      // Der noch klingende letzte Ton darf nicht als übernächster gelten (z. B. 12 – 17 – 12)
      if (near === sounding) break;
      if (run.count < o.hitFrames + k || frame.time < lastHit + o.minGapMs) break;
      const time = run.since < lastHit + o.minGapMs ? frame.time : run.since;
      const hit = { index: index + k, time, skipped: k };
      lastHit = time;
      index += k + 1;
      sounding = near;
      run.counted = true;
      return { db, hit, wrong: null, done: index >= midis.length };
    }
    if (!run.counted && near !== sounding && frame.time - run.since >= o.wrongHoldMs) {
      run.counted = true;
      return { ...none, wrong: near };
    }
    return none;
  }

  return { update, reset, get index() { return index; } };
}
