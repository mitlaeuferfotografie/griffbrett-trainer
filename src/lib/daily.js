// Tagesrunde: Töne, Intervalle, CAGED und (ab 10 Minuten) Triaden in einer Session, als Blöcke nacheinander.
// Jeder Bereich bekommt mindestens MIN_BLOCK_SEC, der Rest geht dorthin, wo am meisten fällig ist
// (gewichtet mit der typischen Dauer einer Aufgabe). Der Lernstand bleibt je Bereich getrennt.
import { isDue } from './srs.js';
import { buildGroups, computeUnlocked, activePositions } from './curriculum.js';
import { activeShapes, computeIntervalUnlocked } from './intervals.js';
import { triadUnits, computeTriadsUnlocked } from './triads.js';
import { introducedCaged } from './cagedpath.js';
import { cagedBase, cagedUnits, computeCagedUnlocked } from './caged.js';

export const MIN_BLOCK_SEC = 60;
const STEP_SEC = 30;
const MAX_DUE = 20; // mehr Rückstand verschiebt die Zeit nicht weiter
const BASE_TASKS = 2; // Grundgewicht, damit auch neue Bereiche Zeit bekommen

export const DAILY_AREAS = [
  { id: 'notes', label: 'Töne', title: 'Ton finden', taskSec: 5 },
  { id: 'intervals', label: 'Intervalle', title: 'Intervalle', taskSec: 10 },
  { id: 'caged', label: 'CAGED', title: 'CAGED', taskSec: 20, mic: true },
  { id: 'triads', label: 'Triaden', title: 'Triaden', taskSec: 12, mic: true, minMinutes: 10 },
];

/** Bereits eingeführte Einheiten, die heute dran sind. */
export function dueCount(positions, units, now) {
  return positions.filter((p) => units[p.key] && units[p.key].n > 0 && isDue(units[p.key], now)).length;
}

/** Fällige (due) und bereits eingeführte (known) Einheiten je Bereich; Bereiche ohne Aufgaben (z. B. CAGED in Drop-Stimmung) fehlen. */
export function dailyLoads({ settings, progress, tuning, now }) {
  const { strings, id } = tuning;
  const { fretMax, intervalDir: dir } = settings;
  const groups = buildGroups(strings);
  const manual = settings.groupMode === 'manual' ? settings.manualGroups : null;
  const iv = progress.intervals;
  const positions = {
    notes: activePositions(groups, strings, fretMax, { unlocked: computeUnlocked(groups, strings, fretMax, progress.units, progress.unlocked[id] || 1), manual }),
    intervals: activeShapes(strings, computeIntervalUnlocked(strings, iv.units, iv.unlocked[id] || 1, dir), dir),
    caged: cagedBase(strings) == null ? [] : cagedUnits(computeCagedUnlocked(progress.caged.units, progress.caged.unlocked)),
    triads: triadUnits(strings, computeTriadsUnlocked(strings, progress.triads.units, progress.triads.unlocked)),
  };
  const units = { notes: progress.units, intervals: iv.units, caged: progress.caged.units, triads: progress.triads.units };
  return DAILY_AREAS.filter((a) => positions[a.id].length).map((a) => ({ id: a.id, due: dueCount(positions[a.id], units[a.id], now), known: a.id === 'caged' ? introducedCaged(units.caged).length : positions[a.id].filter((p) => units[a.id][p.key]?.n > 0).length }));
}

/** Zeit auf die Bereiche verteilen: [{ id, label, title, due, mic, sec }], Summe = minutes. mic: nur mit Mikrofon möglich. */
export function planDaily(loads, minutes) {
  const areas = loads.map((l) => ({ ...DAILY_AREAS.find((a) => a.id === l.id), due: l.due })).filter((a) => minutes >= (a.minMinutes || 0));
  if (!areas.length) return [];
  const free = Math.max(0, (minutes * 60 - areas.length * MIN_BLOCK_SEC) / STEP_SEC);
  const weights = areas.map((a) => a.taskSec * (BASE_TASKS + Math.min(MAX_DUE, a.due)));
  const total = weights.reduce((x, y) => x + y, 0);
  const exact = weights.map((w) => (w / total) * free);
  const steps = exact.map(Math.floor);
  const rest = free - steps.reduce((x, y) => x + y, 0);
  // Größte Reste zuerst auffüllen
  exact
    .map((e, i) => [e - steps[i], i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, rest)
    .forEach(([, i]) => steps[i]++);
  return areas.map(({ id, label, title, due, mic = false }, i) => ({ id, label, title, due, mic, sec: MIN_BLOCK_SEC + steps[i] * STEP_SEC }));
}
