// Freies Spiel (Improvisieren): Erkennung an simuliertem, realistischem Gitarrenspiel
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhraseTracker } from '../src/audio/detector.js';
import { createPitchDetector } from '../src/audio/pitch.js';
import { renderPlaying, scenarios, score } from '../src/audio/simulate.js';
import { dueWindows, FAST_HOP_MS } from '../src/audio/mic.js';
import { degreeWeights } from '../src/lib/analysis.js';

const sampleRate = 48000;
const det = createPitchDetector({ sampleRate, bufferSize: 2048 });

function play(s) {
  const audio = renderPlaying(s.notes, { ...s.opt, sampleRate });
  const tr = createPhraseTracker({ lowest: 40 });
  const events = [];
  const hop = (FAST_HOP_MS / 1000) * sampleRate;
  for (let end = 2048; end <= audio.length; end += hop) {
    const u = tr.update({ time: (end / sampleRate) * 1000, ...det.detect(audio.subarray(end - 2048, end)) });
    if (u.event) events.push(u.event);
  }
  return score(s, events);
}

const pick = (name, sound) => scenarios().find((s) => s.name.startsWith(name) && s.sound === sound);
// [Situation, Klang, höchstens verpasst, höchstens falsch]
for (const [name, sound, missed, wrong] of [
  ['Achtel', 'verzerrt', 0, 0],
  ['Lauf (110 ms)', 'stark verzerrt, Hall', 1, 0],
  ['Lauf hoch (90 ms)', 'verzerrt', 1, 0],
  ['Legato', 'clean', 0, 0],
  ['Bending', 'verzerrt', 2, 0], // 2: Zielton des Bendings = nächster Ton, läuft als einer durch
  ['Slides', 'clean', 1, 0],
  ['Greifgeräusche', 'verzerrt', 0, 0],
  ['Arpeggio klingt durch', 'verzerrt', 4, 1],
  ['Pause mit Stimme', 'verzerrt', 0, 1],
]) {
  test(`${name} · ${sound}`, () => {
    const r = play(pick(name, sound));
    assert.ok(r.missed <= missed && r.wrong <= wrong, JSON.stringify(r));
  });
}

test('Messfenster: bei 30 Bildern pro Sekunde wird im gleichen Abstand gemessen wie bei 60', () => {
  const times = [];
  let last = 0;
  for (let now = 1000; now < 2000; now += 33.3) {
    const d = dueWindows(last, now);
    last = d.last;
    d.ends.forEach((ago) => times.push(now - ago));
  }
  for (let i = 1; i < times.length; i++) assert.ok(Math.abs(times[i] - times[i - 1] - FAST_HOP_MS) < 0.01, `${times[i - 1]} → ${times[i]}`);
  assert.ok(times.length > 58);
  assert.deepEqual(dueWindows(1000, 1005).ends, []);
});

test('Gewicht nach gemessener Klangdauer: Pause zählt nicht mit', () => {
  const w = degreeWeights([{ midi: 57, time: 0, end: 300 }, { midi: 60, time: 1500, end: 3500 }], 9);
  assert.ok(Math.abs(w[0] - 0.3) < 1e-9 && Math.abs(w[3] - 2) < 1e-9, JSON.stringify(w));
});
