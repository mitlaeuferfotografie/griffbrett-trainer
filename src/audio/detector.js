// Macht aus einzelnen Messungen (ca. 60 pro Sekunde) stabile Töne.
// Reine Logik ohne Browser-Abhängigkeit → in Node testbar.
//
// - Pegelschwelle: leise Frames (Raumrauschen) zählen nicht.
// - Stabilitätsfenster: Ein Ton gilt erst als erkannt, wenn `stableFrames`
//   Messungen hintereinander innerhalb von ±toleranceCents liegen.
// - Oktavausreißer (einzelne Frames genau ±12/±24 Halbtöne daneben) werden
//   übersprungen, statt den Ton zu unterbrechen.
// - Anschlag (Pegelsprung) startet die Erkennung neu, damit derselbe Ton beim
//   erneuten Anschlagen wieder als Ereignis gemeldet wird.
import { freqToMidi } from '../lib/notes.js';

export const TRACKER_DEFAULTS = {
  minDb: -75,
  minClarity: 0.8,
  stableFrames: 4,
  toleranceCents: 40,
  releaseFrames: 10,
  historySize: 8,
  onsetDb: 9,
  onsetWindow: 6,
  onsetRefractoryMs: 150,
  minRepeatMs: 0, // gleicher Ton innerhalb dieser Zeit wird nicht erneut gemeldet
  adaptiveFloorDb: 0, // > 0: Ton muss so viel über dem mitlaufend gemessenen Raumpegel liegen
  peakRelDb: 0, // > 0: Ton darf höchstens so viel leiser sein als das zuletzt Gespielte (gegen Mitschwingen)
};

/**
 * Profil für Übungen mit richtig/falsch (Ton finden, Tonlauf …): mitschwingende Leersaiten und
 * Raumgeräusche sollen keine Antwort auslösen. Ein Ton muss 12 dB über dem Raumpegel liegen und
 * darf höchstens 20 dB leiser sein als der zuletzt gespielte (Spitzenpegel klingt ca. 3 dB/s ab).
 */
export const TRACKER_ANSWER = {
  adaptiveFloorDb: 12,
  peakRelDb: 20,
  minRepeatMs: 150,
};

export function rmsToDb(rms) {
  return rms > 0 ? 20 * Math.log10(rms) : -120;
}

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function createNoteTracker(options = {}) {
  const o = { ...TRACKER_DEFAULTS, ...options };
  let a4 = o.a4 ?? 440;
  let history = [];
  let outliers = 0;
  let invalid = 0;
  let stable = null; // { midi, midiFloat, since }
  let reattack = false;
  let lastOnset = -Infinity;
  let lastEvent = { midi: null, time: -Infinity };
  let floor = -90; // mitlaufender Raumpegel: folgt leisen Phasen schnell, steigt nur langsam
  let peak = -120; // Spitzenpegel des Gespielten, klingt langsam ab
  const recentDb = [];

  function reset() {
    history = [];
    outliers = 0;
    invalid = 0;
    stable = null;
    reattack = false;
    recentDb.length = 0;
  }

  /**
   * frame: { time (ms), freq (Hz|null), clarity (0…1), rms }
   * Rückgabe: { valid, midiFloat, db, stable, event, onset }
   *   event = { type: 'note', midi, midiFloat, time } genau einmal pro erkanntem Ton
   */
  function update(frame) {
    const db = rmsToDb(frame.rms);
    let onset = false;
    if (recentDb.length >= o.onsetWindow) {
      const floor = Math.min(...recentDb);
      if (db - floor >= o.onsetDb && db > o.minDb + 3 && frame.time - lastOnset > o.onsetRefractoryMs) {
        onset = true;
        lastOnset = frame.time;
        history = [];
        outliers = 0;
        reattack = true;
      }
    }
    // Raumpegel nachführen (fällt sofort, steigt ca. 1,5 dB pro Sekunde)
    floor = db < floor ? db : floor + 0.025;
    peak = Math.max(db, peak - 0.05);
    recentDb.push(db);
    if (recentDb.length > o.onsetWindow) recentDb.shift();

    const floorOk = (!o.adaptiveFloorDb || db >= floor + o.adaptiveFloorDb) && (!o.peakRelDb || db >= peak - o.peakRelDb);
    const valid = frame.freq != null && db >= o.minDb && floorOk && frame.clarity >= o.minClarity;
    if (!valid) {
      invalid++;
      if (invalid >= o.releaseFrames) {
        history = [];
        stable = null;
      }
      return { valid: false, midiFloat: null, db, stable, event: null, onset };
    }
    invalid = 0;

    const m = freqToMidi(frame.freq, a4);
    const tol = o.toleranceCents / 100;
    if (history.length) {
      const med = median(history);
      const diff = m - med;
      if (Math.abs(diff) > tol) {
        const octaves = Math.round(diff / 12);
        const isOctaveJump = octaves !== 0 && Math.abs(diff - octaves * 12) <= tol;
        if (isOctaveJump && outliers < o.stableFrames) {
          outliers++;
          return { valid: true, midiFloat: m, db, stable, event: null, onset };
        }
        history = [];
      }
    }
    outliers = 0;
    history.push(m);
    if (history.length > o.historySize) history.shift();

    let event = null;
    if (history.length >= o.stableFrames) {
      const recent = history.slice(-o.stableFrames);
      const med = median(recent);
      if (recent.every((x) => Math.abs(x - med) <= tol)) {
        const midi = Math.round(med);
        const midiFloat = median(history);
        if (!stable || stable.midi !== midi || reattack) {
          stable = { midi, midiFloat, since: frame.time };
          reattack = false;
          if (!(midi === lastEvent.midi && frame.time - lastEvent.time < o.minRepeatMs)) {
            event = { type: 'note', midi, midiFloat, time: frame.time };
            lastEvent = { midi, time: frame.time };
          }
        } else {
          stable = { ...stable, midiFloat };
        }
      }
    }
    return { valid: true, midiFloat: m, db, stable, event, onset };
  }

  return {
    update,
    reset,
    setA4: (v) => { a4 = v; reset(); },
    setMinDb: (v) => { o.minDb = v; },
    get options() { return { ...o, a4 }; },
  };
}

