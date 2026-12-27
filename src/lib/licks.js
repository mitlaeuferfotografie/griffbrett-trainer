// Metal-Licks: verbreitete Bausteine des Genres (Sweep-Formen, Sequenzen, Pedalton-Riffs),
// selbst zusammengestellt, keine Stellen aus Songs.
//
// Schreibweise wie in Tabs: "5/12" = 5. Saite (A), 12. Bund; 6 = tiefe E-Saite, 1 = hohe E-Saite.
// Bünde beziehen sich auf die Standardstimmung. Gerechnet wird mit der Tonhöhe, daher passen die
// Licks auch auf 7 Saiten und in Drop-Stimmungen. `root` = Tonklasse in der notierten Lage.
// Riffs (`low`) liegen auf der tiefsten Saite der aktiven Stimmung und sind nicht verschiebbar:
// Sie leben von der Leersaite.
//
// Lagen derselben Form: `of` = id der Grundform, `pos` = Name der Lage. In der Liste ein Eintrag.
// Akkordfarben: `chord` = Akkordname statt Tonleiter in der Überschrift, `labels` = abweichende
// Stufennamen je Halbtonabstand (z. B. ♯5 statt ♭6).
//
// Zwei gleiche Töne direkt nacheinander vermeiden: Die Erkennung hört sie als einen.
import { degreeLabel } from './scales.js';

const STD = [40, 45, 50, 55, 59, 64];
export const LICK_FRET_MAX = 22;

const upDown = (s) => {
  const a = s.split(' ');
  return [...a, ...a.slice(0, -1).reverse()].join(' ');
};
const times = (s, n, end) => `${Array(n).fill(s).join(' ')} ${end}`;
/** Dreier-, Vierergruppen …: ab jedem Ton n Töne der Folge */
const groups = (s, n) => {
  const a = s.split(' ');
  const out = [];
  for (let i = 0; i + n <= a.length; i++) out.push(...a.slice(i, i + n));
  return out.join(' ');
};

export const LICK_GROUPS = [
  { id: 'sweep', label: 'Sweeps' },
  { id: 'run', label: 'Läufe' },
  { id: 'riff', label: 'Riffs' },
];
export const LEVELS = { 1: 'leicht', 2: 'mittel', 3: 'schwer' };

const PENT = '1/8 1/5 2/8 2/5 3/7 3/5 4/7 4/5 5/7 5/5 6/8 6/5';
const HIP_AM = '4/5 4/7 4/9 3/5 3/7 3/9 2/6 2/8 2/10 1/7 1/8 1/10';

