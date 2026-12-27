// Metal-Licks: Sweeps, Läufe, Riffs. Auswahl → Lick ansehen und Tonart wählen → üben (PatternRun
// mit Metronom, Tab und Anhören). Gemerkt wird das höchste saubere Tempo je Lick, unabhängig von der Tonart.
// Oder mehrere Licks ankreuzen und nacheinander üben (LickQueue).
import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, ListChecks, Minus, Play, Plus, Repeat, Square, Trophy, Volume2 } from 'lucide-react';
import { pcName } from '../lib/notes.js';
import { getTuning } from '../lib/tunings.js';
import { getScale, keyName } from '../lib/scales.js';
import { SUBDIVISIONS, clampBpm, stepMs } from '../lib/metronome.js';
import { LICKS, LICK_GROUPS, LEVELS, getLick, buildLick, lickRange, lickRoots, lickKey, lickBest, lickLabel, lickQueue, loopSlots, lickBase, lickVariants, sweepStrings, rememberLick } from '../lib/licks.js';
import { startMic, stopMic } from '../audio/mic.js';
import { playAlone, stopPlayback } from '../audio/player.js';
import { Card, Header, KeepMic, Segmented, SelectField, Split, namesOf } from '../ui/common.jsx';
import { Fretboard } from '../ui/board.jsx';
import { Tab } from '../ui/tab.jsx';
import { PatternRun } from './PatternRun.jsx';

const START_BPM = 60;

/** Lick in der gemerkten Tonart auf der aktiven Stimmung, samt Überschrift. */
function prepare(lick, settings) {
  const tuning = getTuning(settings.tuningId, settings.stringCount);
  const scale = getScale(lick.scaleId);
  const roots = lickRoots(lick);
  const chosen = settings.lickRoots?.[lickBase(lick)] ?? settings.lickRoots?.[lick.id];
  const built = buildLick(lick, tuning.strings, roots.includes(chosen) ? chosen : lick.root);
  const prefer = settings.accidentals === 'sharp' ? 'sharp' : 'flat';
  const named = lick.chord ? { ...scale, id: 'chord', short: lick.chord } : scale;
  const title = `${keyName(built.rootPc, named, settings.naming, prefer)} · Bund ${built.from}–${built.to}`;
  return { tuning, strings: tuning.strings, names: namesOf(settings), scale, roots, built, title };
}

export function LicksView({ settings, update, progress, setProgress, onBack }) {
  const [openId, setOpenId] = useState(null);
  const [run, setRun] = useState(false);
  const [queue, setQueue] = useState(null); // ids der Auswahl, während sie geübt wird
  const [picking, setPicking] = useState(false); // Liste zum Ankreuzen, bleibt nach der Runde offen
  const lick = getLick(openId);
  const data = { settings, update, progress, setProgress };

  const go = (id) => {
    setOpenId(id);
    setRun(false);
    window.scrollTo(0, 0);
  };
  const practise = (id) => {
    stopPlayback(); // gibt die Tonausgabe fürs Mikrofon frei
    if (settings.micExplained) startMic();
    setOpenId(id);
    setRun(true);
    window.scrollTo(0, 0);
  };
  const startQueue = () => {
    if (settings.micExplained) startMic();
    setQueue(lickQueue(settings.lickPicks, settings.lickMixed));
    window.scrollTo(0, 0);
  };

  if (queue) return <LickQueue ids={queue} {...data} onDone={() => setQueue(null)} />;
  if (!lick) return <LickList settings={settings} update={update} progress={progress} onOpen={go} onResume={practise} onStart={startQueue} picking={picking} setPicking={setPicking} onBack={onBack} />;
  if (run) return <LickRun lick={lick} {...data} heading="Lick üben" onBack={() => setRun(false)} />;

  return <LickDetail key={lick.id} lick={lick} {...data} onVariant={setOpenId} onStart={() => practise(lick.id)} onBack={() => go(null)} />;
}

