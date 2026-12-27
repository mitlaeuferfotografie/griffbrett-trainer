import test from 'node:test';
import assert from 'node:assert/strict';
import { LICKS, LICK_FRET_MAX, buildLick, lickRoots, lickRange, getLick, lickLabel, lickQueue, loopSlots, lickVariants, sweepStrings, rememberLick } from '../src/lib/licks.js';
import { TUNINGS, getTuning } from '../src/lib/tunings.js';
import { getScale } from '../src/lib/scales.js';
import { createFollower } from '../src/audio/follow.js';
import { createPitchDetector } from '../src/audio/pitch.js';
import { renderPlaying } from '../src/audio/simulate.js';

const STD = getTuning('std-6').strings;

test('Alle Licks: spielbar in jeder Stimmung und Tonart, nie zwei gleiche Töne nacheinander', () => {
  assert.equal(new Set(LICKS.map((l) => l.id)).size, LICKS.length);
  for (const l of LICKS) {
    assert.equal(getScale(l.scaleId).id, l.scaleId, l.id);
    const roots = lickRoots(l);
    if (!l.low) assert.ok(roots.includes(l.root) && roots.length >= 9, l.id);
    for (const t of TUNINGS) {
      for (const r of l.low ? [undefined] : roots) {
        const b = buildLick(l, t.strings, r);
        const at = `${l.id} ${t.id} ${r}`;
        b.seq.forEach((n, i) => {
          assert.equal(t.strings[n.string] + n.fret, n.midi, at);
          assert.ok(n.fret >= 0 && n.fret <= LICK_FRET_MAX + 2, at);
          if (i) assert.notEqual(n.midi, b.seq[i - 1].midi, at);
        });
        const [lo, hi] = lickRange(b);
        assert.ok(lo <= b.from && hi >= b.to && hi - lo >= 7, at);
      }
    }
  }
});

test('Sweep-Formen enthalten genau die Akkordtöne; es gibt Sweeps über 3, 5 und 6 Saiten', () => {
  const chord = { min: [0, 3, 7], maj: [0, 4, 7], dim: [0, 3, 6, 9] };
  for (const l of LICKS.filter((x) => /^sw\d-(min|maj|dim)(-i[12])?$/.test(x.id))) {
    const b = buildLick(l, STD);
    assert.deepEqual([...new Set(b.seq.map((n) => n.semis))].sort((a, c) => a - c), chord[l.id.slice(4, 7)], l.id);
    assert.equal(new Set(b.notes.map((n) => n.string)).size, Number(l.id[2]), l.id);
  }
});

test('Akkordfarben über 3 Saiten: Töne und Stufennamen', () => {
  const want = { aug: '1 3 ♯5', sus2: '1 2 5', sus4: '1 4 5', m7: '1 ♭3 5 ♭7', maj7: '1 3 5 7', dom7: '1 3 5 ♭7', m7b5: '1 ♭3 ♭5 ♭7' };
  for (const [id, labels] of Object.entries(want)) {
    const l = getLick(`sw3-${id}`);
    const semis = [...new Set(buildLick(l, STD).seq.map((n) => n.semis))].sort((a, b) => a - b);
    assert.equal(semis.map((s) => lickLabel(l, getScale(l.scaleId), s)).join(' '), labels, id);
  }
});

test('Lagen einer Form: Grundform zuerst, gleiche Gruppe; Sweeps nach Saiten filterbar', () => {
  assert.deepEqual(lickVariants(getLick('sw5-maj-i2')).map((l) => l.id), ['sw5-maj', 'sw5-maj-i1', 'sw5-maj-i2']);
  assert.deepEqual(lickVariants(getLick('sw6-min')).map((l) => l.id), ['sw6-min']);
  for (const l of LICKS) {
    if (l.of) assert.ok(l.pos && !getLick(l.of).of && getLick(l.of).sub === l.sub, l.id);
    if (l.group === 'sweep') assert.ok([3, 5, 6].includes(sweepStrings(l)), l.id);
  }
  const rows = (n) => LICKS.filter((l) => sweepStrings(l) === n && !l.of).length;
  assert.deepEqual([3, 5, 6].map(rows), [12, 6, 5]);
});

test('Zuletzt geübt: neuestes zuerst, je Form einmal, höchstens drei', () => {
  let r = [];
  for (const id of ['sw3-min', 'sw5-min', 'sw3-min-i1', 'run-pent', 'rf-neo']) r = rememberLick(r, id);
  assert.deepEqual(r, ['rf-neo', 'run-pent', 'sw3-min-i1']);
});

