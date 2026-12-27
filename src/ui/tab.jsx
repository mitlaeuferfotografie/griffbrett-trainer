import React, { useEffect, useRef } from 'react';
import { noteName } from '../lib/notes.js';

const COL = 22;
const ROW = 15;
const GAP = 12; // Abstand zwischen zwei Schlägen

/**
 * Tabulatur einer Tonfolge, hohe Saite oben, seitlich verschiebbar. per = Töne pro Schlag.
 * current = Index des aktuellen Tons (hervorgehoben, wird in die Mitte geholt) oder null.
 */
export function Tab({ strings, names, seq, per = 4, current = null }) {
  const box = useRef(null);
  const n = strings.length;
  const x = (i) => i * COL + Math.floor(i / per) * GAP + COL / 2 + 4;
  const width = x(seq.length - 1) + COL / 2 + 6;
  useEffect(() => {
    const el = box.current;
    if (!el || current == null) return;
    el.scrollLeft = Math.max(0, x(current) - el.clientWidth / 2);
  }, [current, per]);
  return (
    <div className="flex mt-2" aria-label="Tabulatur">
      <div className="w-5 flex-shrink-0">
        {strings.map((_, row) => (
          <div key={row} className="flex items-center text-[10px] font-black text-slate-400" style={{ height: ROW }}>
            {noteName(strings[n - 1 - row], names)}
          </div>
        ))}
      </div>
      <div ref={box} className="flex-1 min-w-0 overflow-x-auto pb-2.5">
        <div className="relative" style={{ width, height: n * ROW }}>
          {strings.map((_, row) => (
            <div key={row} className="absolute left-0 right-0 h-px bg-slate-700" style={{ top: row * ROW + ROW / 2 }} />
          ))}
          {seq.map((t, i) => (
            <span
              key={i}
              className={`absolute flex items-center justify-center rounded px-0.5 text-xs font-black tabular leading-none ${i === current ? 'bg-amber-400 text-amber-950' : 'bg-slate-900 text-slate-100'}`}
              style={{ left: x(i), top: (n - 1 - t.string) * ROW + ROW / 2, height: ROW - 2, minWidth: 12, transform: 'translate(-50%, -50%)' }}
            >
              {t.fret}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