/** Lick ansehen, anhören (ohne Mikrofon) und Tonart wählen. */
function LickDetail({ lick, settings, update, progress, onVariant, onStart, onBack }) {
  const variants = lickVariants(lick);
  const { strings, names, scale, roots, built, title } = prepare(lick, settings);
  const best = lickBest(progress, lick);
  const [bpm, setBpm] = useState(best ?? START_BPM);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(null); // klingender Ton
  const loop = settings.lickLoop;

  const stop = () => {
    stopPlayback();
    setPlaying(false);
    setAt(null);
  };
  const play = (tempo = bpm, inLoop = loop) => {
    const midis = built.seq.map((n) => n.midi);
    const ok = playAlone(midis, {
      noteSec: stepMs(tempo, lick.per) / 1000,
      a4: settings.a4,
      slots: loopSlots(midis.length, lick.per),
      loop: inLoop,
      onNote: setAt,
      onEnd: stop,
    });
    setPlaying(ok);
  };
  const step = (d) => {
    const next = clampBpm(bpm + d, lick.per);
    setBpm(next);
    if (playing) play(next);
  };
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && stop();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      stopPlayback();
    };
  }, []);
  const sounding = playing && at != null ? built.seq[at] : null;
  const square = 'w-12 h-12 flex-shrink-0 rounded-2xl bg-slate-950 border-2 border-slate-800 flex items-center justify-center disabled:opacity-40';

  return (
    <div>
      <Header title={variants[0].title} onBack={onBack} />
      <p className="text-slate-400 text-sm -mt-3 mb-3">
        {title} · {LEVELS[lick.level]}
      </p>
      {variants.length > 1 && (
        <div className="mb-3">
          <Segmented options={variants.map((v) => ({ value: v.id, label: v.pos ?? 'Grundform' }))} value={lick.id} onChange={onVariant} />
        </div>
      )}
      <Split
        left={
          <Card className="p-3 mb-3">
            <Fretboard
              strings={strings}
              fretMax={24}
              range={lickRange(built)}
              withOpen={lickRange(built)[0] === 0}
              names={names}
              size="md"
              cell={(s, f) => {
                const n = built.notes.find((t) => t.string === s && t.fret === f);
                if (!n) return null;
                const label = lickLabel(lick, scale, n.semis);
                if (sounding && sounding.string === s && sounding.fret === f) return { className: 'bg-emerald-400 text-emerald-950', label, sounding: true };
                return { className: n.semis === 0 ? 'bg-amber-400 text-amber-950' : 'bg-indigo-500 text-white', label };
              }}
            />
            <Tab strings={strings} names={names} seq={built.seq} per={lick.per} current={playing ? at : null} />
          </Card>
        }
        right={
          <>
            <Card className="p-3 mb-3">
              <div className="flex gap-2">
                <button
                  onClick={() => (playing ? stop() : play())}
                  className="flex-1 h-12 rounded-2xl bg-slate-800 border-2 border-slate-700 font-black flex items-center justify-center gap-2"
                >
                  {playing ? <Square className="w-5 h-5 text-indigo-400" fill="currentColor" /> : <Volume2 className="w-5 h-5 text-indigo-400" />}
                  {playing ? 'Stopp' : 'Anhören'}
                </button>
                <button
                  onClick={() => {
                    update({ lickLoop: !loop });
                    if (playing) play(bpm, !loop);
                  }}
                  aria-pressed={loop}
                  className={`h-12 px-3 rounded-2xl border-2 font-bold text-sm flex items-center gap-2 ${loop ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-950 border-slate-800 text-slate-300'}`}
                >
                  <Repeat className="w-5 h-5" /> Schleife
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 mt-2">
                <button className={square} onClick={() => step(-5)} disabled={clampBpm(bpm - 5, lick.per) === bpm} aria-label="5 BPM langsamer">
                  <Minus className="w-5 h-5" />
                </button>
                <span className="text-xl font-black tabular">{bpm} BPM</span>
                <button className={square} onClick={() => step(5)} disabled={clampBpm(bpm + 5, lick.per) === bpm} aria-label="5 BPM schneller">
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </Card>
            <button
              onClick={onStart}
              className="w-full py-4 rounded-3xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-2xl flex items-center justify-center gap-3 active:scale-95 transition-transform"
            >
              <Play className="w-7 h-7" fill="currentColor" /> Üben
            </button>
            <p className="text-sm text-slate-400 text-center mt-2 mb-3">
              {SUBDIVISIONS.find((x) => x.value === lick.per).label} · {best != null ? `sauber bis ${best} BPM` : `Start mit ${START_BPM} BPM`}
            </p>
            {lick.low ? (
              <p className="text-sm text-slate-400 mb-3">Liegt auf der tiefsten Saite deiner Stimmung und klingt in Drop-Stimmungen entsprechend tiefer.</p>
            ) : (
              <SelectField
                label="Grundton"
                className="mb-3"
                value={built.rootPc}
                onChange={(v) => {
                  stop();
                  update({ lickRoots: { ...settings.lickRoots, [lickBase(lick)]: Number(v) } });
                }}
              >
                {roots.map((p) => (
                  <option key={p} value={p}>
                    {pcName(p, { ...names, accidentals: 'both' })}
                  </option>
                ))}
              </SelectField>
            )}
            <p className="text-slate-300 mb-3">{lick.tip}</p>
          </>
        }
      />
    </div>
  );
}

