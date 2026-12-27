// Triaden-Übung: „D-Dur · 1. Umkehrung · G-H-E“ – Lage finden und die drei Töne einzeln aufwärts spielen.
// Startseite mit Ansicht der Formen entlang des Halses. Eigener Lernstand progress.triads.
// Zeit = Aufgabe sichtbar bis dritter Ton; richtig bei höchstens TRIAD_MAX_MISSES Fehltönen und ohne Hilfe.
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Pause, Play, Square, Check, X, Eye, Unlock, SkipForward } from 'lucide-react';
import { noteName, pcName } from '../lib/notes.js';
import { getTuning } from '../lib/tunings.js';
import { getScale, keyName, degreeLabel, degreeRole } from '../lib/scales.js';
import { applyAnswer, status } from '../lib/srs.js';
import { createSession, pickTask, advanceSession } from '../lib/session.js';
import { addPractice, improvements, sessionSummary, fmtSec } from '../lib/stats.js';
import {
  STRING_SETS, INVERSIONS, TRIAD_GROUPS, TRIAD_MAX_MISSES, TRIAD_FAST_SEC, TRIAD_SLOW_SEC, setStrings, setLabel, triadKey, parseTriadKey,
  triadPositions, cagedShapeOf, triadUnits, computeTriadsUnlocked, triadUnlockProgress, makeTriadTask, stepTriad, expectedMidis,
} from '../lib/triads.js';
import { startMic } from '../audio/mic.js';
import { gentleDay } from '../lib/comeback.js';
import { useMicStatus } from '../ui/hooks.js';
import { Card, Header, MicGate, Split, Segmented, SelectField, namesOf } from '../ui/common.jsx';
import { Fretboard, MicAnswer, ProgressBar, Legend, STATUS_STYLE, STATUS_LABEL, fmtTime, improvedProps, improvedMap } from '../ui/board.jsx';

const FEEDBACK_OK_MS = 1800;
const FEEDBACK_WRONG_MS = 3500;
const OVERTIME_MS = 10000;
const GUARD_NEXT_MS = 60; // zwischen den drei Tönen kürzere Sperre als bei einer neuen Aufgabe
const START = { option: null, index: 0 };
const ROLE_STYLE = {
  root: 'bg-amber-400 text-amber-950 ring-2 ring-amber-200',
  third: 'bg-emerald-500 text-emerald-950',
  fifth: 'bg-sky-400 text-sky-950',
};

const qualityLabel = (q) => (q === 'minor' ? 'Moll' : 'Dur');
const preferOf = (settings) => (settings.accidentals === 'sharp' ? 'sharp' : 'flat');
const chordName = (rootPc, quality, settings) => keyName(rootPc, getScale(quality), settings.naming, preferOf(settings));
const fretSpan = (o) => (o.lo === o.hi ? `Bund ${o.lo}` : `Bund ${o.lo}–${o.hi}`);

/** Übersicht: Zeilen = Tongeschlecht × Saitengruppe, Spalten = Umkehrungen */
function TriadMap({ strings, units, unlocked, names, highlight }) {
  return (
    <div className="space-y-1.5">
      {TRIAD_GROUPS.slice(0, unlocked).flatMap((g) =>
        g.sets
          .filter((set) => setStrings(strings, set))
          .map((set) => (
            <div key={`${g.quality}:${set}`} className="flex items-center gap-1.5">
              <span className="w-24 flex-shrink-0 text-xs font-bold text-slate-300">
                {qualityLabel(g.quality)} {setLabel(strings, set, names)}
              </span>
              {INVERSIONS.map((inv) => {
                const key = triadKey(g.quality, set, inv.id);
                return (
                  <span
                    key={key}
                    style={improvedProps(highlight?.get(key)).style}
                    className={`flex-1 min-w-0 h-8 rounded-lg text-xs font-bold flex items-center justify-center ${STATUS_STYLE[status(units[key])]} ${
                      improvedProps(highlight?.get(key)).className
                    }`}
                  >
                    {inv.id ? `${inv.id}. Umk.` : 'Grundst.'}
                  </span>
                );
              })}
            </div>
          )),
      )}
    </div>
  );
}

