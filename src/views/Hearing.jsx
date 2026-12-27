// Nachspielen: Die App spielt ein Intervall oder eine kurze Phrase vor, du spielst nach.
// Intervalle zählen im eigenen Lernstand (progress.hearing), Phrasen passen nur ihre Länge an.
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Pause, Play, Square, Check, X, Eye, Ear, Unlock, Volume2 } from 'lucide-react';
import { noteName } from '../lib/notes.js';
import { getTuning } from '../lib/tunings.js';
import { positionsForMidi } from '../lib/fretboard.js';
import { getScale, degreeLabel, degreeRole, keyName } from '../lib/scales.js';
import { shapeInfo, INTERVAL_GROUPS } from '../lib/intervals.js';
import { estimatePath } from '../lib/analysis.js';
import { applyAnswer, status } from '../lib/srs.js';
import { createSession, pickTask, advanceSession } from '../lib/session.js';
import { addPractice, improvements, sessionSummary, fmtSec } from '../lib/stats.js';
import {
  HEAR_FAST_SEC, HEAR_SLOW_SEC, HEAR_FRETS, PHRASE_MIN, PHRASE_MAX, hearingUnits, computeHearingUnlocked, hearingUnlockProgress,
  makeHearingTask, makePhraseTask, stepHearing, applyPhrase,
} from '../lib/hearing.js';
import { startMic } from '../audio/mic.js';
import { playSequence, stopPlayback } from '../audio/player.js';
import { gentleDay } from '../lib/comeback.js';
import { useMicStatus } from '../ui/hooks.js';
import { Card, Header, MicGate, Split, Segmented, namesOf } from '../ui/common.jsx';
import { Fretboard, MicAnswer, ProgressBar, Legend, STATUS_STYLE, STATUS_LABEL, fmtTime, improvedProps, improvedMap } from '../ui/board.jsx';

const NOTE_SEC = { interval: 0.85, phrase: 0.55 };
const TAIL_MS = 200; // Nachhall des Lautsprechers abwarten, bevor das Mikrofon wieder wertet
const GUARD_NEXT_MS = 60;
const FEEDBACK_OK_MS = 1800;
const FEEDBACK_WRONG_MS = 2000; // zusätzlich zum erneuten Vorspielen
const OVERTIME_MS = 15000;
const ROLE_STYLE = {
  root: 'bg-amber-400 text-amber-950 ring-2 ring-amber-200',
  third: 'bg-emerald-500 text-emerald-950',
  fifth: 'bg-sky-400 text-sky-950',
};
const mod12 = (x) => ((x % 12) + 12) % 12;

const shortLabel = (semis) => {
  const i = shapeInfo(semis);
  return `${i.down ? '↓' : '↑'}${i.degree}`;
};
const longLabel = (semis) => {
  const i = shapeInfo(semis);
  return i.down ? `Stufe ${i.degree} darunter · ${i.distance}` : `${i.name} aufwärts`;
};

