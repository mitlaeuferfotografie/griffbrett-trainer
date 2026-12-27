// Metal-Licks: Sweeps, Läufe, Riffs. Auswahl → Lick ansehen und Tonart wählen → üben (PatternRun
// mit Metronom, Tab und Anhören). Gemerkt wird das höchste saubere Tempo je Lick, unabhängig von der Tonart.
import React, { useState } from 'react';
import { ChevronRight, Play, Trophy } from 'lucide-react';
import { pcName } from '../lib/notes.js';
import { getTuning } from '../lib/tunings.js';
import { getScale, keyName, degreeLabel } from '../lib/scales.js';
import { SUBDIVISIONS } from '../lib/metronome.js';
import { LICKS, LICK_GROUPS, LEVELS, getLick, buildLick, lickRange, lickRoots, lickKey, lickBest } from '../lib/licks.js';
import { startMic } from '../audio/mic.js';
import { Card, Header, Segmented, SelectField, Split, namesOf } from '../ui/common.jsx';
import { Fretboard } from '../ui/board.jsx';
import { Tab } from '../ui/tab.jsx';
import { PatternRun } from './PatternRun.jsx';

const START_BPM = 60;

export function LicksView({ settings, update, progress, setProgress, onBack }) {
  const [openId, setOpenId] = useState(null);
  const [run, setRun] = useState(false);
  const [metro, setMetro] = useState(null); // Metronom je Lick, getrennt von „Muster spielen“
  const lick = getLick(openId);

  const go = (id) => {
    setOpenId(id);
    setRun(false);
    window.scrollTo(0, 0);
  };

  if (!lick) return <LickList settings={settings} update={update} progress={progress} onOpen={go} onBack={onBack} />;

  const tuning = getTuning(settings.tuningId, settings.stringCount);
  const strings = tuning.strings;
  const names = namesOf(settings);
  const scale = getScale(lick.scaleId);
  const roots = lickRoots(lick);
  const chosen = settings.lickRoots?.[lick.id];
  const built = buildLick(lick, strings, roots.includes(chosen) ? chosen : lick.root);
  const prefer = settings.accidentals === 'sharp' ? 'sharp' : 'flat';
  const title = `${keyName(built.rootPc, scale, settings.naming, prefer)} · Bund ${built.from}–${built.to}`;
  const best = lickBest(progress, lick);

  if (run) {
    return (
      <PatternRun
        settings={{ ...settings, ...metro }}
        update={(patch) => {
          // Tempo und Notenwert gehören zum Lick, alles andere (z. B. Klick an/aus) in die Einstellungen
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
        bestKey={lickKey(lick.id)}
        heading="Lick üben"
        title={`${lick.title} · ${title}`}
        onBack={() => setRun(false)}
      />
    );
  }

  const start = () => {
    if (settings.micExplained) startMic();
    setMetro({ metroOn: true, metroBpm: best ?? START_BPM, metroSub: lick.per });
    setRun(true);
    window.scrollTo(0, 0);
  };

  return (
    <div>
      <Header title={lick.title} onBack={() => go(null)} />
      <p className="text-slate-400 text-sm -mt-3 mb-3">
        {title} · {LEVELS[lick.level]}
      </p>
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
                return n && { className: n.semis === 0 ? 'bg-amber-400 text-amber-950' : 'bg-indigo-500 text-white', label: degreeLabel(scale, n.semis) };
              }}
            />
            <Tab strings={strings} names={names} seq={built.seq} per={lick.per} />
          </Card>
        }
        right={
          <>
            <p className="text-slate-300 mb-3">{lick.tip}</p>
            {lick.low ? (
              <p className="text-sm text-slate-400 mb-3">Liegt auf der tiefsten Saite deiner Stimmung und klingt in Drop-Stimmungen entsprechend tiefer.</p>
            ) : (
              <SelectField
                label="Grundton"
                className="mb-3"
                value={built.rootPc}
                onChange={(v) => update({ lickRoots: { ...settings.lickRoots, [lick.id]: Number(v) } })}
              >
                {roots.map((p) => (
                  <option key={p} value={p}>
                    {pcName(p, { ...names, accidentals: 'both' })}
                  </option>
                ))}
              </SelectField>
            )}
            <button
              onClick={start}
              className="w-full py-5 rounded-3xl bg-indigo-600 border-2 border-indigo-400 text-white font-black text-2xl flex items-center justify-center gap-3 active:scale-95 transition-transform"
            >
              <Play className="w-7 h-7" fill="currentColor" /> Üben
            </button>
            <p className="text-sm text-slate-400 text-center mt-3">
              {SUBDIVISIONS.find((x) => x.value === lick.per).label} · {best != null ? `sauber bis ${best} BPM` : `Start mit ${START_BPM} BPM`}
            </p>
          </>
        }
      />
    </div>
  );
}

function LickList({ settings, update, progress, onOpen, onBack }) {
  const group = LICK_GROUPS.some((g) => g.id === settings.lickGroup) ? settings.lickGroup : LICK_GROUPS[0].id;
  const items = LICKS.filter((l) => l.group === group);
  const subs = [...new Set(items.map((l) => l.sub))];
  return (
    <div>
      <Header title="Metal-Licks" onBack={onBack} />
      <Segmented options={LICK_GROUPS.map((g) => ({ value: g.id, label: g.label }))} value={group} onChange={(v) => update({ lickGroup: v })} />
      <div className="mt-4 landscape:columns-2 landscape:gap-3">
        {subs.map((sub) => (
          <section key={sub} className="mb-4 break-inside-avoid">
            <h2 className="text-xs uppercase tracking-widest text-slate-400 font-bold mb-2 ml-1">{sub}</h2>
            <div className="rounded-3xl border-2 border-slate-800 bg-slate-900 overflow-hidden divide-y divide-slate-800">
              {items
                .filter((l) => l.sub === sub)
                .map((l) => {
                  const best = lickBest(progress, l);
                  return (
                    <button key={l.id} onClick={() => onOpen(l.id)} className="w-full flex items-center gap-3 px-4 py-3.5 text-left active:bg-slate-800/60 transition-colors">
                      <span className="flex-1 min-w-0">
                        <span className="block font-black">{l.title}</span>
                        <span className="block text-sm text-slate-400">{LEVELS[l.level]}</span>
                      </span>
                      {best != null && (
                        <span className="flex items-center gap-1 text-sm font-bold tabular text-slate-300">
                          <Trophy className="w-3.5 h-3.5 text-indigo-400" /> {best}
                        </span>
                      )}
                      <ChevronRight className="w-5 h-5 text-slate-500 flex-shrink-0" />
                    </button>
                  );
                })}
            </div>
          </section>
        ))}
      </div>
      <p className="text-xs text-slate-500 text-center">Zahl = höchstes sauberes Tempo (BPM). Zählt nicht im Lernstand.</p>
    </div>
  );
}