/** Notenverfolgung für freies Spiel (Improvisieren): Werte für Messungen im festen Abstand von ca. 16,7 ms. */
export const TRACKER_PHRASE = {
  minDb: -75,
  minClarity: 0.8,
  stableFrames: 3,
  steadyCents: 24, // so ruhig muss die Tonhöhe stehen; Bendings und Slides ziehen darüber hinweg
  holdCents: 65, // so weit darf ein klingender Ton schwanken (Vibrato), ohne als neuer zu gelten
  floorDb: 12, // Abstand zum Raumpegel
  peakRelDb: 26, // höchstens so viel leiser als das zuletzt Gespielte
  weakRelDb: 15, // darunter gilt ein Ton als schwach und muss länger ruhig stehen
  weakFrames: 7,
  gapFrames: 5, // so lange darf ein Ton aussetzen, ohne als beendet zu gelten
  lowest: 28, // tiefste Leersaite (MIDI); alles darunter ist Brummen
  highest: 90,
};

/**
 * update(frame) → { event, sounding }
 *   event = { type: 'note', midi, midiFloat, time } einmal pro neuem Ton
 *   sounding = MIDI des gerade klingenden Tons oder null (für die Dauer)
 */
export function createPhraseTracker(options = {}) {
  const o = { ...TRACKER_PHRASE, ...options };
  let a4 = o.a4 ?? 440;
  let history = [];
  let current = null;
  let gap = 0;
  let floor = -90;
  let peak = -120;

  function reset() {
    history = [];
    current = null;
    gap = 0;
    peak = -120;
  }

  function update(frame) {
    const db = rmsToDb(frame.rms);
    floor = db < floor ? db : floor + 0.025;
    const m = frame.freq == null ? null : freqToMidi(frame.freq, a4);
    const ok =
      m != null && frame.clarity >= o.minClarity && db >= o.minDb && db >= floor + o.floorDb && db >= peak - o.peakRelDb &&
      m >= o.lowest - 0.7 && m <= o.highest + 0.7;
    // Bezugspegel nur aus echten Tönen, klingt mit ca. 1 dB/s ab (Pausen bleiben geschützt)
    peak = ok ? Math.max(db, peak - 0.017) : peak - 0.017;
    if (!ok) {
      history = [];
      if (++gap >= o.gapFrames) current = null;
      return { event: null, sounding: current };
    }
    gap = 0;
    if (current != null && Math.abs(m - current) <= o.holdCents / 100) {
      history = [];
      return { event: null, sounding: current };
    }
    history.push(m);
    const need = db < peak - o.weakRelDb ? o.weakFrames : o.stableFrames;
    if (history.length > need) history.splice(0, history.length - need);
    if (history.length < need) return { event: null, sounding: current };
    const med = median(history);
    if (!history.every((x) => Math.abs(x - med) <= o.steadyCents / 100)) return { event: null, sounding: current };
    const midi = Math.round(med);
    history = [];
    if (midi === current) return { event: null, sounding: current };
    current = midi;
    return { event: { type: 'note', midi, midiFloat: med, time: frame.time }, sounding: current };
  }

  return { update, reset, get options() { return { ...o, a4 }; } };
}
