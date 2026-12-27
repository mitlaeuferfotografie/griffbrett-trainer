// Übung „Muster spielen“: ein 3NPS-/2NPS-Muster Ton für Ton auf- und abwärts spielen.
// Das Mikrofon prüft die Reihenfolge; falsche Töne halten nur auf. Zeit läuft ab dem ersten
// richtigen Ton, Bestzeit pro Muster. Zählt nicht im Lernstand.
// Mit Metronom: vier Schläge einzählen, dann im Tempo spielen; bewertet wird die Gleichmäßigkeit,
// gemerkt das höchste sauber gespielte Tempo je Muster und Notenwert.
import React, { useState, useRef, useEffect } from 'react';
import { Timer, Trophy, RotateCcw, Play, Plus, Minus, Volume2, Settings2 } from 'lucide-react';
import { noteName } from '../lib/notes.js';
import { degreeLabel } from '../lib/scales.js';
import { patternSequence, patternKey } from '../lib/patterns.js';
import { addPractice, fmtSec } from '../lib/stats.js';
import { startMic, setFastMode } from '../audio/mic.js';
import { startClicks } from '../audio/clicks.js';
import { playSequence, stopPlayback } from '../audio/player.js';
import { Tab } from '../ui/tab.jsx';
import { SUBDIVISIONS, COUNT_IN, stepMs, clampBpm, maxBpm, rateTiming } from '../lib/metronome.js';
import { useMicStatus } from '../ui/hooks.js';
import { Card, Header, MicGate, Split, Segmented, Collapsible } from '../ui/common.jsx';
import { Fretboard, SequenceListener } from '../ui/board.jsx';

