import test from 'node:test';
import assert from 'node:assert/strict';
import { planDaily, dailyLoads, MIN_BLOCK_SEC } from '../src/lib/daily.js';
import { normalizeProgress } from '../src/lib/stats.js';
import { DEFAULT_SETTINGS } from '../src/lib/storage.js';
import { getTuning } from '../src/lib/tunings.js';
import { applyAnswer, status } from '../src/lib/srs.js';
import { CAGED_FAST_SEC, CAGED_SLOW_SEC } from '../src/lib/caged.js';
import { makeIntervalTask, activeShapes } from '../src/lib/intervals.js';

const now = new Date(2026, 11, 27, 12).getTime();
const DAY = 86400000;
const sum = (plan) => plan.reduce((n, b) => n + b.sec, 0);
const loads = (n, i, c) => [{ id: 'notes', due: n }, { id: 'intervals', due: i }, { id: 'caged', due: c }];

test('Tagesrunde: Summe stimmt immer, jeder Bereich hat seine Mindestzeit', () => {
  for (const min of [3, 5, 10]) {
    for (const l of [loads(0, 0, 0), loads(40, 0, 0), loads(0, 12, 3), loads(7, 7, 7), loads(5, 2, 0).slice(0, 2)]) {
      const plan = planDaily(l, min);
      assert.equal(sum(plan), min * 60);
      assert.ok(plan.every((b) => b.sec >= MIN_BLOCK_SEC));
    }
  }
});

test('Tagesrunde: wo viel fällig ist, gibt es mehr Zeit', () => {
  const sec = (l) => Object.fromEntries(planDaily(l, 10).map((b) => [b.id, b.sec]));
  assert.ok(sec(loads(20, 0, 0)).notes > sec(loads(0, 0, 0)).notes);
  assert.ok(sec(loads(0, 15, 0)).intervals > sec(loads(0, 0, 15)).intervals);
});

test('Tagesrunde: fällige Einheiten je Bereich, CAGED nur in Standardstimmung', () => {
  const settings = { ...DEFAULT_SETTINGS };
  const empty = normalizeProgress(null);
  assert.deepEqual(dailyLoads({ settings, progress: empty, tuning: getTuning('std-6'), now }).map((l) => [l.id, l.due]), [['notes', 0], ['intervals', 0], ['caged', 0], ['triads', 0]]);
  assert.deepEqual(dailyLoads({ settings, progress: empty, tuning: getTuning('drop-d-6'), now }).map((l) => l.id), ['notes', 'intervals', 'triads']);
  const u = applyAnswer(null, { correct: true, rt: 2, now: now - 2 * DAY });
  const p = normalizeProgress({ caged: { units: { 'major:E:0': u }, unlocked: 1 } });
  assert.equal(dailyLoads({ settings, progress: p, tuning: getTuning('std-6'), now }).find((l) => l.id === 'caged').due, 1);
});

test('CAGED: 6 s gelten als schnell, sonst weiter 3 s', () => {
  const run = (opts) => [0, 1, 2].reduce((u, d) => applyAnswer(u, { correct: true, rt: 5, now: now + d * DAY, ...opts }), null);
  assert.equal(status(run({ fastSec: CAGED_FAST_SEC, slowSec: CAGED_SLOW_SEC })), 'sitzt');
  assert.equal(status(run({})), 'unsicher');
});

test('Intervalle: Wiederholung nach falschem Namen behält den Grundton', () => {
  const strings = getTuning('std-6').strings;
  const shape = activeShapes(strings, 1)[0];
  const first = makeIntervalTask(strings, shape, 12);
  for (let i = 0; i < 20; i++) {
    const t = makeIntervalTask(strings, shape, 12, Math.random, { rootString: first.rootString, rootFret: first.rootFret });
    assert.equal(t.rootMidi, first.rootMidi);
    assert.equal(t.rootString, first.rootString);
  }
});

test('Tagesrunde: Triaden erst ab 10 Minuten', () => {
  const l = [...loads(5, 5, 5), { id: 'triads', due: 5 }];
  assert.deepEqual(planDaily(l, 5).map((b) => b.id), ['notes', 'intervals', 'caged']);
  const ten = planDaily(l, 10);
  assert.deepEqual(ten.map((b) => b.id), ['notes', 'intervals', 'caged', 'triads']);
  assert.equal(sum(ten), 600);
  assert.ok(ten.every((b) => b.sec >= MIN_BLOCK_SEC));
  assert.deepEqual(ten.filter((b) => b.mic).map((b) => b.id), ['caged', 'triads']);
});
