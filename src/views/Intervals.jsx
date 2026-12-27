// Ausbaustufe 2: Intervalle als Griff-Formen. Ein Grundton wird auf dem Griffbrett gezeigt,
// gefragt ist z. B. „♭3 – eine Saite höher“. Gespielt wird nur der Zielton (exakt, mit Oktave).
// Gleiche Lernlogik wie „Ton finden“, eigener Lernstand (progress.intervals).
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Pause, Play, Square, Check, X, Mic, Hand, Eye, TrendingUp, Unlock, Shapes, Brain } from 'lucide-react';
import { noteName, octaveOf } from '../lib/notes.js';
import { spellName } from '../lib/scales.js';
import { getTuning } from '../lib/tunings.js';
import { stringName } from '../lib/fretboard.js';
import { applyAnswer, status, FAST_SEC } from '../lib/srs.js';
import { createSession, pickTask, advanceSession } from '../lib/session.js';
import { addPractice, improvements, sessionSummary, evaluateMilestones, fmtSec } from '../lib/stats.js';
import {
  INTERVALS, INTERVAL_GROUPS, shapeInfo, activeShapes, shapesFor, makeIntervalTask, judgeInterval,
  computeIntervalUnlocked, intervalUnlockProgress, offsetLabel, parseShapeKey, shapeShort, spellInterval, nameChoices,
  nameKey, chooseNameMode, applyNameAnswer, NAME_KNOWN,
} from '../lib/intervals.js';
import { startMic } from '../audio/mic.js';
import { gentleDay } from '../lib/comeback.js';
import { useMicStatus, useWakeLock } from '../ui/hooks.js';
import { Card, Header, MicGate, Segmented, Split, namesOf } from '../ui/common.jsx';
import { Fretboard, MicAnswer, ProgressBar, Legend, STATUS_STYLE, STATUS_LABEL, fmtTime, improvedProps, improvedMap } from '../ui/board.jsx';

const FEEDBACK_OK_MS = 1300;
const FEEDBACK_HEAD_MS = 2000; // Kopf-Modus: Zeit zum Vergleichen mit dem gedachten Namen
const FEEDBACK_WRONG_MS = 3200;

function shapeLabel(key) {
  const { semis, offset, fretDelta } = parseShapeKey(key);
  const info = shapeInfo(semis);
  const d = fretDelta === 0 ? '±0' : fretDelta > 0 ? `+${fretDelta}` : `−${-fretDelta}`;
  return `${info.degree}${info.down ? ' darunter' : ''} · ${offsetLabel(offset)}, ${d} Bünde`;
}

const DIR_OPTIONS = [
  { value: 'both', label: 'Beides' },
  { value: 'up', label: 'Aufwärts' },
  { value: 'down', label: 'Abwärts' },
];

const NAME_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'tap', label: 'Tippen' },
  { value: 'head', label: 'Kopf' },
  { value: 'off', label: 'Aus' },
];

const NAME_HELP = {
  auto: `Antippen, bis du den Namen ${NAME_KNOWN}× in Folge richtig hattest – dann im Kopf, mit gelegentlichen Stichproben.`,
  tap: 'Vor dem Spielen den Namen des Zieltons antippen. Name und Griff zählen getrennt.',
  head: 'Namen im Kopf (oder laut) sagen, spielen – danach wird er aufgedeckt.',
  off: 'Nur die Griff-Form spielen.',
};