export const LICKS = [
  // ---------- Sweeps ----------
  { id: 'sw3-min', group: 'sweep', sub: '3 Saiten', level: 1, title: 'Moll, 3 Saiten', scaleId: 'minor', root: 9, per: 3,
    tab: times('3/14 2/13 1/12 1/17 1/12 2/13', 3, '3/14'),
    tip: 'Der Einstieg: Plektrum in einem Zug durchfallen lassen, jeden Ton sofort wieder abdämpfen.' },
  { id: 'sw3-maj', group: 'sweep', sub: '3 Saiten', level: 1, title: 'Dur, 3 Saiten', scaleId: 'major', root: 9, per: 3,
    tab: times('3/14 2/14 1/12 1/17 1/12 2/14', 3, '3/14'),
    tip: 'Zwei Töne im 14. Bund: Finger abrollen, damit sie nicht ineinanderklingen.' },
  { id: 'sw3-dim', group: 'sweep', sub: '3 Saiten', level: 2, title: 'Vermindert, wandert um 3 Bünde', scaleId: 'diminished', root: 9, per: 4,
    tab: '3/14 2/13 1/11 1/14 3/17 2/16 1/14 1/17 3/20 2/19 1/17 1/20 1/17 2/19 3/20 1/17 1/14 2/16 3/17 1/14 1/11 2/13 3/14',
    tip: 'Dieselbe Form, je drei Bünde höher. Klassischer Spannungsaufbau vor der Auflösung.' },
  { id: 'sw3-prog', group: 'sweep', sub: '3 Saiten', level: 2, title: 'Neoklassische Akkordfolge', scaleId: 'minor', root: 9, per: 3,
    tab: '3/14 2/13 1/12 1/17 1/12 2/13 3/14 2/15 1/13 1/17 1/13 2/15 3/12 2/12 1/10 1/15 1/10 2/12 3/12 2/13 1/12 1/15 1/12 2/13 3/14',
    tip: 'Vier Dreiklänge: Mollgrundakkord, Subdominante, dann ♭VII und ♭III in Dur.' },
  { id: 'sw3-min-i1', of: 'sw3-min', pos: 'ab der Terz', group: 'sweep', sub: '3 Saiten', level: 2, title: 'Moll, 3 Saiten ab der Terz', scaleId: 'minor', root: 9, per: 3,
    tab: times('3/17 2/17 1/17 1/20 1/17 2/17', 3, '3/17'),
    tip: 'Alle drei Saiten im selben Bund: ein Finger rollt ab, der kleine Finger greift oben.' },
  { id: 'sw3-min-i2', of: 'sw3-min', pos: 'ab der Quinte', group: 'sweep', sub: '3 Saiten', level: 1, title: 'Moll, 3 Saiten ab der Quinte', scaleId: 'minor', root: 9, per: 3,
    tab: times('3/9 2/10 1/8 1/12 1/8 2/10', 3, '3/9'),
    tip: 'Jeder Ton hat seinen eigenen Finger, kein Abrollen nötig.' },
  { id: 'sw3-maj-i1', of: 'sw3-maj', pos: 'ab der Terz', group: 'sweep', sub: '3 Saiten', level: 2, title: 'Dur, 3 Saiten ab der Terz', scaleId: 'major', root: 9, per: 3,
    tab: times('3/18 2/17 1/17 1/21 1/17 2/17', 3, '3/18'),
    tip: 'H- und hohe E-Saite im selben Bund abrollen, oben weit strecken.' },
  { id: 'sw3-maj-i2', of: 'sw3-maj', pos: 'ab der Quinte', group: 'sweep', sub: '3 Saiten', level: 1, title: 'Dur, 3 Saiten ab der Quinte', scaleId: 'major', root: 9, per: 3,
    tab: times('3/9 2/10 1/9 1/12 1/9 2/10', 3, '3/9'),
    tip: 'Kompakte Form, gut für schnelle Akkordwechsel.' },
  { id: 'sw3-neck', group: 'sweep', sub: '3 Saiten', level: 3, title: 'Moll durch alle drei Lagen', scaleId: 'minor', root: 9, per: 4,
    tab: '3/9 2/10 1/8 1/12 1/17 1/12 2/13 3/14 3/17 2/17 1/17 1/20 1/17 2/17 3/17 3/14 2/13 1/12 1/17 1/12 1/8 2/10 3/9 2/10',
    tip: 'Ab der Quinte hoch, Grundform runter, ab der Terz hoch und zurück. Die Lagenwechsel auf der hohen E- und der G-Saite rutschen.' },
  { id: 'sw3-aug', group: 'sweep', sub: '3 Saiten · Akkordfarben', level: 2, title: 'Übermäßig', scaleId: 'phrygian-dom', root: 9, per: 3, chord: 'übermäßig', labels: { 8: '♯5' },
    tab: times('3/14 2/14 1/13 1/17 1/13 2/14', 3, '3/14'),
    tip: 'Spannung vor der Auflösung. Die Form wiederholt sich alle vier Bünde.' },
  { id: 'sw3-sus2', group: 'sweep', sub: '3 Saiten · Akkordfarben', level: 2, title: 'sus2', scaleId: 'major', root: 9, per: 3, chord: 'sus2',
    tab: times('3/14 2/12 1/12 1/17 1/12 2/12', 3, '3/14'),
    tip: 'Offen und schwebend, weder Dur noch Moll. H- und hohe E-Saite abrollen.' },
  { id: 'sw3-sus4', group: 'sweep', sub: '3 Saiten · Akkordfarben', level: 2, title: 'sus4', scaleId: 'major', root: 9, per: 3, chord: 'sus4',
    tab: times('3/14 2/15 1/12 1/17 1/12 2/15', 3, '3/14'),
    tip: 'Löst sich in die Dur- oder Moll-Form auf: nur der Ton auf der H-Saite wandert.' },
  { id: 'sw3-m7', group: 'sweep', sub: '3 Saiten · Akkordfarben', level: 1, title: 'Moll mit Septime (m7)', scaleId: 'minor', root: 9, per: 3, chord: 'm7',
    tab: times('3/14 2/13 1/12 1/15 1/12 2/13', 3, '3/14'),
    tip: 'Wie die Moll-Form, oben die kleine Septime statt des Grundtons. Weniger Streckung.' },
  { id: 'sw3-maj7', group: 'sweep', sub: '3 Saiten · Akkordfarben', level: 2, title: 'Dur mit großer Septime (maj7)', scaleId: 'major', root: 9, per: 3, chord: 'maj7',
    tab: times('3/14 2/14 1/12 1/16 1/12 2/14', 3, '3/14'),
    tip: 'Wie die Dur-Form, oben einen Halbton unter dem Grundton.' },
  { id: 'sw3-dom7', group: 'sweep', sub: '3 Saiten · Akkordfarben', level: 1, title: 'Dominantseptakkord (7)', scaleId: 'mixolydian', root: 9, per: 3, chord: '7',
    tab: times('3/14 2/14 1/12 1/15 1/12 2/14', 3, '3/14'),
    tip: 'Zieht zum Akkord eine Quinte tiefer, gut als Übergang.' },
  { id: 'sw3-m7b5', group: 'sweep', sub: '3 Saiten · Akkordfarben', level: 2, title: 'Halbvermindert (m7♭5)', scaleId: 'locrian', root: 9, per: 3, chord: 'm7♭5',
    tab: times('3/14 2/13 1/11 1/15 1/11 2/13', 3, '3/14'),
    tip: 'Zweite Stufe in Moll. Unten wie die verminderte Form, oben die kleine Septime.' },
  { id: 'sw5-min', group: 'sweep', sub: '5 Saiten', level: 2, title: 'Moll, 5 Saiten', scaleId: 'minor', root: 9, per: 4,
    tab: upDown('5/12 5/15 4/14 3/14 2/13 1/12 1/17'),
    tip: 'Die Standardform schlechthin. Hammer-on auf der A-Saite, dann ein Abschlag durch, oben ein Pull-off.' },
  { id: 'sw5-maj', group: 'sweep', sub: '5 Saiten', level: 2, title: 'Dur, 5 Saiten', scaleId: 'major', root: 9, per: 4,
    tab: upDown('5/12 5/16 4/14 3/14 2/14 1/12 1/17'),
    tip: 'Drei Saiten im 14. Bund: mit einem Finger abrollen oder 2-3-4 setzen.' },
  { id: 'sw5-min-i1', of: 'sw5-min', pos: 'ab der Terz', group: 'sweep', sub: '5 Saiten', level: 3, title: 'Moll, 5 Saiten ab der Terz', scaleId: 'minor', root: 9, per: 4,
    tab: upDown('5/15 5/19 4/19 3/17 2/17 1/17 1/20'),
    tip: 'Schließt oben an die Grundform an. G-, H- und hohe E-Saite im selben Bund abrollen.' },
  { id: 'sw5-min-i2', of: 'sw5-min', pos: 'ab der Quinte', group: 'sweep', sub: '5 Saiten', level: 3, title: 'Moll, 5 Saiten ab der Quinte', scaleId: 'minor', root: 9, per: 4,
    tab: upDown('5/7 5/12 4/10 3/9 2/10 1/8 1/12'),
    tip: 'Liegt unter der Grundform. Weite Spreizung auf der A-Saite, dafür kein Abrollen nötig.' },
  { id: 'sw5-maj-i1', of: 'sw5-maj', pos: 'ab der Terz', group: 'sweep', sub: '5 Saiten', level: 3, title: 'Dur, 5 Saiten ab der Terz', scaleId: 'major', root: 9, per: 4,
    tab: upDown('5/16 5/19 4/19 3/18 2/17 1/17 1/21'),
    tip: 'Auf A- und D-Saite derselbe Bund, ebenso auf H- und hoher E-Saite: zweimal abrollen.' },
  { id: 'sw5-maj-i2', of: 'sw5-maj', pos: 'ab der Quinte', group: 'sweep', sub: '5 Saiten', level: 3, title: 'Dur, 5 Saiten ab der Quinte', scaleId: 'major', root: 9, per: 4,
    tab: upDown('5/7 5/12 4/11 3/9 2/10 1/9 1/12'),
    tip: 'Jeder Ton hat seinen eigenen Finger, gut zum Einstieg in die Umkehrungen.' },
  { id: 'sw5-neck', group: 'sweep', sub: '5 Saiten', level: 3, title: 'Moll über den ganzen Hals', scaleId: 'minor', root: 9, per: 4,
    tab: '5/7 5/12 4/10 3/9 2/10 1/8 1/12 1/17 1/12 2/13 3/14 4/14 5/15 5/12 5/15 5/19 4/19 3/17 2/17 1/17 1/20 1/17',
    tip: 'Alle drei Lagen verbunden: 2. Umkehrung hoch, Grundform runter, 1. Umkehrung hoch. Die Wechsel auf den Außensaiten rutschen.' },
  { id: 'sw5-prog', group: 'sweep', sub: '5 Saiten', level: 3, title: 'Akkordfolge i – VI – iv – V', scaleId: 'harmonic', root: 9, per: 4,
    tab: '5/12 5/15 4/14 3/14 2/13 1/12 1/17 1/12 1/17 1/13 2/13 3/14 4/15 5/15 5/12 5/15 5/12 5/17 4/15 3/14 2/15 1/13 1/17 1/13 1/16 1/12 2/12 3/13 4/14 5/14 5/11 5/14 5/12',
    tip: 'In A: a-Moll hoch, F-Dur runter, d-Moll hoch, E-Dur runter. Dank der Umkehrungen bleibt die Hand fast in derselben Lage, alle zwei Schläge wechselt der Akkord.' },
  { id: 'sw5-dim', group: 'sweep', sub: '5 Saiten', level: 3, title: 'Vermindert, 5 Saiten', scaleId: 'diminished', root: 9, per: 4,
    tab: upDown('5/12 5/15 4/13 4/16 3/14 2/13 1/11 1/14'),
    tip: 'Zwei Töne auf der D-Saite unterbrechen den Zug: Hammer-on genau in der Zeit.' },
  { id: 'sw5-tap', group: 'sweep', sub: '5 Saiten', level: 3, title: 'Moll mit Tapping oben', scaleId: 'minor', root: 9, per: 4,
    tab: '5/12 5/15 4/14 3/14 2/13 1/12 1/17 1/20 1/17 1/12 2/13 3/14 4/14 5/15 5/12',
    tip: 'Den höchsten Ton mit der rechten Hand tippen, danach Pull-off zurück in die Form.' },
  { id: 'sw6-min', group: 'sweep', sub: '6 Saiten', level: 2, title: 'Moll, 6 Saiten (E-Form)', scaleId: 'minor', root: 9, per: 4,
    tab: upDown('6/5 6/8 5/7 4/7 3/5 2/5 1/5 1/8'),
    tip: 'Oben drei Saiten im selben Bund: abrollen, nicht als Barré liegen lassen.' },
  { id: 'sw6-maj', group: 'sweep', sub: '6 Saiten', level: 3, title: 'Dur, 6 Saiten (E-Form)', scaleId: 'major', root: 9, per: 4,
    tab: upDown('6/5 6/9 5/7 4/7 3/6 2/5 1/5 1/9'),
    tip: 'Weite Spreizung auf den beiden E-Saiten: Daumen tief hinter den Hals.' },
  { id: 'sw6-min-a', group: 'sweep', sub: '6 Saiten', level: 3, title: 'Moll, 6 Saiten (A-Form, ab der Quinte)', scaleId: 'minor', root: 9, per: 4,
    tab: upDown('6/12 5/12 5/15 4/14 3/14 2/13 1/12 1/17'),
    tip: 'Die 5-Saiten-Form, unten um die Quinte erweitert.' },
  { id: 'sw6-dim', group: 'sweep', sub: '6 Saiten', level: 3, title: 'Vermindert, 6 Saiten diagonal', scaleId: 'diminished', root: 9, per: 4,
    tab: upDown('6/5 6/8 5/6 5/9 4/7 4/10 3/8 3/11 2/10 2/13 1/11 1/14'),
    tip: 'Zwei Töne pro Saite, wandert quer über den Hals. Anschlag nur beim Saitenwechsel, der Rest ist Legato.' },
  { id: 'sw6-dom', group: 'sweep', sub: '6 Saiten', level: 3, title: 'Moll hoch, Dominante runter', scaleId: 'harmonic', root: 9, per: 4,
    tab: '6/5 6/8 5/7 4/7 3/5 2/5 1/5 1/8 1/7 2/9 3/9 4/9 5/11 5/7 6/7 6/5',
    tip: 'Aufwärts der Mollakkord, abwärts der Dur-Akkord auf der 5. Stufe: der neoklassische Klang.' },

  // ---------- Läufe ----------
  { id: 'run-six', group: 'run', sub: 'Sequenzen', level: 1, title: 'Sechser auf zwei Saiten', scaleId: 'minor', root: 9, per: 3,
    tab: times('1/12 2/15 2/13 2/12 2/13 2/15', 4, '1/12'),
    tip: 'Die klassische Übung für schnellen Wechselschlag. Unbetonte Töne leise, die Eins kräftig.' },
  { id: 'run-pent', group: 'run', sub: 'Sequenzen', level: 1, title: 'Pentatonik in Dreiergruppen abwärts', scaleId: 'pent-minor', root: 9, per: 3,
    tab: groups(PENT, 3),
    tip: 'Gehört in jedes Rock- und Metal-Solo. In Achteln spielen, dann verschieben sich die Betonungen.' },
  { id: 'run-four', group: 'run', sub: 'Sequenzen', level: 2, title: 'Vierergruppen aufwärts, 3NPS', scaleId: 'minor', root: 9, per: 4,
    tab: `${groups(HIP_AM, 4)}`,
    tip: 'Moll mit drei Tönen pro Saite, jede Gruppe beginnt einen Ton höher.' },
  { id: 'run-oct', group: 'run', sub: 'Läufe', level: 2, title: 'Eine Form durch drei Oktaven', scaleId: 'minor', root: 9, per: 3,
    tab: '6/5 6/7 6/8 5/5 5/7 5/8 4/7 4/9 4/10 3/7 3/9 3/10 2/10 2/12 2/13 1/10 1/12 1/13 1/17',
    tip: 'Derselbe Fingersatz auf jedem Saitenpaar, die Lage springt mit der Oktave nach oben.' },
  { id: 'run-phryd', group: 'run', sub: 'Läufe', level: 3, title: 'Phrygisch-dominant abwärts', scaleId: 'phrygian-dom', root: 4, per: 4,
    tab: '1/16 1/13 1/12 2/15 2/13 2/12 3/14 3/13 3/10 4/14 4/12 4/10 5/14 5/12 5/11 6/13 6/12',
    tip: 'Der orientalische Klang aus ♭2 und großer Terz. Den Sprung ♭2 zur 3 auskosten.' },
  { id: 'run-hung', group: 'run', sub: 'Läufe', level: 3, title: 'Ungarisch Moll aufwärts', scaleId: 'hungarian', root: 9, per: 4,
    tab: '6/5 6/7 6/8 5/6 5/7 5/8 4/6 4/7 4/9 4/10 3/8 3/9 3/10 2/9 2/10 2/12 1/8 1/11 1/12 1/13 1/16 1/17',
    tip: 'Zwei übermäßige Schritte (♭3 zur ♯4, ♭6 zur 7): düster und exotisch.' },

  // ---------- Riffs ----------
  { id: 'rf-phryg', group: 'riff', sub: 'Pedalton', level: 1, title: 'Phrygisches Pedal-Riff', scaleId: 'phrygian', low: true, per: 4,
    tab: times('0 1 0 3 0 1 0 5 0 3 0 6 0 5 0 3', 2, '0'),
    tip: 'Leersaite mit dem Handballen dämpfen, die gegriffenen Töne offen klingen lassen.' },
  { id: 'rf-trit', group: 'riff', sub: 'Pedalton', level: 1, title: 'Tritonus-Riff', scaleId: 'locrian', low: true, per: 2,
    tab: times('0 6 5 0 3 0 1 3', 3, '0'),
    tip: 'Langsam und schwer spielen. Der Tritonus darf ruhig etwas länger stehen.' },
  { id: 'rf-chrom', group: 'riff', sub: 'Pedalton', level: 2, title: 'Chromatisch abwärts, Thrash', scaleId: 'minor', low: true, per: 4,
    tab: times('0 7 0 6 0 5 0 4 0 3 0 2 0 1 0 3', 2, '0'),
    tip: 'Durchgehender Wechselschlag, die Greifhand bleibt nah an der Saite.' },
  { id: 'rf-neo', group: 'riff', sub: 'Pedalton', level: 2, title: 'Neoklassischer Pedalton, hohe Saite', scaleId: 'harmonic', root: 9, per: 4,
    tab: times('1/17 1/12 1/16 1/12 1/17 1/12 1/13 1/12 1/16 1/12 1/13 1/12 1/15 1/12 1/13 1/12', 2, '1/17'),
    tip: 'Der tiefe Ton bleibt liegen, die Melodie wandert darüber. Wechselschlag oder Pull-offs.' },
];

