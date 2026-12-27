// CAGED-Weg: eine Form nach der anderen, mit wenigen Grundtönen und verblassender Hilfe,
// dazwischen die Übergänge zur Nachbarform, am Ende alle fünf Formen eines Akkords.
// Erst Dur, dann derselbe Weg in Moll. Stand in progress.caged.path = { at, step, help, done }.
//
// Hilfe (SHOW): ganze Form sichtbar → nur Grundtöne → nichts. Klappt eine Aufgabe nicht, kommt
// sie mit einer Stufe mehr Hilfe wieder; erst ohne Zusatzhilfe geht es weiter. Nichts wird zurückgestuft.
import { isDue } from './srs.js';
import { cagedKey, cagedPositions, makeCagedTask, parseCagedKey, playOrder, CAGED_FRET_LIMIT, CAGED_MAX_MISSES } from './caged.js';

export const SHOW = ['all', 'roots', 'none'];

// Grundtöne (Tonklassen) in bequemer Lage, nur Stammtöne
const ROOTS = { E: [7, 9, 0], A: [0, 2, 4], G: [9, 0, 2], C: [2, 4, 7], D: [4, 7, 9] };
const LINK_ROOTS = [0, 7];
const ORDER = [['E'], ['A'], ['G'], ['A', 'G'], ['G', 'E'], ['C'], ['C', 'A'], ['D'], ['E', 'D'], ['D', 'C'], ['E', 'C', 'G', 'D', 'A']];

export const CAGED_PATH = ['major', 'minor'].flatMap((quality) =>
  ORDER.map((shapes) => ({
    id: `${quality}:${shapes.join('-')}`,
    quality,
    shapes,
    kind: shapes.length === 1 ? 'form' : shapes.length === 2 ? 'link' : 'neck',
    label: shapes.length === 1 ? `${shapes[0]}-Form` : shapes.length === 2 ? `${shapes[0]} → ${shapes[1]}` : 'Alle fünf Formen',
  })),
);

export const newPath = () => ({ at: 0, step: 0, help: 0, done: [] });

/** Schritte einer Stufe: { shapes, rootPc, show (Index in SHOW) } */
export function pathSteps(stage) {
  if (stage.kind === 'form') {
    const [a, b, c] = ROOTS[stage.shapes[0]];
    return [[a, 0], [a, 1], [a, 2], [b, 1], [b, 2], [c, 1], [c, 2], [a, 2]].map(([rootPc, show]) => ({ shapes: stage.shapes, rootPc, show }));
  }
  const [a, b] = LINK_ROOTS;
  if (stage.kind === 'link') return [[a, 0], [a, 1], [a, 2], [b, 1], [b, 2]].map(([rootPc, show]) => ({ shapes: stage.shapes, rootPc, show }));
  return [[a, 1], [b, 2]].flatMap(([rootPc, show]) => stage.shapes.map((s) => ({ shapes: [s], rootPc, show })));
}

/** Erste Form aufwärts, die direkt darüber liegende abwärts; gleiche Töne am Übergang nur einmal. */
function linkTask(strings, quality, [from, to], rootPc) {
  const pos = cagedPositions(strings, rootPc, quality, CAGED_FRET_LIMIT);
  const i = pos.findIndex((p, k) => p.id === from && pos[k + 1]?.id === to);
  if (i < 0) return null;
  const up = playOrder(pos[i].arp);
  const down = playOrder(pos[i + 1].arp).reverse();
  const seq = [...up, ...down].filter((n, k, all) => !k || n.midi !== all[k - 1].midi);
  return { key: null, quality, shape: from, rootPc, pos: pos[i], pos2: pos[i + 1], seq };
}

/** Aktuelle Aufgabe des Wegs oder null (Weg zu Ende). */
export function pathTask(strings, path, opts = {}) {
  const stage = CAGED_PATH[path.at];
  if (!stage) return null;
  const steps = pathSteps(stage);
  const n = Math.min(path.step, steps.length - 1);
  const step = steps[n];
  const task =
    step.shapes.length === 2
      ? linkTask(strings, stage.quality, step.shapes, step.rootPc)
      : makeCagedTask(strings, { key: cagedKey(stage.quality, step.shapes[0], step.rootPc), quality: stage.quality, shape: step.shapes[0], rootPc: step.rootPc }, 'path', opts);
  if (!task) return null;
  return {
    ...task,
    kind: 'path',
    stage,
    stepNo: n + 1,
    steps: steps.length,
    show: SHOW[Math.max(0, step.show - path.help)],
    maxMisses: CAGED_MAX_MISSES + (task.pos2 ? 1 : 0),
  };
}

/** Nächste offene Stufe nach `at`, sonst die erste übersprungene, sonst das Ende. */
function nextOpen(done, at) {
  const open = CAGED_PATH.map((s, i) => i).filter((i) => !done.includes(CAGED_PATH[i].id));
  return open.find((i) => i > at) ?? open[0] ?? CAGED_PATH.length;
}

/** Nach einer Pause: gleicher Schritt, aber mit voller Hilfe; sie verblasst dann wieder. */
export function refreshPath(path) {
  const stage = CAGED_PATH[path.at];
  return stage ? { ...path, help: pathSteps(stage)[path.step]?.show ?? 0 } : path;
}

/** Nach einer Aufgabe: { path, stageDone (Stufe oder null) } */
export function advancePath(path, ok) {
  const stage = CAGED_PATH[path.at];
  if (!stage) return { path, stageDone: null };
  const steps = pathSteps(stage);
  if (!ok) return { path: { ...path, help: Math.min(steps[path.step].show, path.help + 1) }, stageDone: null };
  if (path.help > 0) return { path: { ...path, help: path.help - 1 }, stageDone: null };
  if (path.step + 1 < steps.length) return { path: { ...path, step: path.step + 1 }, stageDone: null };
  const done = [...new Set([...path.done, stage.id])];
  return { path: { at: nextOpen(done, path.at), step: 0, help: 0, done }, stageDone: stage };
}

/** Stufe selbst wählen (überspringen oder wiederholen). */
export const jumpTo = (path, at) => ({ ...path, at, step: 0, help: 0 });

/** Gruppen der freien Übung, die der Weg schon abdeckt (ganz Dur → 2, alles → 4). */
export function pathUnlocks(path) {
  const all = (q) => CAGED_PATH.filter((s) => s.quality === q).every((s) => path.done.includes(s.id));
  return all('major') ? (all('minor') ? 4 : 2) : 1;
}

/** Bereits geübte Einheiten (Schlüssel aus dem Lernstand), unabhängig von Gruppen. */
export function introducedCaged(units) {
  return Object.keys(units)
    .filter((k) => units[k].n > 0)
    .map((key) => ({ key, ...parseCagedKey(key), group: 0 }));
}

/** Fällige Wiederholungen aus Formen, die auf dem Weg schon geschafft sind. */
export function pathReviews(caged, now) {
  return introducedCaged(caged.units).filter((u) => caged.path.done.includes(`${u.quality}:${u.shape}`) && isDue(caged.units[u.key], now));
}