function Toggle({ on, onClick, title, text }) {
  return (
    <button onClick={onClick} className="w-full flex items-center justify-between pt-4">
      <span className="text-left">
        <span className="font-bold block">{title}</span>
        <span className="text-xs text-slate-400">{text}</span>
      </span>
      <span className={`w-12 h-7 rounded-full p-1 transition-colors flex-shrink-0 ml-3 ${on ? 'bg-indigo-500' : 'bg-slate-700'}`}>
        <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

/** Übersicht aller Formen: Zeilen = Intervalle, Kästchen = Formen (=, +1, +2 Saiten; Bundabstand). */
export function ShapeMap({ strings, units, unlocked, highlight, dir = 'both' }) {
  const all = shapesFor(strings, dir);
  const activeKeys = new Set(activeShapes(strings, unlocked, dir).map((s) => s.key));
  return (
    <div className="space-y-1.5">
      {[...INTERVALS].reverse().map((iv) => {
        const shapes = all.filter((s) => s.deg === iv.semis).sort((a, b) => b.semis - a.semis || a.offset - b.offset || a.fretDelta - b.fretDelta);
        if (!shapes.length) return null;
        return (
          <div key={iv.semis} className="flex items-center gap-2">
            <span className="w-8 text-right font-black tabular">{iv.degree}</span>
            <div className="flex flex-wrap gap-1 flex-1">
              {shapes.map((s) => {
                const st = activeKeys.has(s.key) ? status(units[s.key]) : null;
                return (
                  <span
                    key={s.key}
                    title={shapeLabel(s.key)}
                    style={improvedProps(highlight?.get(s.key)).style}
                    className={`px-1.5 h-6 min-w-[2.5rem] rounded-md text-[10px] font-bold flex items-center justify-center tabular ${
                      st ? STATUS_STYLE[st] : 'bg-slate-900 text-slate-700 border border-slate-800'
                    } ${improvedProps(highlight?.get(s.key)).className}`}
                  >
                    {s.semis < 0 ? '↓ ' : ''}
                    {shapeShort(s)}
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
      <p className="text-[11px] text-slate-500 pt-1">Kästchen: Saitenwechsel (= gleiche, +1/+2 höher, −1/−2 tiefer) und Bundabstand, ↓ = darunter. Graue sind noch nicht freigeschaltet.</p>
    </div>
  );
}

function IntervalBoard({ strings, fretMax, names, task, feedback, onTap }) {
  const rootLabel = task.rootName || noteName(task.rootMidi, names);
  const showTarget = !!feedback;
  return (
    <Fretboard
      strings={strings}
      fretMax={fretMax}
      names={names}
      size={onTap ? 'lg' : 'md'}
      highlightString={task.string}
      pop
      cell={(s, f) => {
        if (s === task.rootString && f === task.rootFret) return { className: 'bg-indigo-500 text-white', label: rootLabel };
        if (showTarget && s === task.string && f === task.fret)
          return { className: 'bg-emerald-500 text-emerald-950', label: shapeInfo(task.semis).degree };
        if (showTarget && !feedback.correct && s === task.string && f === feedback.playedFret)
          return { className: 'bg-orange-500 text-orange-950', label: feedback.midi != null ? noteName(feedback.midi, names) : '' };
        return null;
      }}
      onCell={onTap}
      enabled={(s) => s === task.string}
    />
  );
}

export function IntervalsView({ settings, update, progress, setProgress, onBack }) {
  const tuning = getTuning(settings.tuningId, settings.stringCount);
  const strings = tuning.strings;
  const names = namesOf(settings);
  const ivp = progress.intervals;
  const dir = settings.intervalDir;
  const unlocked = computeIntervalUnlocked(strings, ivp.units, ivp.unlocked[tuning.id] || 1, dir);
  const next = intervalUnlockProgress(strings, ivp.units, unlocked, dir);
  const [phase, setPhase] = useState('home'); // home | run
  const [runKey, setRunKey] = useState(0);

  const begin = () => {
    if (settings.micExplained) startMic();
    setRunKey((k) => k + 1);
    setPhase('run');
  };

  if (phase === 'run') {
    return (
      <IntervalSession
        key={runKey}
        settings={settings}
        update={update}
        progress={progress}
        setProgress={setProgress}
        onAgain={begin}
        onHome={() => setPhase('home')}
      />
    );
  }

  return (
    <div>
      <Header title="Intervalle" onBack={onBack} />
      <Card className="mb-4">
        <p className="text-slate-300 text-sm">
          Ein Grundton wird auf dem Griffbrett gezeigt. Spiel das gefragte Intervall – darüber (gleiche Saite oder 1–2 Saiten höher) oder darunter („♭7 darunter“ = Stufe ♭7 der tieferen Oktave). So lernst du die Griff-Formen, auf denen Tonleitern, Arpeggien und CAGED aufbauen.
        </p>
        <p className="text-xs uppercase tracking-widest text-slate-400 font-bold mt-4 mb-2">Richtung</p>
        <Segmented options={DIR_OPTIONS} value={dir} onChange={(v) => update({ intervalDir: v })} />
        <p className="text-xs uppercase tracking-widest text-slate-400 font-bold mt-4 mb-2">Zielton benennen</p>
        <Segmented options={NAME_OPTIONS} value={settings.intervalNameMode} onChange={(v) => update({ intervalNameMode: v })} />
        <p className="text-xs text-slate-400 mt-2 px-1">{NAME_HELP[settings.intervalNameMode]}</p>
        <Toggle
          on={settings.intervalRootFirst}
          onClick={() => update({ intervalRootFirst: !settings.intervalRootFirst })}
          title="Grundton zuerst spielen"
          text="Erst den Grundton, dann das Intervall – trainiert auch das Hören."
        />
      </Card>
      <button
        onClick={begin}
        className="w-full py-5 mb-4 rounded-3xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-2xl flex items-center justify-center gap-3 active:scale-95 transition-transform"
      >
        <Play className="w-7 h-7" fill="currentColor" /> Start · {settings.sessionMinutes} Min
      </button>
      <Card className="mb-4">
        {next ? (
          <div className="mb-4">
            <div className="flex justify-between text-sm mb-1.5">
              <span className="text-slate-400">
                Stufe {unlocked} von {INTERVAL_GROUPS.length} · als Nächstes: <span className="text-slate-200 font-bold">{next.next.label}</span>
              </span>
              <span className="text-slate-400 tabular">{Math.round(next.value * 100)} %</span>
            </div>
            <ProgressBar value={next.value} />
          </div>
        ) : (
          <p className="text-sm text-slate-400 mb-4">Alle Intervalle freigeschaltet.</p>
        )}
        <div className="flex items-center gap-3 mb-3">
          <Shapes className="w-6 h-6 text-indigo-400" />
          <p className="font-black text-lg">Formen</p>
        </div>
        <ShapeMap strings={strings} units={ivp.units} unlocked={unlocked} dir={dir} />
        <div className="mt-3">
          <Legend />
        </div>
      </Card>
    </div>
  );
}

/** block: Teil der Tagesrunde (Dauer, Eingabeart, onDone statt eigener Zusammenfassung) */
export function IntervalSession({ settings, update, progress, setProgress, onAgain, onHome, block = null }) {
  const tuning = getTuning(settings.tuningId, settings.stringCount);
  const strings = tuning.strings;
  const names = namesOf(settings);
  const fretMax = settings.fretMax;
  const dir = settings.intervalDir;
  const rootFirst = settings.intervalRootFirst;
  const nameModeSetting = settings.intervalNameMode;
  const naming = settings.naming;
  const prefer = settings.accidentals === 'flat' ? 'flat' : 'sharp';
  const shapes = useMemo(
    () => activeShapes(strings, computeIntervalUnlocked(strings, progress.intervals.units, progress.intervals.unlocked[tuning.id] || 1, dir), dir),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const mic = useMicStatus();
  const [inputMode, setInputMode] = useState(block?.inputMode || 'mic');
  const [phase, setPhase] = useState('run');
  const [task, setTask] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [summary, setSummary] = useState(null);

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
  const beforeRef = useRef(progress.intervals.units);
  const timerRef = useRef(null);
  const lastMidiRef = useRef(null);
  const taskId = useRef(0);
  const finishedRef = useRef(false);
  const namesRef = useRef({ asked: 0, ok: 0 });
  const nameRetry = useRef({}); // Form → Grundton, dessen Zielton falsch benannt wurde
  const [stage, setStage] = useState('target'); // 'name' | 'root' | 'target'
  const [namePick, setNamePick] = useState(null); // { name, ok }
  const [rootHint, setRootHint] = useState(false);

  const inputModeRef = useRef(inputMode);
  inputModeRef.current = inputMode;
  const visible = inputMode === 'tap' || mic.status === 'running';
  const running = phase === 'run' && !paused && visible;
  useWakeLock(phase === 'run' && inputMode === 'tap');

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

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearTimeout(timerRef.current);
    const now = Date.now();
    const results = resultsRef.current;
    const sec = Math.round(elapsedRef.current / 1000);
    let p = addPractice(progressRef.current, now, { sec });
    if (results.length && (!blockRef.current || blockRef.current.first)) p = { ...p, totals: { ...p.totals, sessions: p.totals.sessions + 1 } };
    const prevUnlocked = p.intervals.unlocked[tuning.id] || 1;
    const unlockedNow = gentleDay(p, now) ? prevUnlocked : computeIntervalUnlocked(strings, p.intervals.units, prevUnlocked, dir);
    p = { ...p, intervals: { ...p.intervals, unlocked: { ...p.intervals.unlocked, [tuning.id]: unlockedNow } } };
    const ms = evaluateMilestones(p, strings, names, now);
    p = ms.progress;
    setProgress(() => p);
    const result = {
      ...sessionSummary(results),
      improved: improvements(beforeRef.current, p.intervals.units),
      unlocked: INTERVAL_GROUPS.slice(prevUnlocked, unlockedNow).map((g) => g.label),
      milestones: ms.newly,
      names: namesRef.current,
    };
    if (blockRef.current) {
      blockRef.current.onDone(result, { quit: quitRef.current, inputMode: inputModeRef.current });
      return;
    }
    setSummary(result);
    setPhase('summary');
  }, [strings, names, tuning.id, setProgress, dir]);

  const make = useCallback(
    (str, shape, kind) => ({ ...makeIntervalTask(str, shape, fretMax, Math.random, kind === 'retry' ? nameRetry.current[shape.key] : null), kind }),
    [fretMax],
  );

  const nextTask = useCallback(() => {
    clearTimeout(timerRef.current);
    if (elapsedRef.current >= durationMs) {
      finish();
      return;
    }
    const t = pickTask({ strings, positions: shapes, units: progressRef.current.intervals.units, session: sessionRef.current, now: Date.now(), make });
    if (!t || t.rootMidi == null) {
      finish();
      return;
    }
    taskId.current += 1;
    setFeedback(null);
    setRootHint(false);
    setNamePick(null);
    const sp = spellInterval(t.rootMidi, t.semis, prefer);
    const rootName = spellName(sp.root.letter, sp.root.acc, naming);
    const targetName = spellName(sp.target.letter, sp.target.acc, naming);
    const choices = nameChoices(sp.target).map((c) => ({ ...c, name: spellName(c.letter, c.acc, naming) }));
    const nKey = nameKey(t);
    const nameMode = chooseNameMode(nameModeSetting, progressRef.current.intervals.names, nKey);
    setStage(nameMode === 'tap' ? 'name' : rootFirst && inputModeRef.current === 'mic' ? 'root' : 'target');
    setTask({ ...t, rootName, targetName, choices, nameMode, nameKey: nKey, id: taskId.current, shownAt: performance.now() });
  }, [strings, shapes, durationMs, finish, make, rootFirst, nameModeSetting, naming, prefer]);

  const recordName = (key, ok) =>
    setProgress((p) => ({ ...p, intervals: { ...p.intervals, names: { ...p.intervals.names, [key]: applyNameAnswer(p.intervals.names[key], ok) } } }));

  // Name gewählt → weiter zum Spielen (bei falschem Namen bleibt die Lösung sichtbar)
  const pickName = (c) => {
    if (!task || stage !== 'name' || feedback) return;
    setNamePick({ name: c.name, ok: c.correct });
    namesRef.current = { asked: namesRef.current.asked + 1, ok: namesRef.current.ok + (c.correct ? 1 : 0) };
    recordName(task.nameKey, c.correct);
    setStage(rootFirst && inputModeRef.current === 'mic' ? 'root' : 'target');
    taskId.current += 1;
    setTask({ ...task, id: taskId.current, shownAt: performance.now() });
  };

  useEffect(() => {
    nextTask();
    return () => clearTimeout(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (running && task && !feedback) setTask((t) => (t ? { ...t, shownAt: performance.now() } : t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  useEffect(() => {
    if (phase === 'run' && elapsed >= durationMs && !feedback) finish();
  }, [elapsed, durationMs, feedback, phase, finish]);

  // Grundton-Stufe: erst der richtige Grundton, dann beginnt die Zeit für das Intervall
  const onMicNote = (midi, rtMs, mode) => {
    if (stage === 'root' && task) {
      lastMidiRef.current = midi;
      if (Math.round(midi) === task.rootMidi) {
        setRootHint(false);
        setStage('target');
        taskId.current += 1;
        setTask({ ...task, id: taskId.current, shownAt: performance.now() });
      } else {
        setRootHint(true);
        taskId.current += 1;
        setTask({ ...task, id: taskId.current });
      }
      return;
    }
    answer(midi, rtMs, mode);
  };

  const answer = (midi, rtMs, mode) => {
    if (!task || feedback || phase !== 'run') return;
    const now = Date.now();
    const played = midi == null ? { correct: false, playedFret: null, creditKey: task.key } : judgeInterval(strings, task, midi);
    // Name und Griff zählen getrennt: Ein falscher Name setzt nur die Namens-Serie zurück, nicht die Form.
    // Die Aufgabe kommt dann mit demselben Grundton bald wieder.
    const nameWrong = task.nameMode === 'tap' && !(namePick && namePick.ok);
    if (task.nameMode === 'tap' && !namePick) recordName(task.nameKey, false); // Lösung gezeigt, ohne zu benennen
    const res = { ...played, nameWrong };
    if (nameWrong) nameRetry.current[task.key] = { rootString: task.rootString, rootFret: task.rootFret };
    else delete nameRetry.current[task.key];
    const rt = midi == null ? null : rtMs / 1000;
    setProgress((p) => {
      const units = { ...p.intervals.units, [res.creditKey]: applyAnswer(p.intervals.units[res.creditKey], { correct: res.correct, rt, mode, now, gentle: gentleDay(p, now) }) };
      return addPractice({ ...p, intervals: { ...p.intervals, units } }, now, { answers: 1, correct: res.correct ? 1 : 0 });
    });
    sessionRef.current = advanceSession(sessionRef.current, task, res.correct && !nameWrong);
    resultsRef.current.push({ key: res.creditKey, correct: res.correct, rt, mode });
    if (midi != null) lastMidiRef.current = midi;
    setFeedback({ ...res, rt, midi });
    timerRef.current = setTimeout(nextTask, !res.correct || nameWrong ? FEEDBACK_WRONG_MS : task.nameMode === 'head' ? FEEDBACK_HEAD_MS : FEEDBACK_OK_MS);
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
      if (inputMode === 'mic' && settings.micExplained && mic.status !== 'running') startMic();
      setPaused(false);
      if (feedback) nextTask();
    }
  };

  if (phase === 'summary') {
    const highlight = improvedMap(summary.improved);
    return (
      <div className="reveal">
        <Header title="Session beendet" />
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            ['Antworten', summary.answers],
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
          <div className="flex items-center gap-3 mb-2">
            <TrendingUp className="w-6 h-6 text-indigo-400" />
            <p className="font-black text-lg">
              {summary.improved.length ? `${summary.improved.length} ${summary.improved.length === 1 ? 'Form' : 'Formen'} besser` : 'Geübt'}
            </p>
          </div>
          {summary.improved.length ? (
            <div className="flex flex-wrap gap-2">
              {summary.improved.slice(0, 12).map((i) => (
                <span key={i.key} className={`px-2.5 py-1 rounded-lg text-xs font-bold ${STATUS_STYLE[i.to]}`}>
                  {shapeLabel(i.key)} → {STATUS_LABEL[i.to]}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-slate-300 text-sm">„Sitzt“ braucht schnelle Antworten an mehreren Tagen – der Fortschritt zeigt sich über die nächsten Sessions.</p>
          )}
          {summary.names.asked > 0 && (
            <p className="text-slate-300 text-sm mt-3">
              Zielton richtig benannt: {summary.names.ok} von {summary.names.asked}
            </p>
          )}
          {summary.unlocked.length > 0 && (
            <p className="mt-3 flex items-center gap-2 text-indigo-300 font-bold">
              <Unlock className="w-5 h-5" /> Neu freigeschaltet: {summary.unlocked.join(', ')}
            </p>
          )}
          {settings.showBests && summary.milestones.length > 0 && (
            <ul className="mt-3 text-sm font-bold space-y-1">
              {summary.milestones.map((m) => (
                <li key={m}>Meilenstein: {m}</li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="mb-4">
          <ShapeMap
            strings={strings}
            units={progress.intervals.units}
            unlocked={computeIntervalUnlocked(strings, progress.intervals.units, progress.intervals.unlocked[tuning.id] || 1, dir)}
            highlight={highlight}
            dir={dir}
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
  const iv = task ? shapeInfo(task.semis) : null;

  return (
    <div>
      <Header
        title={fmtTime(remaining)}
        onBack={quit}
        right={
          <div className="flex gap-2">
            <button
              onClick={() => {
                // Beim Antippen gibt es keinen Grundton-Schritt
                if (inputMode === 'mic' && stage === 'root') setStage('target');
                setInputMode(inputMode === 'mic' ? 'tap' : 'mic');
              }}
              aria-label={inputMode === 'mic' ? 'Zu Antippen wechseln' : 'Zu Mikrofon wechseln'}
              className="w-12 h-12 rounded-2xl bg-slate-900 border-2 border-slate-800 flex items-center justify-center text-slate-300"
            >
              {inputMode === 'mic' ? <Mic className="w-5 h-5" /> : <Hand className="w-5 h-5" />}
            </button>
            <button
              onClick={togglePause}
              aria-label={paused ? 'Weiter' : 'Pause'}
              className="w-12 h-12 rounded-2xl bg-slate-900 border-2 border-slate-800 flex items-center justify-center"
            >
              {paused ? <Play className="w-6 h-6" /> : <Pause className="w-6 h-6" />}
            </button>
          </div>
        }
      />
      <div className="-mt-3 mb-4">
        <ProgressBar value={elapsed / durationMs} />
      </div>

      {paused ? (
        <Card className="text-center py-12">
          <p className="text-3xl font-black mb-2">Pause</p>
          <p className="text-slate-400 mb-6">Die Zeit ist angehalten.</p>
          <div className="flex gap-3">
            <button onClick={togglePause} className="flex-1 py-4 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-lg">
              Weiter
            </button>
            <button onClick={quit} className="flex-1 py-4 rounded-2xl bg-slate-800 border-2 border-slate-700 font-bold flex items-center justify-center gap-2">
              <Square className="w-4 h-4" /> Beenden
            </button>
          </div>
        </Card>
      ) : (
        <Split
          left={
          visible && task && (
            <Card className={`py-5 ${feedback ? (feedback.correct && !feedback.nameWrong ? 'border-emerald-500' : 'border-orange-500') : ''}`}>
              <div className="text-center mb-4 min-h-[8.5rem]">
                {!feedback ? (
                  <>
                    <div className="font-black leading-none tracking-tight text-slate-50 text-8xl">
                      {iv.down && <span className="text-5xl align-top text-slate-400 mr-1">↓</span>}
                      {iv.degree}
                    </div>
                    <div className="text-xl font-bold text-slate-300 mt-2">{iv.down ? `Stufe ${iv.degree} darunter · ${iv.distance}` : iv.name}</div>
                    <div className="text-lg text-slate-400">
                      {offsetLabel(task.offset)} · Grundton {task.rootName} auf der {stringName(strings, task.rootString, names, { dative: true })}
                    </div>
                    {stage === 'root' && (
                      <div className={`mt-3 inline-block px-4 py-1.5 rounded-full border-2 font-bold ${rootHint ? 'border-orange-500 text-orange-300' : 'border-indigo-400 text-indigo-200'}`}>
                        {rootHint ? 'Erst den Grundton' : 'Zuerst Grundton'} {task.rootName}{octaveOf(task.rootMidi)} spielen
                      </div>
                    )}
                    {task.nameMode === 'head' && (
                      <div className="mt-3 ml-2 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border-2 border-slate-600 text-slate-200 font-bold">
                        <Brain className="w-4 h-4" /> Namen des Zieltons denken
                      </div>
                    )}
                    {stage === 'name' && (
                      <div className="mt-4">
                        <p className="text-sm font-bold text-indigo-200 mb-2">Wie heißt der Zielton?</p>
                        <div className="grid grid-cols-4 gap-2">
                          {task.choices.map((c) => (
                            <button
                              key={c.name}
                              onClick={() => pickName(c)}
                              className="py-4 rounded-2xl bg-slate-950 border-2 border-slate-700 text-2xl font-black active:scale-95 active:border-indigo-400 transition-transform"
                            >
                              {c.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {stage !== 'name' && namePick && (
                      <div className={`mt-3 inline-block px-4 py-1.5 rounded-full border-2 font-bold ${namePick.ok ? 'border-emerald-500 text-emerald-300' : 'border-orange-500 text-orange-300'}`}>
                        {namePick.ok ? `Ziel: ${task.targetName}` : `${namePick.name} – richtig ist ${task.targetName}`}
                      </div>
                    )}
                    {task.kind === 'new' && (
                      <span className="inline-block mt-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400 text-indigo-300 text-sm font-bold">neu</span>
                    )}
                  </>
                ) : feedback.correct ? (
                  <div className="pt-6">
                  <div className="flex items-center justify-center gap-3 text-emerald-400">
                    <Check className="w-10 h-10" strokeWidth={3} />
                    <span className="text-3xl font-black">{task.targetName}</span>
                    {feedback.rt != null && (
                      <span className={`text-xl font-bold tabular ${feedback.rt <= FAST_SEC ? 'text-emerald-300' : 'text-slate-400'}`}>{fmtSec(feedback.rt)}</span>
                    )}
                  </div>
                  <p className="text-slate-300 mt-1">
                    {task.targetName} = {iv.down ? `Stufe ${iv.degree} unter` : `${iv.name} über`} {task.rootName}
                  </p>
                  {feedback.nameWrong && (
                    <p className="text-orange-300 font-bold mt-1">Griff richtig, Name falsch: {task.targetName}, nicht {namePick?.name}</p>
                  )}
                  </div>
                ) : (
                  <div className="pt-6">
                    <div className="flex items-center justify-center gap-3 text-orange-400">
                      <X className="w-10 h-10" strokeWidth={3} />
                      <span className="text-3xl font-black">{feedback.midi == null ? 'Lösung' : 'Daneben'}</span>
                    </div>
                    <p className="text-slate-300 mt-1">
                      {feedback.midi != null && <>Gespielt: {noteName(feedback.midi, names, { octave: true })} · </>}
                      Gesucht: {task.targetName}{octaveOf(task.targetMidi)} ({stringName(strings, task.string, names)}, Bund {task.fret})
                    </p>
                  </div>
                )}
              </div>
              <div className="landscape:hidden">
                <IntervalBoard
                  strings={strings}
                  fretMax={fretMax}
                  names={names}
                  task={task}
                  feedback={feedback}
                  onTap={inputMode === 'tap' && !feedback && stage !== 'name' ? (s, f) => answer(strings[s] + f, performance.now() - task.shownAt, 'tap') : undefined}
                />
              </div>
            </Card>
          )
          }
          right={
          <>
          {visible && task && (
            <Card className="hidden landscape:block p-3">
              <IntervalBoard
                strings={strings}
                fretMax={fretMax}
                names={names}
                task={task}
                feedback={feedback}
                onTap={inputMode === 'tap' && !feedback && stage !== 'name' ? (s, f) => answer(strings[s] + f, performance.now() - task.shownAt, 'tap') : undefined}
              />
            </Card>
          )}
          {inputMode === 'mic' && (
            <MicGate settings={settings} update={update} onTapMode={() => { if (stage === 'root') setStage('target'); setInputMode('tap'); }}>
              <MicAnswer
                settings={settings}
                task={task}
                armed={!feedback && running && stage !== 'name'}
                blockMidi={lastMidiRef.current}
                onNote={onMicNote}
                isCorrect={(m) =>
                  !!task && (stage === 'root' ? Math.round(m) === task.rootMidi : judgeInterval(strings, task, m).correct)
                }
              />
            </MicGate>
          )}
          {visible && task && !feedback && (
            <button
              onClick={() => answer(null, 0, inputMode)}
              className="w-full mt-4 py-3 rounded-2xl bg-slate-900 border-2 border-slate-800 text-slate-400 font-bold flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4" /> Lösung zeigen
            </button>
          )}
          {inputMode === 'tap' && <p className="text-xs text-slate-500 text-center mt-3">Zielbund auf der Zielsaite antippen. Antippen zählt schwächer: höchstens bis „wird“.</p>}
          </>
          }
        />
      )}
    </div>
  );
}