export function getLick(id) {
  return LICKS.find((l) => l.id === id) || null;
}

/** Gemeinsamer Schlüssel aller Lagen einer Form (id der Grundform). */
export const lickBase = (lick) => lick.of ?? lick.id;

/** Alle Lagen einer Form, Grundform zuerst; ohne Lagen nur das Lick selbst. */
export function lickVariants(lick) {
  const base = lickBase(lick);
  return LICKS.filter((l) => lickBase(l) === base);
}

/** Saitenzahl eines Sweeps (Filter in der Liste), sonst null. */
export const sweepStrings = (lick) => (lick.group === 'sweep' ? Number(lick.sub[0]) : null);

/** Zuletzt geübte Licks, neuestes zuerst, je Form nur einmal. */
export function rememberLick(recent, id, max = 3) {
  const base = lickBase(getLick(id));
  return [id, ...recent.filter((x) => getLick(x) && lickBase(getLick(x)) !== base)].slice(0, max);
}

const mod12 = (x) => ((x % 12) + 12) % 12;

/** Verschiebung in Bünden für einen Grundton: möglichst nah an der notierten Lage, alles in Bund 1–22. */
export function lickShift(lick, rootPc) {
  if (lick.low) return 0;
  const frets = lick.tab.split(' ').map((x) => Number(x.split('/')[1]));
  const lo = Math.min(...frets);
  const hi = Math.max(...frets);
  const up = mod12(rootPc - lick.root);
  const ok = [up, up - 12].filter((d) => lo + d >= 1 && hi + d <= LICK_FRET_MAX);
  if (!ok.length) return null;
  return ok.sort((a, b) => Math.abs(a) - Math.abs(b))[0];
}

