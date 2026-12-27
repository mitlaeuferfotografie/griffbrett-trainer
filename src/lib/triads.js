// Triaden: Dur-/Moll-Dreiklänge in enger Lage auf drei benachbarten Saiten, in drei Umkehrungen.
// Lerneinheit = Form (Tongeschlecht × Saitengruppe × Umkehrung), Schlüssel "<major|minor>:<Gruppe>:<Umkehrung>"
// (nie ändern). Der Grundton wechselt zufällig, wie bei den Intervallen.
// Das Mikrofon hört nur Tonhöhen: Ob wirklich die gefragten Saiten gespielt werden, ist nicht prüfbar.
import { status, STATUS_ORDER } from './srs.js';
import { UNLOCK_WIRD, UNLOCK_SITZT } from './curriculum.js';
import { QUALITIES, cagedPositions } from './caged.js';
import { pcName } from './notes.js';

/** Fehltöne zwischen den drei Tönen, bei denen die Aufgabe noch als richtig gilt. */
export const TRIAD_MAX_MISSES = 1;
/** Zeitgrenzen: Lage finden und alle drei Töne einzeln spielen. */
export const TRIAD_FAST_SEC = 6;
export const TRIAD_SLOW_SEC = 15;
export const TRIAD_FRET_LIMIT = 15;

// top: Abstand der höchsten Saite der Gruppe zur höchsten Saite; steps: nötige Saitenabstände
export const STRING_SETS = [
  { id: 'GHE', top: 0, steps: [4, 5] },
  { id: 'DGH', top: 1, steps: [5, 4] },
  { id: 'ADG', top: 2, steps: [5, 5] },
  { id: 'EAD', top: 3, steps: [5, 5] },
];

export const INVERSIONS = [
  { id: 0, label: 'Grundstellung', bass: 'Grundton unten' },
  { id: 1, label: '1. Umkehrung', bass: 'Terz unten' },
  { id: 2, label: '2. Umkehrung', bass: 'Quinte unten' },
];

export const TRIAD_GROUPS = [
  { id: 't1', quality: 'major', sets: ['GHE', 'DGH'], label: 'Dur auf den hohen Saiten' },
  { id: 't2', quality: 'minor', sets: ['GHE', 'DGH'], label: 'Moll auf den hohen Saiten' },
  { id: 't3', quality: 'major', sets: ['ADG', 'EAD'], label: 'Dur auf den tiefen Saiten' },
  { id: 't4', quality: 'minor', sets: ['ADG', 'EAD'], label: 'Moll auf den tiefen Saiten' },
];

const mod12 = (x) => ((x % 12) + 12) % 12;

/** Saitenindizes der Gruppe (tief → hoch) oder null, wenn die Stimmung dort nicht passt (z. B. Drop D: E-A-D). */
export function setStrings(strings, setId) {
  const set = STRING_SETS.find((x) => x.id === setId);
  const hi = strings.length - 1 - set.top;
  if (hi < 2) return null;
  const idx = [hi - 2, hi - 1, hi];
  return idx.slice(1).every((s, i) => strings[s] - strings[s - 1] === set.steps[i]) ? idx : null;
}

/** „G-H-E“ in der gewählten Tonnamen-Schreibweise */
export function setLabel(strings, setId, names) {
  const idx = setStrings(strings, setId);
  return idx ? idx.map((s) => pcName(mod12(strings[s]), names)).join('-') : setId;
}

export function triadKey(quality, set, inversion) {
  return `${quality}:${set}:${inversion}`;
}

export function parseTriadKey(key) {
  const [quality, set, inversion] = key.split(':');
  return { quality, set, inversion: Number(inversion) };
}

/**
 * Alle Lagen einer Form für einen Grundton, tiefste zuerst (Bund 0 … fretMax).
 * [{ notes: [{ string, fret, midi, semis }] (aufwärts), lo, hi }]
 */
