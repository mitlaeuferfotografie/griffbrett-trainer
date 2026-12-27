import test from 'node:test';
import assert from 'node:assert/strict';
import { headForms, makeHeadTask, createHeadRound, nextHeadTask, judgeHead, advanceHead, recordHead, WHOLE_AFTER } from '../src/lib/cagedhead.js';
import { newPath } from '../src/lib/cagedpath.js';
import { newUnit } from '../src/lib/srs.js';
import { getTuning } from '../src/lib/tunings.js';

const STD = getTuning('std-6').strings;
const caged = (over = {}) => ({ units: {}, unlocked: 1, path: newPath(), head: {}, ...over });
const taps = (t) => new Set(t.targets.map((n) => `${n.string}:${n.fret}`));

test('Aus dem Kopf: nur gespielte Formen, am Anfang die E-Form', () => {
  assert.deepEqual(headForms(caged()), ['major:E']);
  const c = caged({ path: { ...newPath(), done: ['major:E', 'major:A', 'major:A-G'] }, units: { 'minor:E:9': { ...newUnit(0), n: 1 } } });
  assert.deepEqual(headForms(c), ['major:E', 'major:A', 'minor:E']);
});

test('Aufgaben: jede Form in mehreren Lagen, gegriffen, bis Bund 12, mindestens zwei Grundtöne', () => {
  for (const strings of [STD, getTuning('std-7', 7).strings]) {
    for (const q of ['major', 'minor']) for (const s of ['C', 'A', 'G', 'E', 'D']) {
      const list = [0, 2, 4, 5, 7, 9, 11].map((r) => makeHeadTask(strings, `${q}:${s}`, r, 'roots')).filter(Boolean);
      assert.ok(list.length >= 3, `${q}:${s} ${list.length}`);
      for (const t of list) {
        assert.ok(t.targets.length >= 2 && t.targets.every((n) => n.semis === 0 && n.fret <= 12), `${q}:${s}:${t.rootPc}`);
      }
    }
  }
});

test('Bewertung: vollständig, fehlend, falsch', () => {
  const t = makeHeadTask(STD, 'major:A', 0, 'roots'); // C-Dur, A-Form: A-Saite 3, G-Saite 5
  assert.deepEqual([...taps(t)].sort(), ['1:3', '3:5']);
  assert.equal(judgeHead(t, taps(t)).correct, true);
  assert.deepEqual(judgeHead(t, new Set(['1:3', '0:8'])), { correct: false, hits: ['1:3'], missed: ['3:5'], wrong: ['0:8'] });
});

test('Runde: Falsches kommt nach zwei anderen wieder, nie zweimal dieselbe direkt', () => {
  const c = caged();
  let r = createHeadRound();
  const first = nextHeadTask(STD, c, r);
  r = advanceHead(r, first, false);
  for (let i = 0; i < 2; i++) {
    const t = nextHeadTask(STD, c, r);
    assert.notEqual(t, first);
    assert.notEqual(`${t.form}:${t.rootPc}`, r.last);
    r = advanceHead(r, t, true);
  }
  assert.equal(nextHeadTask(STD, c, r), first);
  assert.equal(advanceHead(r, first, true).retry.length, 0);
});

test('Ganze Form erst nach drei richtigen Grundton-Aufgaben; Fehler kosten nichts', () => {
  const t = makeHeadTask(STD, 'major:E', 7, 'roots');
  let head = {};
  assert.equal(nextHeadTask(STD, caged({ head }), createHeadRound(), () => 0).part, 'roots');
  for (let i = 0; i < WHOLE_AFTER; i++) head = recordHead(head, t, true);
  assert.deepEqual(recordHead(head, t, false), head);
  const whole = nextHeadTask(STD, caged({ head }), createHeadRound(), () => 0);
  assert.equal(whole.part, 'whole');
  assert.ok(whole.targets.length >= 7);
});