/** Grundtöne, in denen das Lick auf den Hals passt. */
export function lickRoots(lick) {
  if (lick.low) return [];
  return Array.from({ length: 12 }, (_, pc) => pc).filter((pc) => lickShift(lick, pc) != null);
}

/**
 * Lick auf dem Griffbrett der aktiven Stimmung.
 * Rückgabe: { rootPc, seq: [{ string, fret, midi, semis }], notes (jede Stelle einmal), from, to }
 */
export function buildLick(lick, strings, rootPc = lick.root) {
  const root = lick.low ? mod12(strings[0]) : rootPc;
  const shift = lickShift(lick, root) ?? 0;
  const seq = lick.tab.split(' ').map((x) => {
    let string;
    let midi;
    if (lick.low) {
      string = 0;
      midi = strings[0] + Number(x);
    } else {
      const [s, f] = x.split('/').map(Number);
      string = strings.length - s;
      midi = STD[6 - s] + f + shift;
    }
    return { string, fret: midi - strings[string], midi, semis: mod12(midi - root) };
  });
  const notes = [...new Map(seq.map((n) => [`${n.string}:${n.fret}`, n])).values()];
  const frets = notes.map((n) => n.fret);
  return { rootPc: root, seq, notes, from: Math.min(...frets), to: Math.max(...frets) };
}