function HearingMap({ units, unlocked, highlight }) {
  return (
    <div className="space-y-2">
      {INTERVAL_GROUPS.slice(0, unlocked).map((g, gi) => (
        <div key={g.id}>
          <p className="text-xs font-bold text-slate-400 mb-1">{g.label}</p>
          <div className="flex flex-wrap gap-1.5">
            {hearingUnits(gi + 1)
              .filter((u) => u.group === gi)
              .map((u) => (
                <span
                  key={u.key}
                  style={improvedProps(highlight?.get(u.key)).style}
                    className={`w-12 h-8 rounded-lg text-sm font-bold flex items-center justify-center ${STATUS_STYLE[status(units[u.key])]} ${improvedProps(highlight?.get(u.key)).className}`}
                >
                  {shortLabel(u.semis)}
                </span>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function HearingView({ settings, update, progress, setProgress, onBack }) {
  const hp = progress.hearing;
  const mode = settings.hearMode === 'phrases' ? 'phrases' : 'intervals';
  const unlocked = computeHearingUnlocked(hp.units, hp.unlocked);
  const next = hearingUnlockProgress(hp.units, unlocked);
  const [phase, setPhase] = useState('home');
  const [runKey, setRunKey] = useState(0);

  const begin = () => {
    if (settings.micExplained) startMic();
    setRunKey((k) => k + 1);
    setPhase('run');
    window.scrollTo(0, 0);
  };

  if (phase === 'run') {
    return <HearingSession key={runKey} mode={mode} settings={settings} update={update} progress={progress} setProgress={setProgress} onAgain={begin} onHome={() => setPhase('home')} />;
  }

  return (
    <div>
      <Header title="Nachspielen" onBack={onBack} />
      <div className="mb-3">
        <Segmented
          options={[
            { value: 'intervals', label: 'Intervalle' },
            { value: 'phrases', label: 'Phrasen' },
          ]}
          value={mode}
          onChange={(v) => update({ hearMode: v })}
        />
      </div>
      <Card className="mb-4">
        <p className="text-slate-300 text-sm">
          {mode === 'intervals'
            ? 'Du hörst zwei Töne. Den ersten siehst du auf dem Griffbrett, den zweiten findest du nach Gehör. Spiel den zweiten in derselben Oktave, die Saite ist egal. Der Grundton als Orientierung ist erlaubt.'
            : `Du hörst eine kurze Phrase ab dem gezeigten Grundton. Spiel sie ganz nach, Ton für Ton. Drei richtige in Folge verlängern sie um einen Ton, ein Fehler kürzt sie (${PHRASE_MIN} bis ${PHRASE_MAX} Töne). Zählt nicht im Lernstand.`}
        </p>
        <p className="text-sm text-slate-300 mt-2 flex items-start gap-2">
          <Volume2 className="w-5 h-5 text-indigo-400 flex-shrink-0" /> Lautstärke am Gerät aufdrehen. Während die App vorspielt, hört sie nicht zu.
        </p>
      </Card>
      <button
        onClick={begin}
        className="w-full py-5 mb-4 rounded-3xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-2xl flex items-center justify-center gap-3 active:scale-95 transition-transform"
      >
        <Play className="w-7 h-7" fill="currentColor" /> Start · {settings.sessionMinutes} Min
      </button>
      {mode === 'intervals' ? (
        <Card className="mb-4">
          {next ? (
            <div className="mb-4">
              <div className="flex justify-between gap-3 text-sm mb-1.5">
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
          <HearingMap units={hp.units} unlocked={unlocked} />
          <div className="mt-3">
            <Legend />
          </div>
        </Card>
      ) : (
        <Card className="mb-4 flex justify-between text-sm">
          <span className="text-slate-300">
            Aktuelle Länge: <span className="font-bold">{hp.phrase.len} Töne</span>
          </span>
          {settings.showBests && hp.phrase.best > 0 && <span className="text-slate-400">längste richtige: {hp.phrase.best}</span>}
        </Card>
      )}
    </div>
  );
}

function HearingSession({ mode, settings, update, progress, setProgress, onAgain, onHome }) {
  const { strings } = getTuning(settings.tuningId, settings.stringCount);
  const names = namesOf(settings);
  const units = useMemo(() => hearingUnits(computeHearingUnlocked(progress.hearing.units, progress.hearing.unlocked)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const mic = useMicStatus();
  const [phase, setPhase] = useState('run');
  const [task, setTask] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [sounding, setSounding] = useState(null); // Index des gerade klingenden Tons
  const [index, setIndex] = useState(0);
  const [misses, setMisses] = useState(0);
  const [miss, setMiss] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [summary, setSummary] = useState(null);
  const [arm, setArm] = useState({ id: 0, shownAt: 0 });

  const durationMs = settings.sessionMinutes * 60000;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const elapsedRef = useRef(0);
  elapsedRef.current = elapsed;
  const sessionRef = useRef(createSession({ noNew: gentleDay(progress, Date.now()) }));
  const resultsRef = useRef([]);
  const beforeRef = useRef(progress.hearing.units);
  const timerRef = useRef(null);
  const tailRef = useRef(null);
  const lastMidi = useRef(null);
  const ids = useRef(0);
  const readyAt = useRef(null); // Ende des ersten Vorspielens: ab hier läuft die Zeit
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

  const silence = () => {
    clearTimeout(tailRef.current);
    stopPlayback();
    setPlaying(false);
    setSounding(null);
  };

  const rearm = (guardMs) => {
    ids.current += 1;
    setArm({ id: ids.current, shownAt: performance.now(), guardMs });
  };

  /** Vorspielen; danach hört das Mikrofon wieder zu. Rückgabe: Dauer in ms */
  const play = (t) => {
    clearTimeout(tailRef.current);
    setPlaying(true);
    setSounding(null);
    const sec = playSequence(t.heard, {
      noteSec: NOTE_SEC[t.type],
      a4: settings.a4,
      onNote: setSounding,
      onEnd: () => {
        tailRef.current = setTimeout(() => {
          setPlaying(false);
          setSounding(null);
          if (readyAt.current == null) readyAt.current = performance.now();
          rearm(0); // TAIL_MS genügt als Sperre, wer sofort spielt, soll zählen
        }, TAIL_MS);
      },
    });
    if (!sec) setPlaying(false);
    return sec * 1000;
  };

  const replay = () => {
    setIndex(0);
    setMiss(null);
    play(task);
  };

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearTimeout(timerRef.current);
    silence();
    const now = Date.now();
    const results = resultsRef.current;
    let p = addPractice(progressRef.current, now, { sec: Math.round(elapsedRef.current / 1000) });
    if (results.length) p = { ...p, totals: { ...p.totals, sessions: p.totals.sessions + 1 } };
    const prev = p.hearing.unlocked || 1;
    const nowUnlocked = gentleDay(p, now) ? prev : computeHearingUnlocked(p.hearing.units, prev);
    p = { ...p, hearing: { ...p.hearing, unlocked: nowUnlocked } };
    setProgress(() => p);
    setSummary({
      ...sessionSummary(results),
      improved: improvements(beforeRef.current, p.hearing.units),
      unlocked: INTERVAL_GROUPS.slice(prev, nowUnlocked).map((g) => g.label),
    });
    setPhase('summary');
  }, [setProgress]); // eslint-disable-line react-hooks/exhaustive-deps

  const nextTask = useCallback(() => {
    clearTimeout(timerRef.current);
    silence();
    const hp = progressRef.current.hearing;
    let t = null;
    if (elapsedRef.current < durationMs) {
      t =
        mode === 'phrases'
          ? makePhraseTask(strings, hp.phrase.len)
          : pickTask({ strings, positions: units, units: hp.units, session: sessionRef.current, now: Date.now(), make: (st, u, kind) => makeHearingTask(st, u, kind) });
    }
    if (!t) {
      finish();
      return;
    }
    readyAt.current = null;
    setTask(t);
    setIndex(0);
    setMisses(0);
    setMiss(null);
    setFeedback(null);
  }, [strings, units, durationMs, finish, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    nextTask();
    return () => {
      clearTimeout(timerRef.current);
      clearTimeout(tailRef.current);
      stopPlayback();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Vorspielen, sobald eine Aufgabe da ist und das Mikrofon läuft (auch nach Pause oder Unterbrechung)
  useEffect(() => {
    if (running && task && !feedback) {
      readyAt.current = null;
      replay();
    }
    if (!running) silence();
  }, [task, running]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Eine vorgespielte Aufgabe darf noch beantwortet werden
    const over = elapsed >= durationMs + (task ? OVERTIME_MS : 0);
    if (phase === 'run' && over && !feedback) finish();
  }, [elapsed, durationMs, feedback, phase, finish, task]);

  const complete = (ok, heardMidi = null, gaveUp = false) => {
    const now = Date.now();
    const rt = gaveUp || readyAt.current == null ? null : (performance.now() - readyAt.current) / 1000;
    setProgress((p) => {
      const h = p.hearing;
      const hearing =
        task.type === 'phrase'
          ? { ...h, phrase: applyPhrase(h.phrase, ok) }
          : { ...h, units: { ...h.units, [task.key]: applyAnswer(h.units[task.key], { correct: ok, rt, mode: 'mic', now, fastSec: HEAR_FAST_SEC, slowSec: HEAR_SLOW_SEC, gentle: gentleDay(p, now) }) } };
      return addPractice({ ...p, hearing }, now, { answers: 1, correct: ok ? 1 : 0 });
    });
    if (task.type === 'interval') sessionRef.current = advanceSession(sessionRef.current, task, ok);
    resultsRef.current.push({ key: task.key, correct: ok, rt, mode: 'mic' });
    setFeedback({ correct: ok, rt, gaveUp, midi: heardMidi });
    // Bei Fehlern die Lösung noch einmal vorspielen
    timerRef.current = setTimeout(nextTask, ok ? FEEDBACK_OK_MS : play(task) + FEEDBACK_WRONG_MS);
  };

  const onNote = (heard) => {
    if (!task || feedback || playing) return;
    const midi = Math.round(heard);
    lastMidi.current = midi;
    const result = stepHearing(task, index, midi);
    if (result === 'done') {
      complete(true);
      return;
    }
    if (result === 'miss') {
      if (misses + 1 > task.maxMisses) {
        complete(false, midi);
        return;
      }
      setMisses(misses + 1);
    }
    setMiss(result === 'miss' ? midi : null);
    if (result === 'hit') setIndex(index + 1);
    rearm(GUARD_NEXT_MS);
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
            [mode === 'phrases' ? 'Phrasen' : 'Intervalle', summary.answers],
            ['richtig', summary.answers ? `${Math.round(summary.rate * 100)} %` : '–'],
            mode === 'phrases' ? ['Länge jetzt', progress.hearing.phrase.len] : ['Ø Zeit', summary.avgRt != null ? fmtSec(summary.avgRt) : '–'],
          ].map(([k, v]) => (
            <div key={k} className="bg-slate-950 border-2 border-slate-800 rounded-2xl p-3 text-center">
              <div className="text-2xl font-black tabular">{v}</div>
              <div className="text-xs text-slate-400 mt-0.5">{k}</div>
            </div>
          ))}
        </div>
        {mode === 'intervals' && (
          <Card className="mb-4">
            {summary.improved.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-3">
                {summary.improved.slice(0, 12).map((i) => (
                  <span key={i.key} className={`px-2.5 py-1 rounded-lg text-xs font-bold ${STATUS_STYLE[i.to]}`}>
                    {shortLabel(Number(i.key))} → {STATUS_LABEL[i.to]}
                  </span>
                ))}
              </div>
            )}
            {summary.unlocked.length > 0 && (
              <p className="mb-3 flex items-center gap-2 text-indigo-300 font-bold">
                <Unlock className="w-5 h-5 flex-shrink-0" /> Neu freigeschaltet: {summary.unlocked.join(', ')}
              </p>
            )}
            <HearingMap
              units={progress.hearing.units}
              unlocked={computeHearingUnlocked(progress.hearing.units, progress.hearing.unlocked)}
              highlight={improvedMap(summary.improved)}
            />
          </Card>
        )}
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
  const isPhrase = task?.type === 'phrase';
  const scale = getScale(isPhrase ? task.scaleId : 'major');
  // Vorschlag für die Lage: die wahrscheinlichsten Positionen der ganzen Folge
  const path = task ? estimatePath(task.heard, (m) => positionsForMidi(strings, m, HEAR_FRETS)) : [];
  // Zu sehen sind der Grundton, richtig gespielte Töne und nach der Antwort alles
  const visible = (i) => feedback || i === 0 || (isPhrase && i < index);
  const cells = new Map();
  path.forEach((pos, i) => {
    if (pos && visible(i)) cells.set(`${pos.string}:${pos.fret}`, mod12(task.heard[i] - task.rootMidi));
  });
  // Lichthof nur an sichtbaren Tönen, sonst wäre der gesuchte Ton verraten
  const lit = sounding != null && visible(sounding) ? path[sounding] : null;
  const name = (m) => noteName(m, names);

  const board = task && (
    <Fretboard
      strings={strings}
      fretMax={HEAR_FRETS}
      range={[0, HEAR_FRETS]}
      names={names}
      withOpen
      size="md"
      pop
      cell={(s, f) => {
        const semis = cells.get(`${s}:${f}`);
        return semis == null ? null : { className: ROLE_STYLE[degreeRole(semis)] || 'bg-slate-500 text-white', label: degreeLabel(scale, semis), sounding: !!lit && lit.string === s && lit.fret === f };
      }}
    />
  );

  return (
    <div>
      <Header
        title={fmtTime(remaining)}
        onBack={finish}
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
            <button onClick={finish} className="flex-1 py-4 rounded-2xl bg-slate-800 border-2 border-slate-700 font-bold flex items-center justify-center gap-2">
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
                      <div className="flex items-center justify-center gap-3">
                        {playing ? <Volume2 key={sounding} className={`w-10 h-10 text-indigo-400 ${sounding == null ? '' : 'note-pulse'}`} /> : <Ear className="w-10 h-10 text-slate-300" />}
                        <span className="text-4xl font-black">{playing ? 'Hör zu' : 'Du bist dran'}</span>
                      </div>
                      <p className="text-xl font-bold mt-3">
                        Grundton {name(task.rootMidi)}
                        {isPhrase && <span className="text-slate-400"> · {task.seq.length} Töne</span>}
                      </p>
                      <p className="text-slate-300 mt-1">
                        {isPhrase ? `${keyName(mod12(task.rootMidi), scale, settings.naming, settings.accidentals === 'sharp' ? 'sharp' : 'flat')} · Ton ${index + 1} von ${task.seq.length}` : 'Spiel den zweiten Ton'}
                      </p>
                      <p className="h-6 mt-1 font-bold text-orange-400">{miss != null ? `nicht ${name(miss)}` : ''}</p>
                      {task.kind === 'new' && (
                        <span className="inline-block mt-1 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400 text-indigo-300 text-sm font-bold">neu</span>
                      )}
                    </>
                  ) : (
                    <div className="py-2">
                      <div className={`flex items-center justify-center gap-3 ${feedback.correct ? 'text-emerald-400' : 'text-orange-400'}`}>
                        {feedback.correct ? <Check className="w-10 h-10" strokeWidth={3} /> : <X className="w-10 h-10" strokeWidth={3} />}
                        <span className="text-3xl font-black">{feedback.correct ? 'Richtig' : feedback.gaveUp ? 'Lösung' : 'Daneben'}</span>
                        {feedback.correct && !isPhrase && feedback.rt != null && (
                          <span className={`text-xl font-bold tabular ${feedback.rt <= HEAR_FAST_SEC ? 'text-emerald-300' : 'text-slate-400'}`}>{fmtSec(feedback.rt)}</span>
                        )}
                      </div>
                      {!isPhrase && <p className="text-xl font-bold mt-2">{longLabel(task.semis)}</p>}
                      <p className="text-slate-300 mt-1">{task.heard.map(name).join(' – ')}</p>
                      {feedback.midi != null && <p className="text-slate-400 text-sm mt-1">gespielt: {name(feedback.midi)}</p>}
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
                    armed={!feedback && running && !playing && arm.id > 0}
                    muted={playing}
                    blockMidi={lastMidi.current}
                    onNote={onNote}
                    isCorrect={(m) => Math.round(m) === task.seq[index]}
                  />
                  {!feedback && (
                    <div className="flex gap-2 mt-4">
                      <button
                        onClick={replay}
                        disabled={playing}
                        className="flex-1 py-3 rounded-2xl bg-slate-800 border-2 border-slate-700 font-bold flex items-center justify-center gap-2 disabled:opacity-40"
                      >
                        <Volume2 className="w-5 h-5" /> Nochmal
                      </button>
                      <button
                        onClick={() => complete(false, null, true)}
                        className="flex-1 py-3 rounded-2xl bg-slate-900 border-2 border-slate-800 text-slate-400 font-bold flex items-center justify-center gap-2"
                      >
                        <Eye className="w-4 h-4" /> Lösung
                      </button>
                    </div>
                  )}
                </>
              }
            />
          )}
        </MicGate>
      )}
    </div>
  );
}
