import test from 'node:test';
import assert from 'node:assert/strict';
import { rateTiming, stepMs, clampBpm, maxBpm } from '../src/lib/metronome.js';

const step = stepMs(80, 2); // 375 ms
const grid = (f) => Array.from({ length: 20 }, (_, i) => 5000 + f(i));

test('Gleichbleibende Verzögerung (Lautsprecher, Mikrofon) schadet der Wertung nicht', () => {
  const r = rateTiming(grid((i) => i * step + 140), step);
  assert.deepEqual([r.share, r.spread, r.clean], [1, 0, true]);
});

test('Kleine Schwankungen sind sauber, große nicht', () => {
  assert.ok(rateTiming(grid((i) => i * step + (i % 2 ? 30 : -30)), step).clean);
  assert.ok(!rateTiming(grid((i) => i * step + (i % 3 ? 0 : 160)), step).clean);
});

test('Zu schnell gespielt wird erkannt', () => {
  const r = rateTiming(grid((i) => i * step * 0.9), step);
  assert.ok(r.bpmFactor > 1.08 && !r.clean, JSON.stringify(r));
});

test('Mehr als ein falscher Ton: nicht sauber', () => {
  const t = grid((i) => i * step);
  assert.ok(rateTiming(t, step, 1).clean);
  assert.ok(!rateTiming(t, step, 2).clean);
});

test('Tempo bleibt im hörbaren Bereich der Erkennung (höchstens 10 Töne pro Sekunde)', () => {
  assert.equal(maxBpm(4), 150);
  assert.equal(clampBpm(200, 4), 150);
  assert.equal(clampBpm(10, 1), 40);
});

test('Überhörte Töne: einzelne schaden nicht, viele schon', () => {
  const t = grid((i) => i * step);
  t[7] = null;
  const one = rateTiming(t, step);
  assert.deepEqual([one.heard, one.total, one.share, one.clean], [19, 20, 1, true]);
  [2, 3, 12].forEach((i) => { t[i] = null; });
  assert.ok(!rateTiming(t, step).clean);
  assert.ok(!rateTiming([null, null, 100], step).clean);
});
