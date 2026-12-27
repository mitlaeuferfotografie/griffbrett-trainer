// „Aus dem Kopf“: CAGED ohne Gitarre. Gefragt ist z. B. „C-Dur · A-Form“, angetippt werden aus dem
// Gedächtnis die Grundtöne der Form, später die ganze Form. Gezeigt wird vorher nichts.
// Stand je Form in progress.caged.head = { '<major|minor>:<Form>': richtig getippte Grundton-Aufgaben }.
// Zählt nicht in progress.caged.units: Getipptes ist noch nicht gespielt.
import { cagedPositions } from './caged.js';
import { introducedCaged } from './cagedpath.js';

export const HEAD_TASKS = 10;
export const HEAD_FRETS = 12;
export const WHOLE_AFTER = 3; // so oft Grundtöne richtig, dann auch die ganze Form
const RETRY_GAP = 2;
const ROOTS = [0, 2, 4, 5, 7, 9, 11];

const pickOne = (list, rand) => list[Math.floor(rand() * list.length)];

/** Formen, die schon gespielt wurden; ganz am Anfang die erste des Wegs. */
export function headForms(caged) {
  const played = introducedCaged(caged.units).map((u) => `${u.quality}:${u.shape}`);
  const done = caged.path.done.filter((id) => /^(major|minor):[CAGED]$/.test(id));
  const forms = [...new Set([...done, ...played])];
  return forms.length ? forms : ['major:E'];
}

/** Aufgabe oder null. Nur gegriffene Lagen bis Bund 12 – so gibt es jede Form genau einmal. */
export function makeHeadTask(strings, form, rootPc, part) {
  const [quality, shape] = form.split(':');
  const pos = cagedPositions(strings, rootPc, quality, HEAD_FRETS + 3).find((p) => p.id === shape && p.shift > 0 && p.hi <= HEAD_FRETS);
  if (!pos) return null;
  return { form, quality, shape, rootPc, part, pos, targets: part === 'roots' ? pos.arp.filter((n) => n.semis === 0) : pos.arp };
}

export const createHeadRound = () => ({ asked: 0, last: null, retry: [] });

/** Nächste Aufgabe: Falsches nach zwei anderen noch einmal, sonst zufällig ohne direkte Wiederholung. */
export function nextHeadTask(strings, caged, round, rand = Math.random) {
  const due = round.retry.find((r) => r.at <= round.asked);
  if (due) return due.task;
  const id = (t) => `${t.form}:${t.rootPc}`;
  const all = headForms(caged).flatMap((form) => ROOTS.map((r) => makeHeadTask(strings, form, r, 'roots')).filter(Boolean));
  const fresh = all.filter((t) => id(t) !== round.last);
  const forms = [...new Set(fresh.map((t) => t.form))];
  if (!forms.length) return null;
  const form = pickOne(forms, rand);
  const t = pickOne(fresh.filter((x) => x.form === form), rand);
  const whole = (caged.head[form] || 0) >= WHOLE_AFTER && rand() < 0.6;
  return whole ? makeHeadTask(strings, form, t.rootPc, 'whole') : t;
}

/** taps: Set aus 'Saite:Bund' → { correct, hits, missed, wrong } (jeweils 'Saite:Bund') */
export function judgeHead(task, taps) {
  const want = task.targets.map((n) => `${n.string}:${n.fret}`);
  const hits = want.filter((k) => taps.has(k));
  const missed = want.filter((k) => !taps.has(k));
  const wrong = [...taps].filter((k) => !want.includes(k));
  return { correct: !missed.length && !wrong.length, hits, missed, wrong };
}

export function advanceHead(round, task, correct) {
  const asked = round.asked + 1;
  const retry = round.retry.filter((r) => r.task !== task);
  if (!correct) retry.push({ task, at: asked + RETRY_GAP });
  return { asked, last: `${task.form}:${task.rootPc}`, retry };
}

/** Falsches kostet nichts, richtige Grundtöne schalten nach und nach die ganze Form frei. */
export function recordHead(head, task, correct) {
  return correct && task.part === 'roots' ? { ...head, [task.form]: (head[task.form] || 0) + 1 } : head;
}