/** Ein Lick üben. Tempo und Notenwert gehören zum Lick und ändern „Muster spielen“ nicht. */
function LickRun({ lick, settings, update, progress, setProgress, heading, onBack, footer }) {
  const [metro, setMetro] = useState(() => ({ metroOn: true, metroBpm: lickBest(progress, lick) ?? START_BPM, metroSub: lick.per }));
  const { tuning, strings, names, scale, built, title } = prepare(lick, settings);
  useEffect(() => update({ lickRecent: rememberLick(settings.lickRecent, lick.id) }), []);
  return (
    <PatternRun
      settings={{ ...settings, ...metro }}
      update={(patch) => {
        const { metroOn, metroBpm, metroSub, ...rest } = patch;
        const own = Object.fromEntries(Object.entries({ metroOn, metroBpm, metroSub }).filter(([, v]) => v !== undefined));
        if (Object.keys(own).length) setMetro((m) => ({ ...m, ...own }));
        if (Object.keys(rest).length) update(rest);
      }}
      progress={progress}
      setProgress={setProgress}
      strings={strings}
      names={names}
      tuningId={tuning.id}
      rootPc={built.rootPc}
      scale={scale}
      pattern={{ notes: built.notes }}
      sequence={built.seq}
      range={lickRange(built)}
      labelOf={(n) => lickLabel(lick, scale, n.semis)}
      bestKey={lickKey(lick.id)}
      heading={heading}
      title={`${lick.title} · ${title}`}
      onBack={onBack}
      footer={footer}
    />
  );
}

/** Ausgewählte Licks nacheinander üben; das Mikrofon bleibt dazwischen offen. */
function LickQueue({ ids, onDone, ...data }) {
  const [pos, setPos] = useState(0);
  useEffect(() => () => stopMic(), []);
  const move = (to) => {
    setPos(to);
    window.scrollTo(0, 0);
  };
  const last = pos === ids.length - 1;
  const footer = (done) => (
    <div className="flex gap-2 mt-3">
      <button
        onClick={() => move(pos - 1)}
        disabled={pos === 0}
        aria-label="Vorheriges Lick"
        className="w-14 flex-shrink-0 rounded-2xl bg-slate-900 border-2 border-slate-800 flex items-center justify-center disabled:opacity-40"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <button
        onClick={() => (last ? onDone() : move(pos + 1))}
        className={`flex-1 min-w-0 py-3 px-3 rounded-2xl border-2 font-bold flex items-center justify-center gap-1 ${done ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-900 border-slate-800'}`}
      >
        <span className="truncate">{last ? 'Auswahl beenden' : `Weiter: ${getLick(ids[pos + 1]).title}`}</span>
        {!last && <ChevronRight className="w-5 h-5 flex-shrink-0" />}
      </button>
    </div>
  );
  return (
    <KeepMic.Provider value={true}>
      <LickRun key={ids[pos]} lick={getLick(ids[pos])} {...data} heading={`Lick ${pos + 1} von ${ids.length}`} onBack={onDone} footer={footer} />
    </KeepMic.Provider>
  );
}

