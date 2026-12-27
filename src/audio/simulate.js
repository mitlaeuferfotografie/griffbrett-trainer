// Simuliertes Gitarrenspiel für Tests der Erkennung (nur Node-Tests, nicht in der App).
// Anders als einzelne Testtöne: Saiten klingen ineinander, Leersaiten schwingen mit, Bendings,
// Vibrato, Legato, Greifgeräusche. Verzerrt wird die Summe aller Saiten, wie im echten Amp.
import { mulberry32 } from './synth.js';

/**
 * notes: [{ midi, at (ms), ms, amp = 1, legato, ring (ms Nachklang), bend: { semis, ms }, vibrato (Halbtöne) }]
 * opt: { sampleRate, drive (0 = clean), noise (Pegel), hum, sympathetic (Pegel mitschwingender Leersaiten),
 *        reverb (Anteil Raumhall), lowcut (Hz, kleine Lautsprecher/Handymikrofon), squeaks: [ms], voice (Pegel eines Störtons mit wandernder Höhe), leadMs, tailMs, seed }
 */
export function renderPlaying(notes, opt = {}) {
  const { sampleRate = 48000, drive = 0, noise = 0.0015, hum = 0.001, sympathetic = 0, squeaks = [], voice = 0, reverb = 0, lowcut = 0, tailMs = 600, seed = 1 } = opt;
  const rand = mulberry32(seed);
  const end = Math.max(0, ...notes.map((n) => n.at + n.ms + (n.ring ?? 25))) + tailMs;
  const len = Math.round((end / 1000) * sampleRate);
  const out = new Float32Array(len);
  for (const n of notes) {
    const f0 = 440 * 2 ** ((n.midi - 69) / 12);
    const i0 = Math.round((n.at / 1000) * sampleRate);
    const on = n.ms / 1000;
    const release = (n.ring ?? 25) / 1000;
    const total = Math.min(len - i0, Math.round((on + release) * sampleRate));
    const pickPos = 0.13 + rand() * 0.15; // Anschlagstelle bestimmt die Obertöne
    const w0 = (2 * Math.PI * f0) / sampleRate;
    const parts = [];
    for (let k = 1; k <= 10; k++) {
      if (f0 * k > sampleRate * 0.4) break;
      parts.push({ k, a: Math.abs(Math.sin(Math.PI * k * pickPos)) / k ** 0.8, fall: Math.exp(-(0.5 + 0.45 * k) / sampleRate), ph: rand() * 6.28 });
    }
    const amp = 0.12 * (n.amp ?? 1) * (n.legato ? 0.55 : 1);
    for (let i = 0; i < total; i++) {
      const t = i / sampleRate;
      let cents = n.legato || t > 0.15 ? 0 : 20 * Math.exp(-t / 0.02);
      if (n.bend) cents += 100 * n.bend.semis * Math.min(1, Math.max(0, (t * 1000 - (n.bend.from ?? 60)) / n.bend.ms));
      if (n.vibrato && t > 0.15) cents += 100 * n.vibrato * Math.sin(2 * Math.PI * 5.5 * t);
      const step = cents ? w0 * 2 ** (cents / 1200) : w0;
      let x = 0;
      for (const p of parts) {
        p.ph += step * p.k * (1 + 0.00005 * p.k * p.k);
        p.a *= p.fall;
        x += p.a * Math.sin(p.ph);
      }
      const rel = t > on ? Math.exp((-(t - on) / release) * 4) : 1;
      let v = amp * Math.min(1, t / (n.legato ? 0.008 : 0.003)) * rel * x;
      if (!n.legato && t < 0.012) v += amp * 0.7 * (rand() * 2 - 1) * (1 - t / 0.012);
      out[i0 + i] += v;
    }
  }
  if (sympathetic) {
    for (const [j, m] of [40, 45, 50, 55, 59, 64].entries()) {
      const w = (2 * Math.PI * 440 * 2 ** ((m - 69 + 0.03 * (j - 2)) / 12)) / sampleRate;
      for (let i = 0; i < len; i++) out[i] += sympathetic * 0.12 * (Math.sin(w * i + j) + 0.6 * Math.sin(2 * w * i)) * (0.6 + 0.4 * Math.sin((i / sampleRate) * (0.7 + j * 0.3)));
    }
  }
  for (const s of squeaks) {
    // Rutschen über umwickelte Saiten: gleitender, rauer Ton
    const i0 = Math.round((s / 1000) * sampleRate);
    const n = Math.round(0.09 * sampleRate);
    let ph = 0;
    for (let i = 0; i < n && i0 + i < len; i++) {
      const u = i / n;
      ph += (2 * Math.PI * (500 + 900 * u)) / sampleRate;
      out[i0 + i] += 0.03 * Math.sin(Math.PI * u) * (Math.sin(ph) + 1.2 * (rand() * 2 - 1));
    }
  }
  let stimme = null;
  if (voice) {
    stimme = new Float32Array(len);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const f = 140 * 2 ** ((3 * Math.sin(2.1 * t) + 2 * Math.sin(5.3 * t)) / 12);
      ph += (2 * Math.PI * f) / sampleRate;
      stimme[i] = voice * Math.max(0, Math.sin(2 * Math.PI * 1.7 * t)) * (Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.4 * Math.sin(3 * ph));
    }
  }
  const combs = [1493, 1789, 2053, 2311].map((d) => ({ buf: new Float32Array(d), i: 0 }));
  const c = lowcut ? Math.exp((-2 * Math.PI * lowcut) / sampleRate) : 0;
  let lpState = 0;
  // Rauschen/Brummen der Gitarre geht mit durch den Amp, Raumrauschen kommt danach dazu
  for (let i = 0; i < len; i++) {
    let v = out[i] + hum * Math.sin((2 * Math.PI * 50 * i) / sampleRate) + 0.0003 * (rand() * 2 - 1);
    if (drive) v = (Math.tanh(drive * v) / Math.tanh(drive)) * 0.35;
    if (reverb) {
      let wet = 0;
      for (const cb of combs) {
        const y = cb.buf[cb.i];
        cb.buf[cb.i] = v + y * 0.78;
        cb.i = (cb.i + 1) % cb.buf.length;
        wet += y;
      }
      v += reverb * 0.25 * wet;
    }
    if (lowcut) {
      lpState = c * lpState + (1 - c) * v;
      v -= lpState;
    }
    out[i] = v + (stimme ? stimme[i] : 0) + noise * (rand() * 2 - 1);
  }
  return out;
}