export function triadPositions(strings, { quality, set, inversion }, rootPc, fretMax = TRIAD_FRET_LIMIT) {
  const idx = setStrings(strings, set);
  if (!idx) return [];
  const triad = QUALITIES[quality].triad;
  const semis = [0, 1, 2].map((i) => triad[(inversion + i) % 3]);
  const out = [];
  for (let f = mod12(rootPc + semis[0] - strings[idx[0]]); f <= fretMax; f += 12) {
    let midi = strings[idx[0]] + f;
    const notes = semis.map((sm, i) => {
      if (i) midi += mod12(sm - semis[i - 1]);
      return { string: idx[i], fret: midi - strings[idx[i]], midi, semis: sm };
    });
    const frets = notes.map((n) => n.fret);
    const lo = Math.min(...frets);
    const hi = Math.max(...frets);
    // Liegt die tiefste Variante teils unter dem Sattel, gilt erst die Oktave darüber
    if (lo >= 0 && hi <= fretMax) out.push({ notes, lo, hi });
  }
  return out;
}

/** CAGED-Form, deren Griff alle drei Töne enthält (oder null). */
export function cagedShapeOf(strings, quality, rootPc, notes) {
  const hit = cagedPositions(strings, rootPc, quality, 24).find((p) => notes.every((n) => p.grip.some((g) => g.string === n.string && g.fret === n.fret)));
  return hit ? hit.id : null;
}

/** Lerneinheiten der ersten `unlocked` Gruppen; Saitengruppen, die nicht zur Stimmung passen, fehlen. */
export function triadUnits(strings, unlocked) {
  const out = [];
  TRIAD_GROUPS.slice(0, unlocked).forEach((g, gi) => {
    for (const set of g.sets) {
      if (!setStrings(strings, set)) continue;
      for (const inv of INVERSIONS) out.push({ key: triadKey(g.quality, set, inv.id), quality: g.quality, set, inversion: inv.id, group: gi });
    }
  });
  return out;
}

function share(list, units, min) {
  if (!list.length) return 0;
  return list.filter((u) => STATUS_ORDER[status(units[u.key])] >= STATUS_ORDER[min]).length / list.length;
}

export function computeTriadsUnlocked(strings, units, stored = 1) {
  let n = Math.max(1, stored || 1);
  while (n < TRIAD_GROUPS.length) {
    const list = triadUnits(strings, n);
    if (share(list, units, 'wird') >= UNLOCK_WIRD && share(list, units, 'sitzt') >= UNLOCK_SITZT) n++;
    else break;
  }
  return n;
}

export function triadUnlockProgress(strings, units, unlocked) {
  if (unlocked >= TRIAD_GROUPS.length) return null;
  const list = triadUnits(strings, unlocked);
  return { next: TRIAD_GROUPS[unlocked], value: Math.min(1, share(list, units, 'wird') / UNLOCK_WIRD, share(list, units, 'sitzt') / UNLOCK_SITZT) };
}

/** Konkrete Aufgabe mit zufälligem Grundton; options = gleichwertige Lagen (Oktaven), beide zählen. */
export function makeTriadTask(strings, unit, kind, rand = Math.random) {
  const rootPc = Math.floor(rand() * 12);
  const options = triadPositions(strings, unit, rootPc);
  if (!options.length) return null;
  return { key: unit.key, kind, quality: unit.quality, set: unit.set, inversion: unit.inversion, rootPc, options };
}

/**
 * Einen gespielten Ton werten. state = { option: null | Index, index } (index = nächster erwarteter Ton).
 * Der erste Ton legt die Lage fest. Rückgabe: { result, state }
 *   'hit' | 'done' | 'search' (Suchton vor dem ersten Treffer) | 'echo' (schon gespielter Ton klingt nach) | 'miss'
 */
export function stepTriad(task, state, midi) {
  if (state.option == null) {
    const option = task.options.findIndex((o) => o.notes[0].midi === midi);
    return option < 0 ? { result: 'search', state } : { result: 'hit', state: { option, index: 1 } };
  }
  const { notes } = task.options[state.option];
  if (notes[state.index].midi === midi) {
    const index = state.index + 1;
    return { result: index >= notes.length ? 'done' : 'hit', state: { ...state, index } };
  }
  return { result: notes.slice(0, state.index).some((n) => n.midi === midi) ? 'echo' : 'miss', state };
}

/** Töne, die als Nächstes richtig sind. */
export function expectedMidis(task, state) {
  return state.option == null ? task.options.map((o) => o.notes[0].midi) : [task.options[state.option].notes[state.index]?.midi];
}
