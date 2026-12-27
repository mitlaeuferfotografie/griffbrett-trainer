import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STRING_SETS, INVERSIONS, TRIAD_GROUPS, TRIAD_FRET_LIMIT, setStrings, setLabel, triadPositions, triadUnits, cagedShapeOf,
  computeTriadsUnlocked, triadUnlockProgress, makeTriadTask, stepTriad, expectedMidis, parseTriadKey, triadKey,
} from '../src/lib/triads.js';
import { getTuning } from '../src/lib/tunings.js';
import { QUALITIES } from '../src/lib/caged.js';
import { normalizeProgress } from '../src/lib/stats.js';
import { applyAnswer } from '../src/lib/srs.js';

const std = getTuning('std-6').strings;
const frets = (set, quality, inversion, root) => triadPositions(std, { set, quality, inversion }, root).map((o) => o.notes.map((n) => n.fret));

test('Triaden: bekannte Griffe in C-Dur und a-Moll', () => {
  // C-Dur auf G-H-E: offene Lage (0-1-0), Bund 5-5-3, Bund 9-8-8
  assert.deepEqual(frets('GHE', 'major', 2, 0), [[0, 1, 0], [12, 13, 12]]);
  assert.deepEqual(frets('GHE', 'major', 0, 0), [[5, 5, 3]]);
  assert.deepEqual(frets('GHE', 'major', 1, 0), [[9, 8, 8]]);
  // C-Dur auf A-D-G, Grundstellung: 3-2-0
  assert.deepEqual(frets('ADG', 'major', 0, 0)[0], [3, 2, 0]);
  // a-Moll auf D-G-H, Grundstellung 7-5-5 und 2. Umkehrung 2-2-1
  assert.deepEqual(frets('DGH', 'minor', 0, 9), [[7, 5, 5]]);
  assert.deepEqual(frets('DGH', 'minor', 2, 9)[0], [2, 2, 1]);
});

test('Triaden: jede Form in jeder Tonart spielbar, enge Lage, richtige Töne', () => {
  for (const id of ['std-6', 'std-7', 'drop-d-6', 'drop-a-7']) {
    const strings = getTuning(id).strings;
    for (const unit of triadUnits(strings, TRIAD_GROUPS.length)) {
      for (let root = 0; root < 12; root++) {
        const options = triadPositions(strings, unit, root);
        assert.ok(options.length >= 1, `${id} ${unit.key} ${root}`);
        for (const o of options) {
          assert.ok(o.lo >= 0 && o.hi <= TRIAD_FRET_LIMIT && o.hi - o.lo <= 4);
          assert.ok(o.notes[2].midi - o.notes[0].midi < 12);
          for (const n of o.notes) assert.equal(strings[n.string] + n.fret, n.midi);
          assert.deepEqual(o.notes.map((n) => (n.midi - root) % 12).sort((a, b) => a - b), QUALITIES[unit.quality].triad);
          assert.equal(o.notes[0].semis, QUALITIES[unit.quality].triad[unit.inversion]);
        }
      }
    }
  }
});

test('Triaden: Saitengruppen passen sich der Stimmung an', () => {
  assert.equal(setLabel(std, 'GHE', { naming: 'de' }), 'G-H-E');
  assert.equal(setStrings(getTuning('drop-d-6').strings, 'EAD'), null);
  assert.deepEqual(setStrings(getTuning('std-7').strings, 'EAD'), [1, 2, 3]);
  assert.equal(triadUnits(std, 4).length, 2 * STRING_SETS.length * INVERSIONS.length);
  assert.equal(triadUnits(getTuning('drop-d-6').strings, 4).length, 18);
  assert.deepEqual(parseTriadKey(triadKey('minor', 'DGH', 2)), { quality: 'minor', set: 'DGH', inversion: 2 });
});

test('Triaden: Bezug zur CAGED-Form', () => {
  const o = triadPositions(std, { set: 'GHE', quality: 'major', inversion: 0 }, 0)[0];
  assert.equal(cagedShapeOf(std, 'major', 0, o.notes), 'A');
});

test('Triaden: Ablauf – Suchtöne frei, Nachklang kein Fehler, Fehlton zählt, beide Oktaven gelten', () => {
  const task = { options: triadPositions(std, { set: 'GHE', quality: 'major', inversion: 2 }, 0) }; // 55-60-64 / 67-72-76
  let s = { option: null, index: 0 };
  assert.deepEqual(expectedMidis(task, s), [55, 67]);
  assert.equal(stepTriad(task, s, 58).result, 'search');
  let r = stepTriad(task, s, 67);
  assert.deepEqual(r, { result: 'hit', state: { option: 1, index: 1 } });
  s = r.state;
  assert.equal(stepTriad(task, s, 67).result, 'echo');
  assert.equal(stepTriad(task, s, 60).result, 'miss'); // falsche Oktave
  s = stepTriad(task, s, 72).state;
  assert.deepEqual(expectedMidis(task, s), [76]);
  assert.equal(stepTriad(task, s, 76).result, 'done');
});

test('Triaden: Freischaltung und Lernstand', () => {
  const now = new Date(2026, 11, 27, 12).getTime();
  assert.deepEqual(normalizeProgress({}).triads, { units: {}, unlocked: 1 });
  assert.equal(computeTriadsUnlocked(std, {}, 1), 1);
  let u = null;
  for (let d = 0; d < 3; d++) u = applyAnswer(u, { correct: true, rt: 2, now: now + d * 86400000 });
  const units = Object.fromEntries(triadUnits(std, 1).map((x) => [x.key, u]));
  assert.equal(computeTriadsUnlocked(std, units, 1), 2);
  assert.equal(triadUnlockProgress(std, units, 4), null);
  const t = makeTriadTask(std, triadUnits(std, 1)[0], 'new', () => 0.5);
  assert.equal(t.rootPc, 6);
  assert.ok(t.options.length);
});