// ---------- Spielsituationen ----------
const BOX = [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72]; // a-Moll-Pentatonik, 5. Lage
const LEAD = [69, 72, 74, 76, 79, 81, 84, 81, 79, 76, 74, 72];
const upDown = (a) => [...a, ...a.slice(0, -1).reverse()];
const line = (midis, ms, f = () => ({})) => midis.map((midi, i) => ({ midi, at: 700 + i * ms, ms: ms - 8, ...f(i) }));

const SOUNDS = [
  { name: 'clean', opt: {} },
  { name: 'verzerrt', opt: { drive: 12 } },
  { name: 'stark verzerrt, Hall', opt: { drive: 35, reverb: 0.5, lowcut: 120 } },
];

/** Namen + Noten + Klang; jede Situation clean, verzerrt und stark verzerrt mit Raumhall */
export function scenarios() {
  const base = {
    'ruhig (400 ms)': [line(upDown(BOX), 400)],
    'Achtel (200 ms)': [line(upDown(BOX), 200)],
    'Lauf (110 ms)': [line(upDown(BOX), 110)],
    'Lauf hoch (90 ms)': [line(upDown(LEAD), 90)],
    'Töne überlappen (Nachklang 250 ms)': [line(upDown(BOX), 260, () => ({ ring: 250 }))],
    'Leersaiten schwingen mit': [line(upDown(BOX), 350), { sympathetic: 0.05 }],
    'Pausen + Mitschwingen': [BOX.map((midi, i) => ({ midi, at: 700 + i * 900, ms: 350 })), { sympathetic: 0.03 }],
    'Legato': [line(upDown(BOX), 170, (i) => ({ legato: i % 2 === 1 }))],
    'Tonwiederholung (180 ms)': [line([45, 45, 45, 48, 48, 50, 50, 50, 52, 52, 57, 57, 57, 60, 60], 180)],
    'Bending + Vibrato': [
      [67, 69, 72, 74, 76, 74, 72, 69].map((midi, i) => ({ midi, at: 700 + i * 700, ms: 690, ...(i % 2 ? { vibrato: 0.35 } : { bend: { semis: 2, ms: 120, from: 80 } }) })),
      { heard: (n) => (n.bend ? [n.midi, n.midi + 2] : [n.midi]) },
    ],
    'Greifgeräusche': [line(BOX, 500), { squeaks: [1130, 2130, 3130, 4130, 5130] }],
    'leise/laut gemischt': [line(upDown(BOX), 220, (i) => ({ amp: [1, 0.35, 0.6, 0.25][i % 4] }))],
    'Nebengeräusch (Stimme)': [line(BOX, 400), { voice: 0.004 }],
    'Arpeggio klingt durch': [line([45, 52, 57, 60, 64, 60, 57, 52, 41, 48, 53, 57, 60, 57, 53, 48], 280, () => ({ ring: 900 }))],
    'Slides': [
      [57, 60, 62, 64, 67, 69].map((midi, i) => ({ midi, at: 700 + i * 700, ms: 690, ...(i % 2 ? { bend: { semis: 3, ms: 90, from: 250 } } : {}) })),
      { heard: (n) => (n.bend ? [n.midi, n.midi + 3] : [n.midi]) },
    ],
    'Pause mit Stimme': [[...line(BOX.slice(0, 6), 300), ...line(BOX.slice(6), 300).map((n) => ({ ...n, at: n.at + 5500 }))], { voice: 0.006 }],
    'nur Raum': [[], { voice: 0.004, tailMs: 5000 }],
  };
  const list = [];
  for (const [name, [notes, o = {}]] of Object.entries(base)) {
    for (const sound of SOUNDS) list.push({ name, sound: sound.name, notes, opt: { ...o, ...sound.opt, seed: list.length + 1 }, heard: o.heard || ((n) => [n.midi]) });
  }
  return list;
}

/** Vergleicht erkannte Töne [{ midi, time }] mit den gespielten: { played, hits, missed, dup, wrong } */
export function score(scenario, events) {
  const want = scenario.notes.flatMap((n) => scenario.heard(n).map((midi, i) => ({ midi, from: n.at - 20, to: n.at + Math.max(n.ms, 120) + 200 + i * 100 })));
  const used = new Set();
  let hits = 0;
  for (const w of want) {
    const i = events.findIndex((e, k) => !used.has(k) && e.midi === w.midi && e.time >= w.from && e.time <= w.to);
    if (i >= 0) {
      used.add(i);
      hits++;
    }
  }
  let dup = 0;
  let wrong = 0;
  events.forEach((e, k) => {
    if (used.has(k)) return;
    if (want.some((w) => w.midi === e.midi && e.time >= w.from && e.time <= w.to)) dup++;
    else wrong++;
  });
  return { played: want.length, hits, missed: want.length - hits, dup, wrong };
}