// Auch für CAGED (Arpeggio/Tonleiter einer Form): bestKey, heading und labelOf von außen.
// Licks geben eine eigene Tonfolge mit (`sequence`), dazu Tab, Ausschnitt (`range`) und Anhören.
// footer(done): Zusatz unter der Aufgabe, z. B. weiter zum nächsten Lick der Auswahl.
export function PatternRun({ settings, update, progress, setProgress, strings, names, tuningId, rootPc, scale, nps, position, pattern, title, onBack, bestKey, heading = 'Muster spielen', labelOf, sequence, range, footer }) {
  const seq = sequence || patternSequence(pattern);
  const key = bestKey || patternKey(tuningId, rootPc, scale.id, nps, position);
  const label = (n) => (labelOf ? labelOf(n) : degreeLabel(scale, n.semis));
  const best = progress.bests.patterns?.[key];
  const mic = useMicStatus();
  const [index, setIndex] = useState(0);
  const [startAt, setStartAt] = useState(null);
  const [now, setNow] = useState(0);
  const [miss, setMiss] = useState(null);
  const [result, setResult] = useState(null);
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
  const [demo, setDemo] = useState(null); // Anhören: Index des klingenden Tons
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
      stopPlayback();
      stopRef.current?.();
      clearTimeout(openTimer.current);
      setFastMode(false);
    };
  }, []);
  useEffect(() => {
    if (mic.status !== 'running') stopDemo();
    if (mic.status !== 'running' && stopRef.current) {
      stopMetro();
      resetRun();
    }
  }, [mic.status]);
  const [runId, setRunId] = useState(1); // neuer Durchgang = Mithören von vorn

  useEffect(() => {
    if (startAt == null || result) return undefined;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [startAt, result]);

  /** Durchgang mit Metronom auswerten; nicht gehörte Töne bleiben null. */
  const finishMetro = () => {
    stopMetro();
    const all = seq.map((_, i) => times.current[i] ?? null);
    const heard = all.filter((t) => t != null);
    const ms = heard.length > 1 ? heard[heard.length - 1] - heard[0] : 0;
    const timing = rateTiming(all, stepMs(bpm, sub), misses.current);
    const isBest = timing.clean && bpm > (bestBpm || 0);
    setProgress((p) => {
      const next = addPractice(p, Date.now(), { sec: Math.round(ms / 1000) });
      return isBest ? { ...next, bests: { ...next.bests, patternTempo: { ...(next.bests.patternTempo || {}), [tempoKey]: bpm } } } : next;
    });
    setResult({ ms, timing, isBest, bpm, misses: misses.current });
  };
  // Ist das Muster längst vorbei (letzte Töne nicht gehört oder ausgestiegen): auswerten statt weiterklicken
  useEffect(() => {
    if (beat != null && !result && beat >= COUNT_IN + Math.ceil(seq.length / sub) + 2) finishMetro();
  }, [beat]);

  const onWrong = (midi) => {
    if (result) return;
    setMiss(midi);
    misses.current += 1;
  };
  const onHit = ({ index: i, time: t }) => {
    if (result) return;
    setMiss(null);
    times.current[i] = t;
    const start = startAt ?? t;
    if (startAt == null) setStartAt(t);
    if (i + 1 < seq.length) {
      setIndex(i + 1);
      return;
    }
    if (metro) {
      finishMetro();
      return;
    }
    const ms = t - start;
    const isBest = best == null || ms < best;
    setProgress((p) => {
      let next = addPractice(p, Date.now(), { sec: Math.round(ms / 1000) });
      if (isBest) next = { ...next, bests: { ...next.bests, patterns: { ...(next.bests.patterns || {}), [key]: Math.round(ms) } } };
      return next;
    });
    setResult({ ms, isBest, prev: best });
  };

  const resetRun = () => {
    times.current = [];
    misses.current = 0;
    setIndex(0);
    setStartAt(null);
    setResult(null);
    setMiss(null);
    setRunId((n) => n + 1);
  };
  const stopDemo = () => {
    stopPlayback();
    setDemo(null);
  };
  const listen = () => {
    if (demo != null) return stopDemo();
    restart();
    const sec = playSequence(seq.map((n) => n.midi), { noteSec: stepMs(bpm, sub) / 1000, a4: settings.a4, onNote: setDemo, onEnd: () => setDemo(null) });
    if (sec) setDemo(0);
    return undefined;
  };
  const restart = () => {
    if (settings.micExplained && mic.status !== 'running') startMic();
    stopDemo();
    stopMetro();
    resetRun();
  };
  /** Metronom starten (aus einem Tipp heraus): einzählen, danach wertet das Mikrofon. */
  const startMetro = (newBpm = bpm) => {
    stopDemo();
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

  const expected = seq[demo ?? index];
  const doneSet = new Set();
  if (!result && !sequence) {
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
      range={range}
      withOpen={!!range && range[0] === 0}
      names={names}
      size="md"
      highlightString={result && demo == null ? null : expected.string}
      cell={(s, f) => {
        const n = pattern.notes.find((x) => x.string === s && x.fret === f);
        if (!n) return null;
        const lbl = label(n);
        if (result && demo == null) return { className: 'bg-emerald-500 text-emerald-950', label: lbl };
        if (n === expected || (n.string === expected.string && n.fret === expected.fret)) return { className: 'bg-amber-400 text-amber-950 ring-2 ring-amber-200', label: lbl, sounding: demo != null };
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
            <>
            <Card className={`py-6 text-center ${result ? (result.timing && !result.timing.clean ? 'border-amber-400' : 'border-emerald-500') : miss != null ? 'border-orange-500' : ''}`}>
              {demo != null ? (
                <>
                  <p className="text-slate-400 text-sm">Hör zu · {bpm} BPM</p>
                  <p className="text-7xl font-black my-1">{noteName(expected.midi, names)}</p>
                  <p className="text-slate-300 font-bold">Ton {demo + 1} von {seq.length}</p>
                </>
              ) : result?.timing ? (
                <TempoResult result={result} sub={sub} bestBpm={bestBpm} onStart={startMetro} onClose={restart} />
              ) : metro && beat == null ? (
                <>
                  <p className="text-slate-400 text-sm">Metronom · {SUBDIVISIONS.find((x) => x.value === sub)?.label}</p>
                  <div className="flex items-center justify-between gap-2 my-1">
                    <TempoButton label="5 BPM langsamer" icon={Minus} onClick={() => setMetro({ metroBpm: bpm - 5 })} disabled={clampBpm(bpm - 5, sub) === bpm} />
                    <p className="text-6xl font-black tabular">{bpm} <span className="text-xl text-slate-400">BPM</span></p>
                    <TempoButton label="5 BPM schneller" icon={Plus} onClick={() => setMetro({ metroBpm: bpm + 5 })} disabled={clampBpm(bpm + 5, sub) === bpm} />
                  </div>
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
                    Ton {index + 1} von {seq.length}{sequence ? '' : ` · ${direction}`}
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
            {sequence && beat == null && (
              <button onClick={listen} className="w-full mt-3 py-3 rounded-2xl bg-slate-900 border-2 border-slate-800 font-bold flex items-center justify-center gap-2">
                <Volume2 className="w-5 h-5 text-indigo-400" /> {demo != null ? 'Stopp' : 'Anhören'}
              </button>
            )}
            {beat != null && (
              <button onClick={restart} className="w-full mt-3 py-3 rounded-2xl bg-slate-900 border-2 border-slate-800 font-bold">
                Metronom stoppen
              </button>
            )}
            {beat == null && footer?.(!!result)}
            </>
          }
          right={
            <>
              <Card className="p-3 mt-4">
                {board}
                {sequence && <Tab strings={strings} names={names} seq={seq} per={sub} current={demo ?? (result ? null : index)} />}
              </Card>
              {!result && (
                <SequenceListener
                  settings={settings}
                  midis={seq.map((n) => n.midi)}
                  runId={runId}
                  active={demo == null && (!metro || open)}
                  // Frei gespielt zählt jeder Ton; im Tempo darf ein überhörter Ton nicht aufhalten
                  maxSkip={metro ? 2 : 0}
                  minGapMs={metro ? stepMs(bpm, sub) * 0.4 : 0}
                  onHit={onHit}
                  onWrong={onWrong}
                />
              )}
              {beat == null && (
                <div className="mt-3">
                  <MetroSettings on={metro} sub={sub} sound={settings.metroSound} onChange={setMetro} />
                  <p className="text-xs text-slate-500 text-center">Zählt nicht im Lernstand.</p>
                </div>
              )}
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
  const through = timing.heard >= timing.total * 0.6;
  const missing = timing.total - timing.heard;
  return (
    <>
      {through ? (
        <>
          <p className="text-slate-400">{timing.clean ? 'Sauber im Tempo' : 'Durchgespielt'} · {bpm} BPM</p>
          <p className="text-6xl font-black tabular my-1">{Math.round(timing.share * 100)} %</p>
          <p className="text-slate-300 font-bold">im Takt · im Mittel ±{timing.spread} ms</p>
          {drift && <p className="text-sm text-slate-400 mt-1">{drift}</p>}
          {missing > 0 && <p className="text-sm text-slate-400 mt-1">{missing === 1 ? '1 Ton' : `${missing} Töne`} nicht gehört</p>}
        </>
      ) : (
        <>
          <p className="text-slate-400">Nicht durchgekommen · {bpm} BPM</p>
          <p className="text-6xl font-black tabular my-1">{timing.heard}</p>
          <p className="text-slate-300 font-bold">von {timing.total} Tönen gehört</p>
        </>
      )}
      {result.misses > 0 && <p className="text-sm text-slate-400 mt-1">{result.misses === 1 ? '1 falscher Ton' : `${result.misses} falsche Töne`}</p>}
      {result.isBest ? (
        <p className="font-bold text-emerald-400 mt-1">Neues Höchsttempo</p>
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

function TempoButton({ label, icon: Icon, onClick, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label} className="w-14 h-14 flex-shrink-0 rounded-2xl bg-slate-950 border-2 border-slate-800 flex items-center justify-center disabled:opacity-40">
      <Icon className="w-6 h-6" />
    </button>
  );
}

/** Selten gebraucht, deshalb zugeklappt; das Tempo steht direkt über „Start“. */
function MetroSettings({ on, sub, sound, onChange }) {
  const unit = SUBDIVISIONS.find((x) => x.value === sub)?.label;
  return (
    <Collapsible title="Einstellungen" summary={on ? `Metronom · ${unit} · Klick ${sound ? 'an' : 'aus'}` : 'Frei, auf Zeit'} icon={Settings2}>
      <Segmented
        options={[{ value: false, label: 'Frei, auf Zeit' }, { value: true, label: 'Metronom' }]}
        value={on}
        onChange={(v) => onChange({ metroOn: v })}
      />
      {on && (
        <>
          <p className="text-xs text-slate-400 mt-4 mb-2">Notenwert: so viele Töne spielst du pro Schlag (bis {maxBpm(sub)} BPM).</p>
          <Segmented options={SUBDIVISIONS} value={sub} onChange={(v) => onChange({ metroSub: v })} />
          <p className="text-xs text-slate-400 mt-4 mb-2">Klick</p>
          <Segmented options={[{ value: true, label: 'Hörbar' }, { value: false, label: 'Nur Anzeige' }]} value={sound} onChange={(v) => onChange({ metroSound: v })} />
        </>
      )}
    </Collapsible>
  );
}