/** Stufenname eines Tons im Lick. */
export function lickLabel(lick, scale, semis) {
  return lick.labels?.[semis] ?? degreeLabel(scale, semis);
}

/** Sichtbarer Ausschnitt des Griffbretts: ein Bund Rand, mindestens 8 Bünde. */
export function lickRange({ from, to }) {
  let lo = Math.max(0, from - 1);
  const hi = Math.min(24, Math.max(to + 1, lo + 7));
  lo = Math.min(lo, hi - 7);
  return [lo, hi];
}

/** Reihenfolge für „Auswahl üben“: wie in der Liste oder gemischt; unbekannte ids fallen weg. */
export function lickQueue(picks, mixed = false, rnd = Math.random) {
  const ids = LICKS.map((l) => l.id).filter((id) => picks.includes(id));
  if (!mixed) return ids;
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

/** Länge zum Anhören in Tönen: aufgefüllt auf gerade Schläge, damit die Schleife im Takt bleibt. */
export function loopSlots(count, per) {
  const two = per * 2;
  return Math.ceil(count / two) * two;
}

export const lickKey = (id) => `lick:${id}`;

/** Höchstes sauber gespieltes Tempo im Notenwert des Licks. */
export function lickBest(progress, lick) {
  return progress.bests.patternTempo?.[`${lickKey(lick.id)}:${lick.per}`] ?? null;
}
