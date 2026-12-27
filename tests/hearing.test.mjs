import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hearingUnits, computeHearingUnlocked, hearingUnlockProgress, makeHearingTask, makePhraseTask, stepHearing, applyPhrase,
  ROOT_MIN, ROOT_MAX, HEAR_FRETS, PHRASE_MAX,
} from '../src/lib/hearing.js';
import { renderSequence } from '../src/audio/player.js';
import { createPitchDetector } from '../src/audio/pitch.js';
import { mulberry32 } from '../src/audio/synth.js';
import { freqToMidi } from '../src/lib/notes.js';
import { positionsForMidi } from '../src/lib/fretboard.js';
import { TUNINGS } from '../src/lib/tunings.js';
import { getScale } from '../src/lib/scales.js';
import { applyAnswer } from '../src/lib/srs.js';
import { normalizeProgress } from '../src/lib/stats.js';

test('Hören: Intervalle auf- und abwärts, Gruppen wie bei den Griff-Formen', () => {
  assert.deepEqual(hearingUnits(1).map((u) => u.semis), [12, -12, 7, -5]);
  assert.equal(new Set(hearingUnits(4).map((u) => u.key)).size, 24);
});

test('Hören: Aufgaben sind in jeder Stimmung spielbar', () => {
  const rand = mulberry32(3);
  for (const { strings } of TUNINGS) {
    for (const u of hearingUnits(4)) {
      for (let i = 0; i < 30; i++) {
        const t = makeHearingTask(strings, u, 'due', rand);
        assert.ok(t.rootMidi >= ROOT_MIN && t.rootMidi <= ROOT_MAX);
        for (const m of t.heard) assert.ok(positionsForMidi(strings, m, HEAR_FRETS).length, `${u.key} ${m}`);
      }
    }
    for (let len = 3; len <= PHRASE_MAX; len++) {
      for (let i = 0; i < 100; i++) {
        const t = makePhraseTask(strings, len, rand);
        const steps = getScale(t.scaleId).steps;
        assert.equal(t.seq.length, len);
        assert.equal(t.seq[0], t.rootMidi);
        t.seq.forEach((m, k) => {
          assert.ok(steps.includes((((m - t.rootMidi) % 12) + 12) % 12));
          assert.ok(positionsForMidi(strings, m, HEAR_FRETS).length);
          if (k) assert.notEqual(m, t.seq[k - 1]);
        });
      }
    }
  }
});

test('Hören: Wertung – Grundton zur Orientierung frei, Oktave zählt nicht', () => {
  const t = { type: 'interval', rootMidi: 50, seq: [57] };
  assert.equal(stepHearing(t, 0, 50), 'echo');
  assert.equal(stepHearing(t, 0, 45), 'miss');
  assert.equal(stepHearing(t, 0, 57), 'done');
  const p = { type: 'phrase', rootMidi: 50, seq: [50, 53, 55] };
  assert.equal(stepHearing(p, 0, 50), 'hit');
  assert.equal(stepHearing(p, 1, 50), 'echo');
  assert.equal(stepHearing(p, 1, 55), 'miss');
  assert.equal(stepHearing(p, 2, 55), 'done');
});

test('Hören: Phrasenlänge steigt nach drei richtigen, fällt bei Fehlern, bleibt in den Grenzen', () => {
  let s = null;
  for (let i = 0; i < 3; i++) s = applyPhrase(s, true);
  assert.deepEqual(s, { len: 4, streak: 0, best: 3 });
  s = applyPhrase(s, false);
  assert.equal(s.len, 3);
  assert.equal(applyPhrase(s, false).len, 3);
  for (let i = 0; i < 40; i++) s = applyPhrase(s, true);
  assert.equal(s.len, PHRASE_MAX);
  assert.equal(s.best, PHRASE_MAX);
});

test('Hören: Lernstand und Freischaltung', () => {
  assert.deepEqual(normalizeProgress({}).hearing, { units: {}, unlocked: 1, phrase: { len: 3, streak: 0, best: 0 } });
  const now = new Date(2026, 11, 27, 12).getTime();
  let u = null;
  for (let d = 0; d < 3; d++) u = applyAnswer(u, { correct: true, rt: 2, now: now + d * 86400000 });
  const units = Object.fromEntries(hearingUnits(1).map((x) => [x.key, u]));
  assert.equal(computeHearingUnlocked(units, 1), 2);
  assert.equal(hearingUnlockProgress(units, 4), null);
});

test('Hören: vorgespielte Töne haben die richtige Tonhöhe und übersteuern nicht', () => {
  const sampleRate = 48000;
  const det = createPitchDetector({ sampleRate, bufferSize: 4096 });
  const midis = [40, 45, 57, 67, 79];
  const noteSec = 0.55;
  const x = renderSequence(midis, { sampleRate, noteSec, a4: 442 });
  assert.ok(x.every((v) => Math.abs(v) <= 0.701));
  midis.forEach((m, i) => {
    const at = Math.round((0.15 + noteSec * i + 0.2) * sampleRate);
    const r = det.detect(x.slice(at, at + 4096));
    assert.ok(Math.abs(freqToMidi(r.freq, 442) - m) < 0.1, `${m}: ${r.freq}`);
  });
});