/** Formen ansehen: alle drei Umkehrungen einer Saitengruppe entlang des Halses. */
function TriadBrowser({ strings, settings, names }) {
  const sets = STRING_SETS.filter((s) => setStrings(strings, s.id));
  const [rootPc, setRootPc] = useState(0);
  const [quality, setQuality] = useState('major');
  const [set, setSet] = useState(sets[0]?.id);
  const scale = getScale(quality);
  const list = INVERSIONS.flatMap((inv) => triadPositions(strings, { quality, set, inversion: inv.id }, rootPc).map((o) => ({ ...o, inv }))).sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  const cells = new Map(list.flatMap((o) => o.notes.map((n) => [`${n.string}:${n.fret}`, n])));
  return (
    <Card className="p-3 mb-4">
      <p className="font-black text-lg px-1 mb-2">Formen ansehen</p>
      <div className="grid grid-cols-[6rem_1fr] gap-2 mb-2">
        <SelectField label="Grundton" value={rootPc} onChange={(v) => setRootPc(Number(v))}>
          {Array.from({ length: 12 }, (_, p) => (
            <option key={p} value={p}>
              {pcName(p, { ...names, accidentals: 'both' })}
            </option>
          ))}
        </SelectField>
        <div className="flex items-end">
          <div className="w-full">
            <Segmented
              options={[
                { value: 'major', label: 'Dur' },
                { value: 'minor', label: 'Moll' },
              ]}
              value={quality}
              onChange={setQuality}
            />
          </div>
        </div>
      </div>
      <Segmented options={sets.map((s) => ({ value: s.id, label: setLabel(strings, s.id, names) }))} value={set} onChange={setSet} />
      <div className="mt-3">
        <Fretboard
          strings={strings}
          fretMax={15}
          range={[0, 15]}
          names={names}
          withOpen
          size="md"
          cell={(s, f) => {
            const n = cells.get(`${s}:${f}`);
            return n ? { className: ROLE_STYLE[degreeRole(n.semis)], label: degreeLabel(scale, n.semis) } : null;
          }}
        />
      </div>
      <ul className="mt-3 px-1 text-sm text-slate-300 space-y-1">
        {list.map((o) => {
          const shape = cagedShapeOf(strings, quality, rootPc, o.notes);
          return (
            <li key={`${o.inv.id}:${o.lo}`} className="flex justify-between gap-3">
              <span>
                <span className="font-bold">{o.inv.label}</span> · {o.inv.bass}
              </span>
              <span className="text-slate-400 tabular text-right">
                {fretSpan(o)}
                {shape ? ` · ${shape}-Form` : ''}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function TriadsView({ settings, update, progress, setProgress, onBack }) {
  const { strings } = getTuning(settings.tuningId, settings.stringCount);
  const names = namesOf(settings);
  const tp = progress.triads;
  const unlocked = computeTriadsUnlocked(strings, tp.units, tp.unlocked);
  const next = triadUnlockProgress(strings, tp.units, unlocked);
  const [phase, setPhase] = useState('home');
  const [runKey, setRunKey] = useState(0);

  const begin = () => {
    if (settings.micExplained) startMic();
    setRunKey((k) => k + 1);
    setPhase('run');
    window.scrollTo(0, 0);
  };

  if (phase === 'run') {
    return <TriadSession key={runKey} settings={settings} update={update} progress={progress} setProgress={setProgress} onAgain={begin} onHome={() => setPhase('home')} />;
  }

  return (
    <div>
      <Header title="Triaden" onBack={onBack} />
      <Card className="mb-4">
        <p className="text-slate-300 text-sm">
          Gefragt ist ein Dreiklang auf drei Saiten, z. B. „{chordName(2, 'major', settings)} · 1. Umkehrung · {setLabel(strings, 'GHE', names)}“. Spiel die drei Töne einzeln von unten nach oben. Die Zeit läuft bis zum dritten Ton.
        </p>
        <p className="text-sm text-slate-300 mt-2">
          <span className="font-bold">Jeden Ton vor dem nächsten abdämpfen.</span> Klingen die Töne ineinander, erkennt die App sie nicht.
        </p>
      </Card>
      <button
        onClick={begin}
        className="w-full py-5 mb-4 rounded-3xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-2xl flex items-center justify-center gap-3 active:scale-95 transition-transform"
      >
        <Play className="w-7 h-7" fill="currentColor" /> Start · {settings.sessionMinutes} Min
      </button>
      <TriadBrowser strings={strings} settings={settings} names={names} />
      <Card className="mb-4">
        {next ? (
          <div className="mb-4">
            <div className="flex justify-between text-sm mb-1.5">
              <span className="text-slate-400">
                Stufe {unlocked} von {TRIAD_GROUPS.length} · als Nächstes: <span className="text-slate-200 font-bold">{next.next.label}</span>
              </span>
              <span className="text-slate-400 tabular">{Math.round(next.value * 100)} %</span>
            </div>
            <ProgressBar value={next.value} />
          </div>
        ) : (
          <p className="text-sm text-slate-400 mb-4">Alle Formen freigeschaltet.</p>
        )}
        <TriadMap strings={strings} units={tp.units} unlocked={unlocked} names={names} />
        <div className="mt-3">
          <Legend />
        </div>
      </Card>
    </div>
  );
}

/** block: Teil der Tagesrunde (Dauer, onDone statt eigener Zusammenfassung) */
export function TriadSession({ settings, update, progress, setProgress, onAgain, onHome, block = null }) {
  const { strings } = getTuning(settings.tuningId, settings.stringCount);
  const names = namesOf(settings);
  const units = useMemo(() => triadUnits(strings, computeTriadsUnlocked(strings, progress.triads.units, progress.triads.unlocked)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const mic = useMicStatus();
  const [phase, setPhase] = useState('run');
  const [task, setTask] = useState(null);
  const [step, setStep] = useState(START);
  const [misses, setMisses] = useState(0);
  const [miss, setMiss] = useState(null);
  const [hinted, setHinted] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [summary, setSummary] = useState(null);
  const [arm, setArm] = useState({ id: 0, shownAt: 0, guardMs: undefined });

  const durationMs = block ? block.durationMs : settings.sessionMinutes * 60000;
  const blockRef = useRef(block);
  blockRef.current = block;
  const quitRef = useRef(false);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const elapsedRef = useRef(0);
  elapsedRef.current = elapsed;
  const sessionRef = useRef(createSession({ comeback: !!block?.comeback, noNew: gentleDay(progress, Date.now()) }));
  const resultsRef = useRef([]);
  const beforeRef = useRef(progress.triads.units);
  const timerRef = useRef(null);
  const lastMidi = useRef(null);
  const ids = useRef(0);
  const finishedRef = useRef(false);

  const running = phase === 'run' && !paused && mic.status === 'running';

  useEffect(() => {
    if (!running) return undefined;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const delta = now - last; // vorab berechnen: React führt die Funktion evtl. erst nach `last = now` aus
      setElapsed((e) => e + delta);
      last = now;
    }, 250);
    return () => clearInterval(id);
  }, [running]);

  const rearm = (shownAt) => {
    ids.current += 1;
    setArm((a) => ({ id: ids.current, shownAt: shownAt ?? a.shownAt, guardMs: shownAt == null ? GUARD_NEXT_MS : undefined }));
  };

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearTimeout(timerRef.current);
    const now = Date.now();
    const results = resultsRef.current;
    let p = addPractice(progressRef.current, now, { sec: Math.round(elapsedRef.current / 1000) });
    if (results.length && (!blockRef.current || blockRef.current.first)) p = { ...p, totals: { ...p.totals, sessions: p.totals.sessions + 1 } };
    const prev = p.triads.unlocked || 1;
    const nowUnlocked = gentleDay(p, now) ? prev : computeTriadsUnlocked(strings, p.triads.units, prev);
    p = { ...p, triads: { ...p.triads, unlocked: nowUnlocked } };
    setProgress(() => p);
    const result = {
      ...sessionSummary(results),
      improved: improvements(beforeRef.current, p.triads.units),
      unlocked: TRIAD_GROUPS.slice(prev, nowUnlocked).map((g) => g.label),
    };
    if (blockRef.current) {
      blockRef.current.onDone(result, { quit: quitRef.current });
      return;
    }
    setSummary(result);
    setPhase('summary');
  }, [setProgress, strings]);

  const nextTask = useCallback(() => {
    clearTimeout(timerRef.current);
    const t =
      elapsedRef.current < durationMs &&
      pickTask({ strings, positions: units, units: progressRef.current.triads.units, session: sessionRef.current, now: Date.now(), make: (st, u, kind) => makeTriadTask(st, u, kind) });
    if (!t) {
      finish();
      return;
    }
    setTask(t);
    setStep(START);
    setMisses(0);
    setMiss(null);
    setHinted(false);
    setFeedback(null);
    rearm(performance.now());
  }, [strings, units, durationMs, finish]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    nextTask();
    return () => clearTimeout(timerRef.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Ein angefangener Dreiklang darf zu Ende gespielt werden
    const over = elapsed >= durationMs + (step.index > 0 ? OVERTIME_MS : 0);
    if (phase === 'run' && over && !feedback) finish();
  }, [elapsed, durationMs, feedback, phase, finish, step.index]);

  // Zeit und Aufgabe beginnen erst, wenn sie wirklich zu sehen ist (Mikrofon-Start, Ende der Pause)
  useEffect(() => {
    if (running && task && !feedback) {
      setStep(START);
      rearm(performance.now());
    }
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  const complete = (ok, gaveUp = false) => {
    const now = Date.now();
    const correct = ok && !gaveUp;
    const rt = gaveUp ? null : (performance.now() - arm.shownAt) / 1000;
    setProgress((p) => {
      const u = { ...p.triads.units, [task.key]: applyAnswer(p.triads.units[task.key], { correct, rt, mode: 'mic', now, fastSec: TRIAD_FAST_SEC, slowSec: TRIAD_SLOW_SEC, gentle: gentleDay(p, now) }) };
      return addPractice({ ...p, triads: { ...p.triads, units: u } }, now, { answers: 1, correct: correct ? 1 : 0 });
    });
    sessionRef.current = advanceSession(sessionRef.current, task, correct);
    resultsRef.current.push({ key: task.key, correct, rt, mode: 'mic' });
    setFeedback({ correct, rt, gaveUp });
    timerRef.current = setTimeout(nextTask, correct ? FEEDBACK_OK_MS : FEEDBACK_WRONG_MS);
  };

  const onNote = (heard) => {
    if (!task || feedback) return;
    const midi = Math.round(heard);
    lastMidi.current = midi;
    const { result, state } = stepTriad(task, step, midi);
    if (result === 'miss') setMisses((m) => m + 1);
    setMiss(result === 'miss' || result === 'search' ? midi : null);
    setStep(state);
    if (result === 'done') complete(misses <= TRIAD_MAX_MISSES && !hinted);
    else rearm();
  };

  // Zurück/Beenden: in der Tagesrunde endet damit die ganze Runde
  const quit = () => {
    quitRef.current = true;
    finish();
  };

  const togglePause = () => {
    if (!paused) {
      clearTimeout(timerRef.current);
      setPaused(true);
    } else {
      // Die Pause gibt das Mikrofon frei; hier im Tipp wieder starten (iOS)
      if (settings.micExplained && mic.status !== 'running') startMic();
      setPaused(false);
      if (feedback) nextTask();
    }
  };

  if (phase === 'summary') {
    return (
      <div className="reveal">
        <Header title="Session beendet" />
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            ['Triaden', summary.answers],
            ['richtig', summary.answers ? `${Math.round(summary.rate * 100)} %` : '–'],
            ['Ø Zeit', summary.avgRt != null ? fmtSec(summary.avgRt) : '–'],
          ].map(([k, v]) => (
            <div key={k} className="bg-slate-950 border-2 border-slate-800 rounded-2xl p-3 text-center">
              <div className="text-2xl font-black tabular">{v}</div>
              <div className="text-xs text-slate-400 mt-0.5">{k}</div>
            </div>
          ))}
        </div>
        <Card className="mb-4">
          {summary.improved.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {summary.improved.slice(0, 12).map((i) => {
                const k = parseTriadKey(i.key);
                return (
                  <span key={i.key} className={`px-2.5 py-1 rounded-lg text-xs font-bold ${STATUS_STYLE[i.to]}`}>
                    {qualityLabel(k.quality)} {setLabel(strings, k.set, names)}, {INVERSIONS[k.inversion].label} → {STATUS_LABEL[i.to]}
                  </span>
                );
              })}
            </div>
          )}
          {summary.unlocked.length > 0 && (
            <p className="mb-3 flex items-center gap-2 text-indigo-300 font-bold">
              <Unlock className="w-5 h-5" /> Neu freigeschaltet: {summary.unlocked.join(', ')}
            </p>
          )}
          <TriadMap
            strings={strings}
            units={progress.triads.units}
            unlocked={computeTriadsUnlocked(strings, progress.triads.units, progress.triads.unlocked)}
            names={names}
            highlight={improvedMap(summary.improved)}
          />
        </Card>
        <div className="flex gap-3">
          <button onClick={onAgain} className="flex-1 py-4 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-lg active:scale-95 transition-transform">
            Noch eine Runde
          </button>
          <button onClick={onHome} className="flex-1 py-4 rounded-2xl bg-slate-800 border-2 border-slate-700 font-bold active:scale-95 transition-transform">
            Fertig
          </button>
        </div>
      </div>
    );
  }

  const remaining = Math.max(0, durationMs - elapsed);
  const scale = task ? getScale(task.quality) : null;
  const option = task ? task.options[step.option ?? 0] : null;
  const inv = task ? INVERSIONS[task.inversion] : null;
  const title = task ? chordName(task.rootPc, task.quality, settings) : '';
  const setIdx = task ? setStrings(strings, task.set) : [];
  const caged = task && feedback ? cagedShapeOf(strings, task.quality, task.rootPc, option.notes) : null;

  const board = task && (
    <Fretboard
      strings={strings}
      fretMax={15}
      range={[0, 15]}
      names={names}
      withOpen
      size="md"
      pop
      cell={(s, f) => {
        const i = option.notes.findIndex((n) => n.string === s && n.fret === f);
        if (i < 0) return null;
        const label = degreeLabel(scale, option.notes[i].semis);
        if (i < step.index && !feedback) return { className: 'bg-emerald-500 text-emerald-950', label };
        if (feedback || hinted) return { className: ROLE_STYLE[degreeRole(option.notes[i].semis)], label };
        return null;
      }}
    />
  );

  return (
    <div>
      <Header
        title={fmtTime(remaining)}
        onBack={quit}
        right={
          <button onClick={togglePause} aria-label={paused ? 'Weiter' : 'Pause'} className="w-12 h-12 rounded-2xl bg-slate-900 border-2 border-slate-800 flex items-center justify-center">
            {paused ? <Play className="w-6 h-6" /> : <Pause className="w-6 h-6" />}
          </button>
        }
      />
      <div className="-mt-3 mb-4">
        <ProgressBar value={elapsed / durationMs} />
      </div>
      {paused ? (
        <Card className="text-center py-12">
          <p className="text-3xl font-black mb-2">Pause</p>
          <div className="flex gap-3 mt-6">
            <button onClick={togglePause} className="flex-1 py-4 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-lg">
              Weiter
            </button>
            <button onClick={quit} className="flex-1 py-4 rounded-2xl bg-slate-800 border-2 border-slate-700 font-bold flex items-center justify-center gap-2">
              <Square className="w-4 h-4" /> Beenden
            </button>
          </div>
        </Card>
      ) : (
        <MicGate settings={settings} update={update}>
          {task && (
            <Split
              left={
                <Card className={`py-5 text-center ${feedback ? (feedback.correct ? 'border-emerald-500' : 'border-orange-500') : miss != null ? 'border-orange-500' : ''}`}>
                  {!feedback ? (
                    <>
                      <div className="text-6xl font-black leading-none">{title}</div>
                      <div className="text-3xl font-black text-indigo-300 mt-2">{inv.label}</div>
                      <div className="text-2xl font-black mt-1">{setIdx.map((s) => pcName(strings[s] % 12, names)).join('-')}</div>
                      <p className="text-slate-300 mt-3">{step.index === 0 ? inv.bass : `Ton ${step.index + 1} von 3`}</p>
                      <p className={`h-6 mt-1 font-bold ${miss != null ? 'text-orange-400' : 'text-slate-500 text-sm'}`}>
                        {miss != null ? `nicht ${noteName(miss, names)}` : misses ? `${misses} ${misses === 1 ? 'Fehlton' : 'Fehltöne'}` : ''}
                      </p>
                      {task.kind === 'new' && (
                        <span className="inline-block mt-1 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400 text-indigo-300 text-sm font-bold">neu</span>
                      )}
                    </>
                  ) : (
                    <div className="py-2">
                      <div className={`flex items-center justify-center gap-3 ${feedback.correct ? 'text-emerald-400' : 'text-orange-400'}`}>
                        {feedback.correct ? <Check className="w-10 h-10" strokeWidth={3} /> : <X className="w-10 h-10" strokeWidth={3} />}
                        <span className="text-3xl font-black">{feedback.correct ? 'Richtig' : feedback.gaveUp ? 'Lösung' : hinted ? 'Mit Hilfe' : 'Zu viele Fehltöne'}</span>
                        {feedback.correct && (
                          <span className={`text-xl font-bold tabular ${feedback.rt <= TRIAD_FAST_SEC ? 'text-emerald-300' : 'text-slate-400'}`}>{fmtSec(feedback.rt)}</span>
                        )}
                      </div>
                      <p className="text-slate-300 mt-1">
                        {title} · {inv.label} · {fretSpan(option)}
                      </p>
                      {caged && <p className="text-slate-400 text-sm mt-1">Teil der {caged}-Form</p>}
                    </div>
                  )}
                  <div className="landscape:hidden mt-4">{board}</div>
                </Card>
              }
              right={
                <>
                  <Card className="hidden landscape:block p-3">{board}</Card>
                  <MicAnswer
                    settings={settings}
                    task={arm}
                    armed={!feedback && running}
                    blockMidi={lastMidi.current}
                    onNote={onNote}
                    isCorrect={(m) => expectedMidis(task, step).includes(Math.round(m))}
                  />
                  {!feedback && (
                    <div className="flex gap-2 mt-4">
                      <button
                        onClick={() => setHinted(true)}
                        disabled={hinted}
                        className="flex-1 py-3 rounded-2xl bg-slate-900 border-2 border-slate-800 text-slate-400 font-bold flex items-center justify-center gap-2 disabled:opacity-40"
                      >
                        <Eye className="w-4 h-4" /> Form zeigen
                      </button>
                      <button
                        onClick={() => complete(false, true)}
                        className="flex-1 py-3 rounded-2xl bg-slate-900 border-2 border-slate-800 text-slate-400 font-bold flex items-center justify-center gap-2"
                      >
                        <SkipForward className="w-4 h-4" /> Weiter
                      </button>
                    </div>
                  )}
                  <p className="text-xs text-slate-500 text-center mt-3">Töne einzeln spielen und abdämpfen. „Form zeigen“ hilft weiter, zählt dann aber als nicht gekonnt.</p>
                </>
              }
            />
          )}
        </MicGate>
      )}
    </div>
  );
}
