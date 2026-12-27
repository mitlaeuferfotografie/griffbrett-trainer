// Übung „Muster spielen“: ein 3NPS-/2NPS-Muster Ton für Ton auf- und abwärts spielen.
// Das Mikrofon prüft die Reihenfolge; falsche Töne halten nur auf. Zeit läuft ab dem ersten
// richtigen Ton, Bestzeit pro Muster. Zählt nicht im Lernstand.
// Mit Metronom: vier Schläge einzählen, dann im Tempo spielen; bewertet wird die Gleichmäßigkeit,
// gemerkt das höchste sauber gespielte Tempo je Muster und Notenwert.
import React, { useState, useRef, useEffect } from 'react';
import { Timer, Trophy, RotateCcw, Play, Plus, Minus, Volume2, VolumeX } from 'lucide-react';
import { noteName } from '../lib/notes.js';
import { degreeLabel } from '../lib/scales.js';
import { patternSequence, patternKey } from '../lib/patterns.js';
import { addPractice, fmtSec } from '../lib/stats.js';
import { startMic, setFastMode } from '../audio/mic.js';
import { startClicks } from '../audio/clicks.js';
import { SUBDIVISIONS, COUNT_IN, stepMs, clampBpm, maxBpm, rateTiming } from '../lib/metronome.js';
import { useMicStatus } from '../ui/hooks.js';
import { Card, Header, MicGate, Split, Segmented } from '../ui/common.jsx';
import { Fretboard, MicAnswer } from '../ui/board.jsx';

