// „Aus dem Kopf“: CAGED-Formen ohne Gitarre auf dem leeren Griffbrett antippen (Logik: lib/cagedhead.js).
// Kein Mikrofon, keine Uhr. Töne lassen sich vor dem Prüfen wieder wegnehmen (kleine Bundfelder).
import React, { useState, useRef, useEffect } from 'react';
import { Check, X } from 'lucide-react';
import { getTuning } from '../lib/tunings.js';
import { getScale, keyName, degreeLabel } from '../lib/scales.js';
import { addPractice } from '../lib/stats.js';
import { HEAD_TASKS, HEAD_FRETS, createHeadRound, nextHeadTask, judgeHead, advanceHead, recordHead } from '../lib/cagedhead.js';
import { Card, Header, namesOf } from '../ui/common.jsx';
import { Fretboard, ProgressBar } from '../ui/board.jsx';

const NEXT_MS = 1600;
const MAX_TASK_SEC = 60; // länger liegt das Handy wohl nur herum

export function CagedHeadRound({ settings, progress, setProgress, onAgain, onHome }) {
  const { strings } = getTuning(settings.tuningId, settings.stringCount);
  const names = namesOf(settings);
  const prefer = settings.accidentals === 'sharp' ? 'sharp' : 'flat';
  const round = useRef(createHeadRound());
  const [task, setTask] = useState(() => nextHeadTask(strings, progress.caged, round.current));
  const [taps, setTaps] = useState(() => new Set());
  const [result, setResult] = useState(null);
  const [right, setRight] = useState(0);
  const [done, setDone] = useState(false);
  const shownAt = useRef(Date.now());
  const timer = useRef(null);
  const caged = useRef(progress.caged);
  caged.current = progress.caged;
  useEffect(() => () => clearTimeout(timer.current), []);

  const finish = () => {
    clearTimeout(timer.current);
    if (!round.current.asked) {
      onHome();
      return;
    }
    setProgress((p) => ({ ...p, totals: { ...p.totals, sessions: p.totals.sessions + 1 } }));
    setDone(true);
  };

  const next = () => {
    clearTimeout(timer.current);
    if (round.current.asked >= HEAD_TASKS) {
      finish();
      return;
    }
    setTask(nextHeadTask(strings, caged.current, round.current));
    setTaps(new Set());
    setResult(null);
    shownAt.current = Date.now();
  };

  const toggle = (s, f) => {
    const k = `${s}:${f}`;
    setTaps((old) => {
      const n = new Set(old);
      if (!n.delete(k)) n.add(k);
      return n;
    });
  };

  const check = () => {
    if (result) return;
    const res = judgeHead(task, taps);
    const now = Date.now();
    const sec = Math.min(MAX_TASK_SEC, Math.round((now - shownAt.current) / 1000));
    setProgress((p) => addPractice({ ...p, caged: { ...p.caged, head: recordHead(p.caged.head, task, res.correct) } }, now, { sec, answers: 1, correct: res.correct ? 1 : 0 }));
    round.current = advanceHead(round.current, task, res.correct);
    if (res.correct) {
      setRight((n) => n + 1);
      timer.current = setTimeout(next, NEXT_MS);
    }
    setResult(res);
  };

  if (done || !task) {
    const { asked } = round.current;
    return (
      <div className="reveal">
        <Header title="Aus dem Kopf" />
        <Card className="mb-4 text-center">
          <p className="text-5xl font-black tabular">
            {right} von {asked}
          </p>
          <p className="text-slate-300 mt-2">{asked === 1 ? 'Aufgabe' : 'Aufgaben'} richtig</p>
          <p className="text-slate-400 text-sm mt-3">Im Lernstand zählt erst, was du auf der Gitarre spielst.</p>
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

  const scale = getScale(task.quality);
  const semis = new Map(task.pos.arp.map((n) => [`${n.string}:${n.fret}`, n.semis]));
  const cell = (s, f) => {
    const k = `${s}:${f}`;
    if (!result) return taps.has(k) ? { className: 'bg-indigo-400 text-indigo-950', label: '' } : null;
    if (result.hits.includes(k)) return { className: 'bg-emerald-500 text-emerald-950', label: degreeLabel(scale, semis.get(k)) };
    if (result.missed.includes(k)) return { className: 'bg-amber-400 text-amber-950 ring-2 ring-amber-200', label: degreeLabel(scale, semis.get(k)) };
    if (result.wrong.includes(k)) return { className: 'bg-orange-600 text-white', label: '×' };
    return null;
  };

  return (
    <div>
      <Header
        title={`${Math.min(HEAD_TASKS, round.current.asked + (result ? 0 : 1))} von ${HEAD_TASKS}`} onBack={finish}
        right={
          <button
            onClick={result ? next : check}
            className="hidden landscape:block px-8 h-12 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black active:scale-95 transition-transform"
          >
            {result ? 'Weiter' : taps.size ? 'Prüfen' : 'Lösung zeigen'}
          </button>
        }
      />
      <div className="-mt-3 mb-4 landscape:mb-1.5">
        <ProgressBar value={round.current.asked / HEAD_TASKS} />
      </div>
      <Card className={`py-5 landscape:py-2 text-center ${result ? (result.correct ? 'border-emerald-500' : 'border-orange-500') : ''}`}>
        <div className="landscape:flex landscape:items-center landscape:justify-center landscape:gap-6">
        <div className="landscape:flex landscape:items-baseline landscape:gap-3">
          <div className="text-6xl landscape:text-2xl font-black leading-none">{keyName(task.rootPc, scale, settings.naming, prefer)}</div>
          <div className="text-3xl landscape:text-2xl font-black text-indigo-300 mt-2 landscape:mt-0">{task.shape}-Form</div>
        </div>
        <div className="min-h-[3rem] landscape:min-h-[1.75rem] mt-3 landscape:mt-0 flex items-center justify-center gap-2 font-bold">
          {!result ? (
            <span className="text-slate-300">{task.part === 'roots' ? 'Wo liegen die Grundtöne dieser Form?' : 'Tipp die ganze Form an, alle Akkordtöne.'}</span>
          ) : result.correct ? (
            <span className="flex items-center gap-2 text-emerald-400 text-xl">
              <Check className="w-6 h-6" strokeWidth={3} /> Richtig
            </span>
          ) : (
            <span className="flex items-center gap-2 text-orange-400">
              <X className="w-6 h-6 flex-shrink-0" strokeWidth={3} /> {result.hits.length} von {task.targets.length} gefunden{result.missed.length ? ', gelb fehlt' : ''}
            </span>
          )}
        </div>
        </div>
        <div className="mt-3 landscape:mt-1">
          <Fretboard strings={strings} fretMax={HEAD_FRETS} range={[0, HEAD_FRETS]} withOpen names={names} size="lg" cell={cell} onCell={result ? undefined : toggle} />
        </div>
      </Card>
      <button
        onClick={result ? next : check}
        disabled={!result && !taps.size}
        className="landscape:hidden w-full mt-4 py-4 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-lg active:scale-95 transition-transform disabled:opacity-40"
      >
        {result ? 'Weiter' : 'Prüfen'}
      </button>
      {!result && (
        <button
          onClick={check}
          className={`landscape:hidden w-full mt-2 py-3 text-slate-400 font-bold ${taps.size ? 'invisible' : ''}`}
        >
          Lösung zeigen
        </button>
      )}
    </div>
  );
}
