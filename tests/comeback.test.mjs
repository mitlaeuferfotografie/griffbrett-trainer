import test from 'node:test';
import assert from 'node:assert/strict';
import { daysAway, isComeback, startComeback, gentleDay, planComeback, todaysPlan } from '../src/lib/comeback.js';
import { applyAnswer, newUnit, dayKey, isDue } from '../src/lib/srs.js';
import { createSession, pickTask, advanceSession } from '../src/lib/session.js';
import { normalizeProgress, shiftDays, sessionSummary } from '../src/lib/stats.js';
import { DEFAULT_SETTINGS } from '../src/lib/storage.js';
import { getTuning } from '../src/lib/tunings.js';

const now = new Date(2026, 11, 27, 12).getTime();
const unit = (box, daysAgo = 30) => ({ ...newUnit(shiftDays(now, -daysAgo)), box, n: 5, ok: 4, last: shiftDays(now, -daysAgo) });
const withPause = (days, units = { '40:5': unit(3) }) => normalizeProgress({ units, days: { [dayKey(shiftDays(now, -days))]: { sec: 200, answers: 20, correct: 15 } } });

test('Wiedereinstieg ab 7 Tagen Pause, nicht für neue Nutzer', () => {
  assert.equal(daysAway(withPause(6), now), 6);
  assert.equal(isComeback(withPause(6), now), false);
  assert.equal(isComeback(withPause(7), now), true);
  assert.equal(isComeback(withPause(200), now), true);
  assert.equal(isComeback(withPause(30, {}), now), false);
  assert.equal(isComeback(normalizeProgress({}), now), false);
});

test('Schontag: gilt nur am selben Tag und übersteht Laden/Speichern', () => {
  const p = normalizeProgress(JSON.parse(JSON.stringify(startComeback(withPause(9), now))));
  assert.equal(gentleDay(p, now), true);
  assert.equal(gentleDay(p, shiftDays(now, 1)), false);
});

test('Schontag: Fehler stufen nicht zurück und bleiben fällig, Richtiges zählt normal', () => {
  const u = unit(4);
  const wrong = applyAnswer(u, { correct: false, now, gentle: true });
  assert.equal(wrong.box, 4);
  assert.equal(isDue(wrong, now), true);
  assert.equal(applyAnswer(u, { correct: true, rt: 12, now, gentle: true }).box, 4);
  assert.equal(applyAnswer(u, { correct: true, rt: 2, now, gentle: true }).box, 5);
  assert.equal(applyAnswer(u, { correct: false, now }).box, 2);
});

test('Runde: das Stärkste zuerst, jede Einheit einmal, nichts Neues', () => {
  const positions = Array.from({ length: 12 }, (_, i) => ({ key: `k${i}`, group: 0 }));
  const units = Object.fromEntries(positions.slice(0, 9).map((p, i) => [p.key, unit(1 + Math.floor(i / 2))]));
  let session = createSession({ comeback: true });
  const make = (_, p, kind) => ({ key: p.key, kind });
  const asked = [];
  for (let i = 0; i < 9; i++) {
    const t = pickTask({ strings: [], positions, units, session, now, make });
    asked.push(t.key);
    session = advanceSession(session, t, true);
  }
  assert.equal(new Set(asked).size, 9);
  assert.ok(asked.every((k) => units[k]));
  assert.ok(units[asked[0]].box >= 4);
  assert.ok(units[asked[8]].box <= 2);
  const quiet = createSession({ noNew: true });
  for (let i = 0; i < 60; i++) assert.ok(units[pickTask({ strings: [], positions, units, session: quiet, now, make }).key]);
});

test('Plan: nur Bereiche mit Bekanntem; Auswertung zählt den ersten Versuch', () => {
  const plan = planComeback([{ id: 'notes', due: 3, known: 5 }, { id: 'intervals', due: 0, known: 0 }, { id: 'caged', due: 1, known: 2 }]);
  assert.deepEqual(plan.map((b) => [b.id, b.sec, b.mic]), [['notes', 60, false], ['caged', 60, true]]);
  const s = sessionSummary([{ key: 'a', correct: false }, { key: 'b', correct: true }, { key: 'a', correct: true }]);
  assert.deepEqual([s.units, s.held], [2, 1]);
});

test('Runden des Tages: erst Auffrischung, danach nur bekannte Bereiche, morgen wieder alles', () => {
  const at = (progress, t) => todaysPlan({ settings: DEFAULT_SETTINGS, progress, tuning: getTuning('std-6'), now: t });
  const before = withPause(20);
  assert.deepEqual([at(before, now).comeback, at(before, now).plan.map((b) => b.id)], [true, ['notes']]);
  const after = { ...startComeback(before, now) };
  after.days = { ...after.days, [dayKey(now)]: { sec: 60, answers: 8, correct: 7 } };
  assert.deepEqual([at(after, now).comeback, at(after, now).plan.map((b) => b.id)], [false, ['notes']]);
  assert.deepEqual(at(after, shiftDays(now, 1)).plan.map((b) => b.id), ['notes', 'intervals', 'caged']);
});