// Auch für CAGED (Arpeggio/Tonleiter einer Form): bestKey, heading und labelOf von außen.
export function PatternRun({ settings, update, progress, setProgress, strings, names, tuningId, rootPc, scale, nps, position, pattern, title, onBack, bestKey, heading = 'Muster spielen', labelOf }) {
  const seq = patternSequence(pattern);
  const key = bestKey || patternKey(tuningId, rootPc, scale.id, nps, position);
  const label = (n) => (labelOf ? labelOf(n) : degreeLabel(scale, n.semis));
  const best = progress.bests.patterns?.[key];
  const mic = useMicStatus();
  const [index, setIndex] = useState(0);
  const [startAt, setStartAt] = useState(null);
  const [now, setNow] = useState(0);
  const [miss, setMiss] = useState(null);
  const [result, setResult] = useState(null);
  const lastMidi = useRef(null);
  // Metronom: beat = null (steht) oder Schlagnummer, 0 … COUNT_IN−1 = einzählen
  const metro = !!settings.metroOn;
  const sub = settings.metroSub;
  const bpm = clampBpm(settings.metroBpm, sub);
  const tempoKey = `${key}:${sub}`;
  const bestBpm = progress.bests.patternTempo?.[tempoKey];
  const [beat, setBeat] = useState(null);
  const [open, setOpen] = useState(false); // Mikrofon wertet (kurz vor dem ersten Schlag nach dem Einzählen)
  const stopRef = useRef(null);
  const openTimer = useRef(0);
  const times = useRef([]);
  const misses = useRef(0);
  const stopMetro = () => {
    stopRef.current?.();
    stopRef.current = null;
    clearTimeout(openTimer.current);
    setBeat(null);
    setOpen(false);
  };
  useEffect(() => {
    setFastMode(true);
    return () => {
      stopRef.current?.();
      clearTimeout(openTimer.current);
      setFastMode(false);
    };
  }, []);
  useEffect(() => {
    if (mic.status !== 'running' && stopRef.current) {
      stopMetro();
      resetRun();
    }
  }, [mic.status]);
  const ids = useRef(1);
  const [task, setTask] = useState({ id: 1, shownAt: performance.now() });

  useEffect(() => {
    if (startAt == null || result) return undefined;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [startAt, result]);

  // Innerhalb des Musters nur kurze Sperre, sonst gehen schnell gespielte Töne verloren
  const rearm = (guardMs = 60) => {
    ids.current += 1;
    setTask({ id: ids.current, shownAt: performance.now(), guardMs });
  };

  const onNote = (midi, rt) => {
    if (result) return;
    lastMidi.current = midi;
    const expected = seq[index];
    if (Math.round(midi) !== expected.midi) {
      setMiss(midi);
      misses.current += 1;
      rearm();
      return;
    }
    setMiss(null);
    const t = task.shownAt + rt; // Zeitpunkt der Messung, nicht der Verarbeitung
    times.current.push(t);
    const start = startAt ?? t;
    if (startAt == null) setStartAt(t);
    if (index + 1 >= seq.length) {
      const ms = t - start;
      if (metro) {
        stopMetro();
        const timing = rateTiming(times.current, stepMs(bpm, sub), misses.current);
        const isBest = timing.clean && bpm > (bestBpm || 0);
        setProgress((p) => {
          const next = addPractice(p, Date.now(), { sec: Math.round(ms / 1000) });
          return isBest ? { ...next, bests: { ...next.bests, patternTempo: { ...(next.bests.patternTempo || {}), [tempoKey]: bpm } } } : next;
        });
        setResult({ ms, timing, isBest, bpm, misses: misses.current });
        return;
      }
      const isBest = best == null || ms < best;
      setProgress((p) => {
        let next = addPractice(p, Date.now(), { sec: Math.round(ms / 1000) });
        if (isBest) next = { ...next, bests: { ...next.bests, patterns: { ...(next.bests.patterns || {}), [key]: Math.round(ms) } } };
        return next;
      });
      setResult({ ms, isBest, prev: best });
      return;
    }
    setIndex(index + 1);
    rearm();
  };

  const resetRun = () => {
    times.current = [];
    misses.current = 0;
    setIndex(0);
    setStartAt(null);
    setResult(null);
    setMiss(null);
    lastMidi.current = null;
    rearm();
  };
  const restart = () => {
    if (settings.micExplained && mic.status !== 'running') startMic();
    stopMetro();
    resetRun();
  };
  /** Metronom starten (aus einem Tipp heraus): einzählen, danach wertet das Mikrofon. */
  const startMetro = (newBpm = bpm) => {
    stopMetro();
    resetRun();
    setFastMode(true);
    if (newBpm !== settings.metroBpm) update({ metroBpm: newBpm });
    stopRef.current = startClicks({ bpm: newBpm, sound: settings.metroSound, onBeat: setBeat });
    if (stopRef.current) openTimer.current = setTimeout(() => setOpen(true), 150 + (COUNT_IN * 60000) / newBpm - 120);
  };
  const setMetro = (patch) => {
    restart();
    const nextSub = patch.metroSub ?? sub;
    update({ ...patch, metroBpm: clampBpm(patch.metroBpm ?? settings.metroBpm, nextSub) });
  };

  const expected = seq[index];
  const doneSet = new Set();
  if (!result) {
    // aufwärts gespielte Töne als erledigt markieren; auf dem Rückweg die ab der Spitze
    const peak = pattern.notes.length - 1;
    seq.slice(0, index).forEach((n, i) => {
      if (index <= peak || i > peak) doneSet.add(`${n.string}:${n.fret}`);
    });
  }

  const board = (
    <Fretboard
      strings={strings}
      fretMax={Math.max(...pattern.notes.map((n) => n.fret)) <= 12 ? 12 : 24}
      names={names}
      size="md"
      highlightString={result ? null : expected.string}
      cell={(s, f) => {
        const n = pattern.notes.find((x) => x.string === s && x.fret === f);
        if (!n) return null;
        const lbl = label(n);
        if (result) return { className: 'bg-emerald-500 text-emerald-950', label: lbl };
        if (n === expected || (n.string === expected.string && n.fret === expected.fret)) return { className: 'bg-amber-400 text-amber-950 ring-2 ring-amber-200', label: lbl };
        if (doneSet.has(`${s}:${f}`)) return { className: 'bg-emerald-500 text-emerald-950', label: lbl };
        return { className: n.semis === 0 ? 'bg-indigo-400 text-white' : 'bg-indigo-500/70 text-white', label: lbl };
      }}
    />
  );

  const counting = beat != null && beat < COUNT_IN;
  const elapsed = startAt == null ? 0 : (result ? result.ms : now - startAt);
  const direction = index < pattern.notes.length ? 'aufwärts' : 'abwärts';

  return (
    <div>
      <Header
        title={heading}
        onBack={onBack}
        right={
          <span className="flex items-center gap-2 text-2xl font-black tabular">
            <Timer className="w-6 h-6 text-indigo-400" />
            {metro ? <>{bpm}<span className="text-sm text-slate-400 font-bold">BPM</span></> : fmtSec(elapsed / 1000)}
          </span>
        }
      />
      <p className="text-slate-400 text-sm -mt-3 mb-3">{title}</p>
      <MicGate settings={settings} update={update}>
        <Split
          left={
            <Card className={`py-6 text-center ${result ? (result.timing && !result.timing.clean ? 'border-amber-400' : 'border-emerald-500') : miss != null ? 'border-orange-500' : ''}`}>
              {result?.timing ? (
                <TempoResult result={result} sub={sub} bestBpm={bestBpm} onStart={startMetro} onClose={restart} />
              ) : metro && beat == null ? (
                <>
                  <p className="text-slate-400 text-sm">Metronom · {SUBDIVISIONS.find((x) => x.value === sub)?.label}</p>
                  <p className="text-6xl font-black tabular my-1">{bpm} <span className="text-2xl text-slate-400">BPM</span></p>
                  <button onClick={() => startMetro()} className="mt-3 px-8 py-4 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-xl inline-flex items-center gap-2">
                    <Play className="w-6 h-6" fill="currentColor" /> Start
                  </button>
                  <p className="text-xs text-slate-500 mt-3">Vier Schläge einzählen, dann mit dem ersten Ton einsetzen.</p>
                  {bestBpm != null && (
                    <p className="text-xs text-slate-500 flex items-center justify-center gap-1 mt-1">
                      <Trophy className="w-3.5 h-3.5" /> Sauber bis {bestBpm} BPM
                    </p>
                  )}
                </>
              ) : counting ? (
                <>
                  <p className="text-slate-400 text-sm">Einzählen</p>
                  <p className="text-8xl font-black tabular my-1">{beat + 1}</p>
                  <p className="text-slate-300 font-bold">Erster Ton: {noteName(seq[0].midi, names)} · Bund {seq[0].fret}</p>
                </>
              ) : result ? (
                <>
                  <p className="text-slate-400">Geschafft</p>
                  <p className="text-6xl font-black tabular my-1">{fmtSec(result.ms / 1000)}</p>
                  <p className={`font-bold ${result.isBest ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {result.isBest ? (result.prev != null ? `Neue Bestzeit (bisher ${fmtSec(result.prev / 1000)})` : 'Erste Bestzeit') : `Bestzeit: ${fmtSec(result.prev / 1000)}`}
                  </p>
                  <button onClick={restart} className="mt-4 px-6 py-3 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black inline-flex items-center gap-2">
                    <RotateCcw className="w-5 h-5" /> Nochmal
                  </button>
                </>
              ) : (
                <>
                  <p className="text-slate-400 text-sm">
                    Ton {index + 1} von {seq.length} · {direction}
                  </p>
                  <p className="text-7xl font-black my-1">{noteName(expected.midi, names)}</p>
                  <p className="text-slate-300 font-bold">
                    Stufe {label(expected)} · Bund {expected.fret}
                  </p>
                  <p className={`h-6 mt-1 font-bold ${miss != null ? 'text-orange-400' : 'text-slate-500 text-sm'}`}>
                    {miss != null ? `nicht ${noteName(miss, names)}` : startAt == null && !metro ? 'Zeit startet mit dem ersten Ton' : ''}
                  </p>
                  {!metro && best != null && (
                    <p className="text-xs text-slate-500 flex items-center justify-center gap-1">
                      <Trophy className="w-3.5 h-3.5" /> Bestzeit {fmtSec(best / 1000)}
                    </p>
                  )}
                </>
              )}
              {beat != null && <BeatDots beat={beat} />}
            </Card>
          }
          right={
            <>
              <Card className="p-3 mt-4">{board}</Card>
              {!result && (
                <MicAnswer
                  settings={settings}
                  task={task}
                  armed
                  muted={metro && !open}
                  blockMidi={lastMidi.current}
                  onNote={onNote}
                  isCorrect={(m) => Math.round(m) === seq[index].midi}
                />
              )}
              {beat != null ? (
                <button onClick={restart} className="w-full mt-3 py-3 rounded-2xl bg-slate-900 border-2 border-slate-800 font-bold">
                  Metronom stoppen
                </button>
              ) : (
                (!result || metro) && <MetroSettings on={metro} bpm={bpm} sub={sub} sound={settings.metroSound} onChange={setMetro} />
              )}
              <p className="text-xs text-slate-500 text-center mt-3">Zählt nicht im Lernstand.</p>
            </>
          }
        />
      </MicGate>
    </div>
  );
}

/** Vier Punkte, der aktuelle Schlag leuchtet (Eins kräftiger). */
function BeatDots({ beat }) {
  return (
    <div className="flex justify-center gap-3 mt-4" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={`w-4 h-4 rounded-full ${beat % 4 !== i ? 'bg-slate-700' : i === 0 ? 'bg-amber-400' : 'bg-indigo-400'}`} />
      ))}
    </div>
  );
}

function TempoResult({ result, sub, bestBpm, onStart, onClose }) {
  const { timing, bpm } = result;
  const f = timing.bpmFactor;
  const drift = f > 1.03 ? 'Du bist schneller geworden als der Klick.' : f < 0.97 ? 'Du bist langsamer geworden als der Klick.' : null;
  const next = clampBpm(timing.clean ? bpm + 5 : bpm - 5, sub);
  return (
    <>
      <p className="text-slate-400">{timing.clean ? 'Sauber im Tempo' : 'Durchgespielt'} · {bpm} BPM</p>
      <p className="text-6xl font-black tabular my-1">{Math.round(timing.share * 100)} %</p>
      <p className="text-slate-300 font-bold">im Takt · im Mittel ±{timing.spread} ms</p>
      {drift && <p className="text-sm text-slate-400 mt-1">{drift}</p>}
      {result.misses > 0 && <p className="text-sm text-slate-400 mt-1">{result.misses === 1 ? '1 falscher Ton' : `${result.misses} falsche Töne`}</p>}
      {result.isBest ? (
        <p className="font-bold text-emerald-400 mt-1">Neues Höchsttempo für dieses Muster</p>
      ) : (
        bestBpm != null && <p className="text-sm text-slate-500 mt-1">Sauber bis {bestBpm} BPM</p>
      )}
      <div className="flex gap-3 mt-4">
        <button onClick={() => onStart(bpm)} className={`flex-1 py-3 rounded-2xl border-2 font-black ${next !== bpm ? 'bg-slate-800 border-slate-700' : 'bg-indigo-600 border-indigo-400 text-white'}`}>
          Nochmal
        </button>
        {next !== bpm && (
          <button onClick={() => onStart(next)} className="flex-1 py-3 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black">
            Mit {next} BPM
          </button>
        )}
      </div>
      <button onClick={onClose} className="mt-3 text-sm text-slate-400 underline underline-offset-4">Fertig</button>
    </>
  );
}

function MetroSettings({ on, bpm, sub, sound, onChange }) {
  const step = (d) => onChange({ metroBpm: bpm + d });
  const btn = 'w-14 h-12 rounded-2xl bg-slate-900 border-2 border-slate-800 flex items-center justify-center disabled:opacity-40';
  return (
    <Card className="p-3 mt-3">
      <Segmented
        options={[{ value: false, label: 'Frei, auf Zeit' }, { value: true, label: 'Metronom' }]}
        value={on}
        onChange={(v) => onChange({ metroOn: v })}
      />
      {on && (
        <>
          <div className="flex items-center justify-between gap-2 my-3">
            <button className={btn} onClick={() => step(-5)} disabled={clampBpm(bpm - 5, sub) === bpm} aria-label="5 BPM langsamer"><Minus className="w-5 h-5" /></button>
            <span className="text-2xl font-black tabular">{bpm} BPM</span>
            <button className={btn} onClick={() => step(5)} disabled={clampBpm(bpm + 5, sub) === bpm} aria-label="5 BPM schneller"><Plus className="w-5 h-5" /></button>
            <button className={btn} onClick={() => onChange({ metroSound: !sound })} aria-label={sound ? 'Klick ausschalten' : 'Klick einschalten'}>
              {sound ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-500" />}
            </button>
          </div>
          <Segmented options={SUBDIVISIONS} value={sub} onChange={(v) => onChange({ metroSub: v })} />
          <p className="text-xs text-slate-500 mt-2">
            {bpm >= maxBpm(sub) ? `Schneller als ${maxBpm(sub)} BPM kann das Mikrofon hier nicht zuverlässig mithören.` : 'Notenwert: so viele Töne spielst du pro Schlag.'}
          </p>
        </>
      )}
    </Card>
  );
}
