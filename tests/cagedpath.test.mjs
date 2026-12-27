import test from 'node:test';
import assert from 'node:assert/strict';
import { CAGED_PATH, newPath, pathSteps, pathTask, advancePath, pathUnlocks, pathReviews, jumpTo, refreshPath } from '../src/lib/cagedpath.js';
import { getTuning } from '../src/lib/tunings.js';
import { newUnit } from '../src/lib/srs.js';

const STD = getTuning('std-6').strings;

test('Weg: jeder Schritt ergibt eine spielbare Aufgabe, nie zwei gleiche Töne nacheinander', () => {
  for (const strings of [STD, getTuning('std-7', 7).strings]) {
    CAGED_PATH.forEach((stage, at) => {
      pathSteps(stage).forEach((_, step) => {
        const t = pathTask(strings, { ...newPath(), at, step });
        const where = `${stage.id} ${step}`;
        assert.ok(t && t.seq.length >= 6, where);
        t.seq.forEach((n, i) => {
          assert.equal(strings[n.string] + n.fret, n.midi, where);
          assert.ok(n.fret >= 0 && n.fret <= 15, where);
          assert.ok((stage.quality === 'major' ? [0, 4, 7] : [0, 3, 7]).includes(n.semis), where);
          if (i) assert.notEqual(n.midi, t.seq[i - 1].midi, where);
        });
      });
    });
  }
});

test('Übergänge verbinden Nachbarformen mit gemeinsamem Grundton', () => {
  CAGED_PATH.forEach((stage, at) => {
    if (stage.kind !== 'link') return;
    pathSteps(stage).forEach((_, step) => {
      const t = pathTask(STD, { ...newPath(), at, step });
      assert.deepEqual([t.pos.id, t.pos2.id], stage.shapes);
      const roots = (p) => p.arp.filter((n) => n.semis === 0).map((n) => `${n.string}:${n.fret}`);
      assert.ok(roots(t.pos).some((k) => roots(t.pos2).includes(k)), stage.id);
    });
  });
});

test('Hilfe verblasst; nach einem Fehler dieselbe Aufgabe mit mehr Hilfe', () => {
  let p = newPath();
  assert.equal(pathTask(STD, p).show, 'all');
  p = advancePath(p, true).path;
  assert.equal(pathTask(STD, p).show, 'roots');
  p = advancePath(p, true).path;
  assert.equal(pathTask(STD, p).show, 'none');
  const { rootPc } = pathTask(STD, p);
  p = advancePath(p, false).path;
  assert.equal(pathTask(STD, p).show, 'roots');
  p = advancePath(advancePath(advancePath(p, false).path, false).path, false).path;
  assert.equal(pathTask(STD, p).show, 'all');
  p = advancePath(advancePath(p, true).path, true).path;
  assert.deepEqual([pathTask(STD, p).show, pathTask(STD, p).rootPc, p.step], ['none', rootPc, 2]);
});

test('Ganzer Weg: Stufen werden geschafft, freie Gruppen folgen, Ende liefert keine Aufgabe', () => {
  let p = newPath();
  let n = 0;
  const done = [];
  while (pathTask(STD, p)) {
    const r = advancePath(p, true);
    if (r.stageDone) done.push(r.stageDone.id);
    p = r.path;
    n++;
    if (p.at === 11 && p.step === 0) assert.equal(pathUnlocks(p), 2);
  }
  assert.deepEqual(done, CAGED_PATH.map((s) => s.id));
  assert.equal(pathUnlocks(p), 4);
  assert.equal(n, 2 * (5 * 8 + 5 * 5 + 10));
  assert.equal(pathTask(STD, jumpTo(p, 3)).stage.id, 'major:A-G');
});

test('Wiederholungen nur aus geschafften Formen und nur Fälliges', () => {
  const now = Date.UTC(2026, 11, 27, 12);
  const u = (daysAgo, box) => ({ ...newUnit(now), n: 2, box, last: now - daysAgo * 86400000 });
  const units = { 'major:E:7': u(5, 2), 'major:E:9': u(0, 2), 'major:A:0': u(9, 2) };
  assert.deepEqual(pathReviews({ units, path: { ...newPath(), at: 1, done: ['major:E'] } }, now).map((x) => x.key), ['major:E:7']);
});

test('Wiederholte Stufe führt zurück zur ersten offenen, Übersprungenes kommt am Ende', () => {
  const finish = (p) => {
    let r = { path: p, stageDone: null };
    while (!r.stageDone) r = advancePath(r.path, true);
    return r.path;
  };
  const done = ['major:E', 'major:A', 'major:G'];
  assert.equal(finish({ ...newPath(), at: 0, done }).at, 3);
  const skipped = finish({ ...newPath(), at: CAGED_PATH.length - 1, done });
  assert.equal(skipped.at, 3);
});

test('Nach einer Pause: gleicher Schritt, zuerst wieder die ganze Form', () => {
  const p = refreshPath({ ...newPath(), step: 2 });
  assert.deepEqual([p.step, pathTask(STD, p).show], [2, 'all']);
  assert.equal(pathTask(STD, advancePath(p, true).path).show, 'roots');
});