const SWEEP_STRINGS = [3, 5, 6];
const ROW = 'w-full flex items-center gap-3 px-4 py-3.5 text-left active:bg-slate-800/60 transition-colors';

function Best({ bpm }) {
  if (bpm == null) return null;
  return (
    <span className="flex items-center gap-1 text-sm font-bold tabular text-slate-300">
      <Trophy className="w-3.5 h-3.5 text-indigo-400" /> {bpm}
    </span>
  );
}

/** Abschnitt ohne die Saitenzahl, die schon im Filter steht. */
const subTitle = (sub) => sub.replace(/^\d Saiten( · )?/, '') || 'Formen';

function LickList({ settings, update, progress, onOpen, onResume, onStart, picking, setPicking, onBack }) {
  const group = LICK_GROUPS.some((g) => g.id === settings.lickGroup) ? settings.lickGroup : LICK_GROUPS[0].id;
  const count = SWEEP_STRINGS.includes(settings.lickStrings) ? settings.lickStrings : SWEEP_STRINGS[0];
  const items = LICKS.filter((l) => l.group === group && (group !== 'sweep' || sweepStrings(l) === count));
  const subs = [...new Set(items.map((l) => l.sub))];
  const recent = settings.lickRecent.map(getLick).filter(Boolean);
  const picks = lickQueue(settings.lickPicks);
  const setPicks = (ids) => update({ lickPicks: ids });
  const toggle = (id) => setPicks(picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id]);
  // Mehrere Lagen: die zuletzt geübte öffnen, sonst die Grundform
  const open = (l) => onOpen(recent.find((x) => lickBase(x) === l.id)?.id ?? l.id);
  return (
    <div>
      <Header
        title="Metal-Licks"
        onBack={onBack}
        right={
          <button
            onClick={() => setPicking(!picking)}
            aria-pressed={picking}
            className={`h-12 px-4 rounded-2xl border-2 font-bold text-sm flex items-center gap-2 ${picking ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-300'}`}
          >
            <ListChecks className="w-5 h-5" /> Auswählen
          </button>
        }
      />
      {!picking && recent.length > 0 && (
        <section className="mb-4">
          <h2 className="text-xs uppercase tracking-widest text-slate-400 font-bold mb-2 ml-1">Weiterüben</h2>
          <div className="rounded-3xl border-2 border-slate-800 bg-slate-900 overflow-hidden divide-y divide-slate-800">
            {recent.map((l) => (
              <button key={l.id} onClick={() => onResume(l.id)} className="w-full flex items-center gap-3 px-4 py-3 text-left active:bg-slate-800/60 transition-colors">
                <Play className="w-4 h-4 flex-shrink-0 text-indigo-400" fill="currentColor" />
                <span className="flex-1 min-w-0 truncate font-bold">{l.title}</span>
                <Best bpm={lickBest(progress, l)} />
              </button>
            ))}
          </div>
        </section>
      )}
      <Segmented options={LICK_GROUPS.map((g) => ({ value: g.id, label: g.label }))} value={group} onChange={(v) => update({ lickGroup: v })} />
      {group === 'sweep' && (
        <div className="flex gap-1 mt-2 p-1 rounded-2xl bg-slate-900">
          {SWEEP_STRINGS.map((n) => (
            <button
              key={n}
              onClick={() => update({ lickStrings: n })}
              aria-pressed={n === count}
              className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-colors ${n === count ? 'bg-slate-700 text-slate-100' : 'text-slate-400'}`}
            >
              {n} Saiten
            </button>
          ))}
        </div>
      )}
      {picking && <p className="text-sm text-slate-400 mt-3">Kreuze an, was du üben willst. Die Licks kommen dann nacheinander dran.</p>}
      <div className={`mt-4 ${subs.length > 1 ? 'landscape:columns-2 landscape:gap-3' : ''}`}>
        {subs.map((sub) => {
          const inSub = items.filter((l) => l.sub === sub);
          const subIds = inSub.map((l) => l.id);
          const all = subIds.every((id) => picks.includes(id));
          return (
            <section key={sub} className="mb-4 break-inside-avoid">
              {(picking || subs.length > 1) && (
                <div className="flex items-end justify-between mb-2 mx-1">
                  <h2 className="text-xs uppercase tracking-widest text-slate-400 font-bold">{subTitle(sub)}</h2>
                  {picking && (
                    <button
                      onClick={() => setPicks(all ? picks.filter((id) => !subIds.includes(id)) : [...new Set([...picks, ...subIds])])}
                      aria-label={`${sub}: ${all ? 'keine' : 'alle'} auswählen`}
                      className="text-sm font-bold text-indigo-300 pl-6 py-1 -my-1"
                    >
                      {all ? 'Keine' : 'Alle'}
                    </button>
                  )}
                </div>
              )}
              <div className="rounded-3xl border-2 border-slate-800 bg-slate-900 overflow-hidden divide-y divide-slate-800">
                {picking
                  ? inSub.map((l) => {
                      const on = picks.includes(l.id);
                      return (
                        <button key={l.id} onClick={() => toggle(l.id)} role="checkbox" aria-checked={on} className={ROW}>
                          <span className={`w-6 h-6 flex-shrink-0 rounded-lg border-2 flex items-center justify-center ${on ? 'bg-indigo-600 border-indigo-400 text-white' : 'border-slate-600'}`}>
                            {on && <Check className="w-4 h-4" strokeWidth={3} />}
                          </span>
                          <RowText title={l.title} text={LEVELS[l.level]} />
                          <Best bpm={lickBest(progress, l)} />
                        </button>
                      );
                    })
                  : inSub
                      .filter((l) => !l.of)
                      .map((l) => {
                        const variants = lickVariants(l);
                        const bests = variants.map((v) => lickBest(progress, v)).filter((x) => x != null);
                        return (
                          <button key={l.id} onClick={() => open(l)} className={ROW}>
                            <RowText title={l.title.replace(/, \d Saiten(?=$| )/, '')} text={levelText(variants)} />
                            <Best bpm={bests.length ? Math.max(...bests) : null} />
                            <ChevronRight className="w-5 h-5 text-slate-500 flex-shrink-0" />
                          </button>
                        );
                      })}
              </div>
            </section>
          );
        })}
      </div>
      <p className="text-xs text-slate-500 text-center">Zahl = höchstes sauberes Tempo (BPM). Zählt nicht im Lernstand.</p>
      {picking && picks.length > 0 && (
        <div className="sticky bottom-3 mt-4 p-3 landscape:p-2 rounded-3xl landscape:flex landscape:gap-2 bg-slate-900 border-2 border-slate-700 shadow-xl">
          <div className="landscape:flex-1">
            <Segmented
              options={[{ value: false, label: 'Der Reihe nach' }, { value: true, label: 'Gemischt' }]}
              value={settings.lickMixed}
              onChange={(v) => update({ lickMixed: v })}
            />
          </div>
          <div className="flex gap-2 mt-2 landscape:mt-0 landscape:flex-1">
            <button onClick={() => setPicks([])} className="px-4 rounded-2xl bg-slate-950 border-2 border-slate-800 text-slate-300 font-bold text-sm">
              Leeren
            </button>
            <button onClick={onStart} className="flex-1 py-3 rounded-2xl bg-indigo-600 border-2 border-indigo-400 text-white font-black flex items-center justify-center gap-2">
              <Play className="w-5 h-5" fill="currentColor" /> {picks.length === 1 ? '1 Lick' : `${picks.length} Licks`} üben
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function RowText({ title, text }) {
  return (
    <span className="flex-1 min-w-0">
      <span className="block font-black">{title}</span>
      <span className="block text-sm text-slate-400">{text}</span>
    </span>
  );
}

/** „mittel“ oder bei mehreren Lagen „leicht bis mittel · 3 Lagen“ */
function levelText(variants) {
  const levels = variants.map((v) => v.level);
  const lo = Math.min(...levels);
  const hi = Math.max(...levels);
  const text = lo === hi ? LEVELS[lo] : `${LEVELS[lo]} bis ${LEVELS[hi]}`;
  return variants.length > 1 ? `${text} · ${variants.length} Lagen` : text;
}