test('Schleife beim Anhören: ganze Schläge, gerade Anzahl', () => {
  assert.deepEqual([[13, 4], [16, 4], [24, 4], [19, 3], [33, 4]].map(([n, per]) => loopSlots(n, per)), [16, 16, 24, 24, 40]);
});

test('Auswahl üben: Listenreihenfolge oder gemischt, jedes Lick einmal', () => {
  const picks = ['sw6-min', 'gibt-es-nicht', 'sw3-min', 'sw5-min'];
  assert.deepEqual(lickQueue(picks), ['sw3-min', 'sw5-min', 'sw6-min']);
  const mixed = lickQueue(picks, true, () => 0);
  assert.notDeepEqual(mixed, lickQueue(picks));
  assert.deepEqual([...mixed].sort(), ['sw3-min', 'sw5-min', 'sw6-min']);
});

test('Umkehrungen beginnen auf Terz bzw. Quinte; Akkordfolge wechselt alle 8 Töne', () => {
  const first = (id) => buildLick(getLick(id), STD).seq[0].semis;
  assert.deepEqual(['sw5-min-i1', 'sw5-min-i2', 'sw5-maj-i1', 'sw5-maj-i2'].map(first), [3, 7, 4, 7]);
  assert.deepEqual(['sw3-min-i1', 'sw3-min-i2', 'sw3-maj-i1', 'sw3-maj-i2'].map(first), [3, 7, 4, 7]);
  const { seq } = buildLick(getLick('sw5-prog'), STD);
  const chords = [0, 8, 16, 24].map((i) => [...new Set(seq.slice(i, i + 8).map((n) => n.midi % 12))].sort((a, b) => a - b));
  assert.deepEqual(chords, [[0, 4, 9], [0, 5, 9], [2, 5, 9], [4, 8, 11]]); // a-Moll, F-Dur, d-Moll, E-Dur
});

test('Verschieben: d-Moll-Sweep liegt 5 Bünde über a-Moll', () => {
  const a = buildLick(getLick('sw6-min'), STD, 9);
  const d = buildLick(getLick('sw6-min'), STD, 2);
  assert.deepEqual(d.seq.map((n) => n.fret), a.seq.map((n) => n.fret + 5));
  assert.equal(d.seq[0].semis, 0);
});

// Mithören wie in PatternRun
const sampleRate = 48000;
const det = createPitchDetector({ sampleRate, bufferSize: 2048 });
function listen(played, expected, stepMs, opt = {}) {
  const audio = renderPlaying(played.map((midi, i) => ({ midi, at: 500 + i * stepMs, ms: stepMs - 6, ring: opt.ring ?? 30 })), { drive: 12, seed: 5, ...opt });
  const f = createFollower(expected, { minGapMs: stepMs * 0.4, ...opt.follow });
  const r = { heard: 0, wrong: 0, last: -1, done: false };
  for (let end = 2048; end <= audio.length; end += 768) {
    const u = f.update({ time: (end / sampleRate) * 1000, ...det.detect(audio.subarray(end - 2048, end)) });
    if (u.hit) {
      r.heard++;
      r.last = u.hit.index;
    }
    if (u.wrong != null) r.wrong++;
    r.done = u.done;
  }
  return r;
}
const midisOf = (id) => buildLick(getLick(id), STD).seq.map((n) => n.midi);

for (const l of LICKS) {
  test(`Mikrofon folgt „${l.title}“ bei 10 Tönen pro Sekunde (verzerrt, Töne klingen nach)`, () => {
    const midis = midisOf(l.id);
    const r = listen(midis, midis, 100, { ring: 60 });
    assert.ok(r.done && r.wrong === 0 && r.heard >= midis.length * 0.95, JSON.stringify(r));
  });
}

test('Ein ausgelassener Ton hält nicht auf; streng (maxSkip 0) bleibt er stehen', () => {
  const m = midisOf('sw5-min');
  const played = m.filter((_, i) => i !== 3);
  assert.deepEqual(listen(played, m, 200), { heard: m.length - 1, wrong: 0, last: m.length - 1, done: true });
  assert.ok(!listen(played, m, 200, { follow: { maxSkip: 0 } }).done);
});

test('Falscher Ton zählt als Fehler, andere Musik läuft nicht durch', () => {
  const m = midisOf('sw6-min');
  const oneWrong = [...m.slice(0, 4), 58, ...m.slice(4)];
  const r = listen(oneWrong, m, 450);
  assert.ok(r.done && r.wrong === 1, JSON.stringify(r));
  const other = [62, 59, 66, 55, 71, 54, 61, 68, 50, 47, 63, 58];
  assert.ok(listen(other, m, 300).heard <= 1);
});
