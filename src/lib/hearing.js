// Hören → Spielen: Die App spielt vor, du spielst nach.
// Intervalle: Grundton (bekannt) + Zielton (nur zu hören), gespielt wird der Zielton. Lerneinheit =
//   Abstand in Halbtönen mit Vorzeichen, Schlüssel "<halbtöne>" (nie ändern), Lernstand progress.hearing.
// Phrasen: 3–6 Töne ab dem Grundton, ganz nachspielen. Länge passt sich an, zählt nicht im Lernstand.
import { status, STATUS_ORDER } from './srs.js';
import { UNLOCK_WIRD, UNLOCK_SITZT } from './curriculum.js';
import { INTERVAL_GROUPS } from './intervals.js';
import { getScale } from './scales.js';

/** Zeitgrenzen ab Ende des ersten Vorspielens. */
export const HEAR_FAST_SEC = 5;
export const HEAR_SLOW_SEC = 12;
/** Grundtöne A2 … G4: tiefere Töne gibt ein Handy-Lautsprecher kaum wieder. */
export const ROOT_MIN = 45;
export const ROOT_MAX = 67;
export const HEAR_FRETS = 15;

export const PHRASE_MIN = 3;
export const PHRASE_MAX = 6;
export const PHRASE_UP_AFTER = 3; // richtige in Folge bis zur nächsten Länge
export const PHRASE_MAX_MISSES = 1;

/** Lerneinheiten der ersten `unlocked` Gruppen (gleiche Reihenfolge wie bei den Griff-Formen), auf- und abwärts. */
export function hearingUnits(unlocked) {
  return INTERVAL_GROUPS.slice(0, unlocked).flatMap((g, group) =>
    g.semis.flatMap((deg) => [deg, deg === 12 ? -12 : deg - 12].map((semis) => ({ key: String(semis), semis, group }))),
  );
}

function share(list, units, min) {
  return list.filter((u) => STATUS_ORDER[status(units[u.key])] >= STATUS_ORDER[min]).length / list.length;
}

export function computeHearingUnlocked(units, stored = 1) {
  let n = Math.max(1, stored || 1);
  while (n < INTERVAL_GROUPS.length) {
    const list = hearingUnits(n);
    if (share(list, units, 'wird') >= UNLOCK_WIRD && share(list, units, 'sitzt') >= UNLOCK_SITZT) n++;
    else break;
  }
  return n;
}

export function hearingUnlockProgress(units, unlocked) {
  if (unlocked >= INTERVAL_GROUPS.length) return null;
  const list = hearingUnits(unlocked);
  return { next: INTERVAL_GROUPS[unlocked], value: Math.min(1, share(list, units, 'wird') / UNLOCK_WIRD, share(list, units, 'sitzt') / UNLOCK_SITZT) };
}

const between = (lo, hi, rand) => lo + Math.floor(rand() * (hi - lo + 1));

/** Tonumfang der Stimmung bis HEAR_FRETS */
function compass(strings) {
  return [Math.min(...strings), Math.max(...strings) + HEAR_FRETS];
}

/** heard = vorgespielte Töne, seq = nachzuspielende Töne */
export function makeHearingTask(strings, unit, kind, rand = Math.random) {
  const [min, max] = compass(strings);
  const lo = Math.max(ROOT_MIN, min - Math.min(0, unit.semis));
  const hi = Math.min(ROOT_MAX, max - Math.max(0, unit.semis));
  const rootMidi = between(lo, hi, rand);
  return { type: 'interval', key: unit.key, kind, semis: unit.semis, rootMidi, heard: [rootMidi, rootMidi + unit.semis], seq: [rootMidi + unit.semis], maxMisses: 0 };
}

/**
 * Phrase ab dem Grundton: kleine Schritte (1–2 Skalentöne), kein Ton zweimal direkt hintereinander,
 * höchstens eine Quinte unter und eine Oktave über dem Grundton. Bis 4 Töne nur Pentatonik.
 */
export function makePhraseTask(strings, length, rand = Math.random) {
  const pool = length <= 4 ? ['pent-minor', 'pent-major'] : ['pent-minor', 'pent-major', 'minor', 'major'];
  const scale = getScale(pool[Math.floor(rand() * pool.length)]);
  const [min, max] = compass(strings);
  const n = scale.steps.length;
  const rootMidi = between(Math.max(ROOT_MIN, min + 7), Math.min(ROOT_MAX - 5, max - 12), rand);
  const toMidi = (i) => rootMidi + 12 * Math.floor(i / n) + scale.steps[((i % n) + n) % n];
  const seq = [rootMidi];
  let i = 0;
  while (seq.length < length) {
    const options = [-2, -1, 1, 2].map((d) => i + d).filter((k) => toMidi(k) >= rootMidi - 7 && toMidi(k) <= rootMidi + 12);
    i = options[Math.floor(rand() * options.length)];
    seq.push(toMidi(i));
  }
  return { type: 'phrase', scaleId: scale.id, rootMidi, heard: seq, seq, maxMisses: PHRASE_MAX_MISSES };
}

/**
 * Gespielten Ton werten: 'hit' | 'done' | 'miss' | 'echo'.
 * 'echo' = zählt nicht: der Grundton als Orientierung (Intervalle) oder der vorige Ton klingt nach.
 */
export function stepHearing(task, index, midi) {
  if (midi === task.seq[index]) return index + 1 >= task.seq.length ? 'done' : 'hit';
  if (index > 0 ? midi === task.seq[index - 1] : task.type === 'interval' && midi === task.rootMidi) return 'echo';
  return 'miss';
}

/** Phrasenlänge anpassen: { len, streak, best } */
export function applyPhrase(state, correct) {
  const s = { len: PHRASE_MIN, streak: 0, best: 0, ...(state || {}) };
  if (!correct) return { ...s, len: Math.max(PHRASE_MIN, s.len - 1), streak: 0 };
  const best = Math.max(s.best, s.len);
  if (s.streak + 1 >= PHRASE_UP_AFTER && s.len < PHRASE_MAX) return { len: s.len + 1, streak: 0, best };
  return { ...s, streak: s.streak + 1, best };
}
