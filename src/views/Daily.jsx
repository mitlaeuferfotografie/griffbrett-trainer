// Tagesrunde: Blöcke „Ton finden“ → Intervalle → CAGED (→ Triaden ab 10 Minuten) ohne Zwischenstopp, gemeinsame Auswertung.
// Die Übungen laufen unverändert, bekommen aber über `block` ihre Dauer und melden sich mit onDone zurück.
import React, { useState, useEffect, useMemo } from 'react';
import { Play, Unlock } from 'lucide-react';
import { getTuning } from '../lib/tunings.js';
import { todaysPlan } from '../lib/comeback.js';
import { todaySeconds } from '../lib/stats.js';
import { stopMic } from '../audio/mic.js';
import { useMicStatus, useWakeLock } from '../ui/hooks.js';
import { Card, Header, KeepMic } from '../ui/common.jsx';
import { Ring, STATUS_STYLE, STATUS_LABEL, improvedProps } from '../ui/board.jsx';
import { TrainingView } from './Training.jsx';
import { IntervalSession } from './Intervals.jsx';
import { CagedSession } from './CagedTrainer.jsx';
import { TriadSession } from './Triads.jsx';

const BETWEEN_MS = 4000;
const SESSIONS = { notes: TrainingView, intervals: IntervalSession, caged: CagedSession, triads: TriadSession };
const INTRO = {
  notes: 'Den genannten Ton auf der genannten Saite spielen.',
  intervals: 'Vom gezeigten Grundton aus das Intervall spielen.',
  caged: 'Die Lage der Form finden und das Arpeggio spielen.',
  triads: 'Die drei Töne einzeln von unten nach oben, jeden abdämpfen.',
};

export function DailyView({ settings, update, progress, setProgress, onAgain, onMenu }) {
  const tuning = getTuning(settings.tuningId, settings.stringCount);
  // Plan steht zu Beginn der Runde fest
  const { plan, comeback } = useMemo(
    () => todaysPlan({ settings, progress, tuning, now: Date.now() }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const mic = useMicStatus();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState('block'); // 'block' | 'between' | 'summary'
  const [inputMode, setInputMode] = useState('mic');
  const [done, setDone] = useState([]);

  useWakeLock(phase === 'between' || (phase === 'block' && mic.status === 'running'));
  // Das Mikrofon läuft zwischen den Blöcken weiter (iOS startet es nur nach einem Tipp)
  useEffect(() => () => stopMic(), []);
  useEffect(() => {
    if (phase === 'summary') stopMic();
  }, [phase]);
  useEffect(() => {
    if (phase !== 'between') return undefined;
    const id = setTimeout(() => setPhase('block'), BETWEEN_MS);
    return () => clearTimeout(id);
  }, [phase]);

  const onDone = (summary, { quit, inputMode: mode }) => {
    setDone((d) => [...d, { ...plan[index], summary }]);
    if (mode) setInputMode(mode);
    window.scrollTo(0, 0);
    let next = index + 1;
    // CAGED und Triaden brauchen das Mikrofon
    while (mode === 'tap' && plan[next]?.mic) next += 1;
    if (quit || next >= plan.length) {
      setPhase('summary');
      return;
    }
    setIndex(next);
    setPhase('between');
  };

  if (phase === 'summary') {
    return <DailySummary comeback={comeback} done={done} settings={settings} progress={progress} onAgain={onAgain} onMenu={onMenu} />;
  }

  const area = plan[index];
  if (phase === 'between') {
    return (
      <div>
        <Header title={`Block ${index + 1} von ${plan.length}`} onBack={() => setPhase('summary')} />
        <Card className="text-center py-12">
          <p className="text-slate-400 font-bold">Weiter mit</p>
          <p className="text-5xl font-black mt-2">{area.title}</p>
          <p className="text-slate-300 mt-4 mb-8">{INTRO[area.id]}</p>
          <button
            onClick={() => setPhase('block')}
            className="w-full py-4 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-lg flex items-center justify-center gap-2 active:scale-95 transition-transform"
          >
            <Play className="w-5 h-5" fill="currentColor" /> Los
          </button>
        </Card>
      </div>
    );
  }

  const Session = SESSIONS[area.id];
  return (
    <KeepMic.Provider value>
      <Session
        key={area.id}
        settings={settings}
        update={update}
        progress={progress}
        setProgress={setProgress}
        block={{ durationMs: area.sec * 1000, first: index === 0, comeback, inputMode, onDone }}
      />
    </KeepMic.Provider>
  );
}

function DailySummary({ comeback, done, settings, progress, onAgain, onMenu }) {
  const answers = done.reduce((n, d) => n + d.summary.answers, 0);
  const correct = done.reduce((n, d) => n + d.summary.correct, 0);
  const better = done.reduce((n, d) => n + d.summary.improved.length, 0);
  const unlocked = done.flatMap((d) => d.summary.unlocked);
  const milestones = done.flatMap((d) => d.summary.milestones || []);
  const today = todaySeconds(progress, Date.now());
  const goal = settings.sessionMinutes * 60;
  const units = done.reduce((n, d) => n + d.summary.units, 0);
  const held = done.reduce((n, d) => n + d.summary.held, 0);
  return (
    <div className="reveal">
      <Header title={comeback ? 'Willkommen zurück' : 'Tagesrunde beendet'} />
      {comeback && units > 0 && (
        <Card className="mb-4 text-center">
          <p className="text-slate-400 font-bold">{held ? 'Das sitzt noch' : 'Aufgefrischt'}</p>
          <p className="text-5xl font-black tabular mt-1">{held ? `${held} von ${units}` : units}</p>
          <p className="text-slate-300 text-sm mt-3">
            {held < units ? 'Der Rest kommt in den nächsten Runden wieder. ' : ''}Dein Lernstand ist nicht gesunken. Neues kommt erst morgen dazu.
          </p>
        </Card>
      )}
      <div className={`grid grid-cols-3 gap-2 mb-4 ${comeback ? 'hidden' : ''}`}>
        {[
          ['Antworten', answers],
          ['richtig', answers ? `${Math.round((correct / answers) * 100)} %` : '–'],
          ['verbessert', better],
        ].map(([k, v]) => (
          <div key={k} className="bg-slate-950 border-2 border-slate-800 rounded-2xl p-3 text-center">
            <div className="text-2xl font-black tabular">{v}</div>
            <div className="text-xs text-slate-400 mt-0.5">{k}</div>
          </div>
        ))}
      </div>
      <Card className="mb-4">
        <div className="divide-y divide-slate-800">
          {done.map((d) => (
            <div key={d.id} className="py-2">
              <div className="flex items-baseline justify-between gap-3">
              <span className="font-black text-lg">{d.label}</span>
              <span className="text-slate-300 text-sm tabular text-right">
                {!d.summary.answers ? 'keine Antworten' : comeback ? (d.summary.held ? `${d.summary.held} von ${d.summary.units} sitzen noch` : `${d.summary.units} aufgefrischt`) : `${d.summary.correct} von ${d.summary.answers} richtig`}
                {d.summary.improved.length ? ` · ${d.summary.improved.length} verbessert` : ''}
              </span>
              </div>
              {/* je verbesserte Einheit ein Punkt, der vom alten zum neuen Status wechselt */}
              {d.summary.improved.length > 0 && (
                <div className="flex flex-wrap gap-2 py-1.5">
                  {d.summary.improved.map((i) => {
                    const better = improvedProps(i.from);
                    return <span key={i.key} title={STATUS_LABEL[i.to]} className={`w-4 h-4 rounded-full ${STATUS_STYLE[i.to]} ${better.className}`} style={better.style} />;
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
        {unlocked.length > 0 && (
          <p className="mt-3 flex items-center gap-2 text-indigo-300 font-bold">
            <Unlock className="w-5 h-5 flex-shrink-0" /> Neu freigeschaltet: {unlocked.join(', ')}
          </p>
        )}
        {settings.showBests && milestones.length > 0 && (
          <ul className="mt-3 text-sm font-bold space-y-1">
            {milestones.map((m) => (
              <li key={m}>Meilenstein: {m}</li>
            ))}
          </ul>
        )}
      </Card>
      {settings.showGoals && (
        <Card className="mb-4 flex items-center gap-4">
          <Ring value={today / goal} done={today >= goal}>
            <span className="text-sm font-black tabular">{Math.floor(today / 60)}′</span>
          </Ring>
          <p className="text-slate-300 text-sm">{today >= goal ? 'Tagesziel erreicht.' : `Heute ${Math.floor(today / 60)} von ${settings.sessionMinutes} Minuten.`}</p>
        </Card>
      )}
      <div className="flex gap-3">
        <button onClick={onAgain} className="flex-1 py-4 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-lg active:scale-95 transition-transform">
          {comeback ? 'Weiter üben' : 'Noch eine Runde'}
        </button>
        <button onClick={onMenu} className="flex-1 py-4 rounded-2xl bg-slate-800 border-2 border-slate-700 font-bold active:scale-95 transition-transform">
          Fertig
        </button>
      </div>
    </div>
  );
}
