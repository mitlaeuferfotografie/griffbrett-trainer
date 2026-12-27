// Speicherung pro Gerät (localStorage). Safari kann Website-Daten nach längerer
// Nichtnutzung löschen → Export/Import als JSON-Datei, dezente Backup-Erinnerung.
import { DEFAULT_PROGRESS, normalizeProgress } from './stats.js';

const KEY = 'griffbrett-trainer:v1';
export const EXPORT_APP = 'griffbrett-trainer';
export const EXPORT_FORMAT = 1;

export const DEFAULT_SETTINGS = {
  stringCount: 6,
  tuningId: 'std-6',
  a4: 440,
  naming: 'de', // 'de' (H/B) | 'int' (B/B♭)
  accidentals: 'sharp', // 'sharp' | 'flat' | 'both'
  minDb: -75, // Eingangsschwelle (am iPhone mit Gitarre ermittelt, 28.10.2026)
  fretMax: 12, // 12 | 24
  sessionMinutes: 5, // 3 | 5 | 10
  groupMode: 'auto', // 'auto' | 'manual'
  manualGroups: [], // Gruppen-Ids bei groupMode 'manual'
  showGoals: true, // Tagesziel und Wochenziel
  showBests: true, // Bestwerte und Meilensteine
  theme: 'dark', // 'dark' | 'light'
  intervalDir: 'both', // Intervalle: 'both' | 'up' | 'down'
  intervalRootFirst: true, // Intervalle: erst Grundton, dann Intervall spielen
  intervalNameMode: 'auto', // Intervalle, Name des Zieltons: 'off' | 'tap' (antippen) | 'head' (im Kopf, danach aufgedeckt) | 'auto'
  scaleRoot: 7, // Tonarten: zuletzt gewählter Grundton (Tonklasse, 7 = G)
  scaleId: 'major', // Tonarten: zuletzt gewählte Skala
  scalePattern: 'all', // Tonarten: 'all' (ganzes Griffbrett) | 3 (3NPS) | 2 (2NPS)
  metroOn: false, // Muster spielen: Metronom
  metroBpm: 60,
  metroSub: 2, // Töne pro Schlag (1–4)
  metroSound: true, // Klick hörbar (sonst nur Anzeige)
  cagedMode: 'path', // CAGED-Übung: 'path' (Weg) | 'free'
  lickGroup: 'sweep', // Licks: zuletzt gewählte Gruppe
  lickStrings: 3, // Sweeps: Filter nach Saitenzahl (3, 5, 6)
  lickRecent: [], // Licks: zuletzt geübt, neuestes zuerst
  lickRoots: {}, // Licks: gewählter Grundton je Form (Tonklasse)
  lickLoop: false, // Licks anhören: in Schleife
  lickPicks: [], // Licks: angekreuzte Licks für „Auswahl üben“
  lickMixed: false, // Auswahl in zufälliger Reihenfolge
  improvRoot: 'auto', // Improvisieren: 'auto' oder Tonklasse
  improvPosition: 'auto', // Improvisieren: bevorzugte Lage 'auto' | 'low' | 'mid' | 'high'
  cagedRoot: 0, // CAGED: Grundton (Tonklasse)
  cagedQuality: 'major', // CAGED: 'major' | 'minor'
  cagedFromRoot: false, // CAGED-Übung: Arpeggio vom Grundton aus (hoch, runter, zurück) statt ab dem tiefsten Ton
  cagedScale: 0, // CAGED, Schicht Tonleiter: 0 = Dur/Moll, 1 = Pentatonik
  hearMode: 'intervals', // Nachspielen: 'intervals' | 'phrases'
  homeHintDismissed: false, // Hinweis „Zum Home-Bildschirm“ ausgeblendet
  scaleColors: 'mono', // Tonarten: 'mono' (einfarbig, Grundton hervorgehoben) | 'degree' (Stufenfarben)
  micExplained: false,
  settingsRev: 2, // Stand der Grundeinstellungen (für einmalige Umstellungen alter Daten)
};

/** Gespeicherte Einstellungen mit Grundwerten ergänzen; einmalige Umstellungen nach settingsRev. */
export function mergeSettings(stored = {}) {
  const s = { ...DEFAULT_SETTINGS, ...stored };
  // Rev 1 (28.10.2026): „Grundton zuerst“ standardmäßig an
  if ((stored.settingsRev || 0) < 1) s.intervalRootFirst = true;
  // Rev 2: Schalter intervalNameQuiz → Auswahl intervalNameMode
  if ((stored.settingsRev || 0) < 2 && stored.intervalNameQuiz === false) s.intervalNameMode = 'off';
  delete s.intervalNameQuiz;
  delete s.improvDetect; // Auswahl „Schnell/Genau“ entfallen (27.12.2026)
  s.settingsRev = DEFAULT_SETTINGS.settingsRev;
  return s;
}

export function loadData() {
  try {
    const raw = localStorage.getItem(KEY);
    const data = raw ? JSON.parse(raw) : {};
    return { settings: mergeSettings(data.settings || {}), progress: normalizeProgress(data.progress) };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, progress: normalizeProgress(null) };
  }
}

export function saveData(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function buildExport(data, now = Date.now()) {
  return JSON.stringify({
    app: EXPORT_APP,
    format: EXPORT_FORMAT,
    exportedAt: new Date(now).toISOString(),
    settings: data.settings,
    progress: data.progress,
  });
}

/** Prüft eine importierte Datei. → { ok: true, data } | { ok: false, error } */
export function parseImport(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Die Datei ist kein gültiges JSON.' };
  }
  if (!obj || obj.app !== EXPORT_APP) return { ok: false, error: 'Die Datei stammt nicht aus dem Griffbrett-Trainer.' };
  if (obj.format > EXPORT_FORMAT) return { ok: false, error: 'Die Datei stammt aus einer neueren Version der App.' };
  if (!obj.progress || typeof obj.progress.units !== 'object') return { ok: false, error: 'In der Datei ist kein Lernstand enthalten.' };
  return {
    ok: true,
    data: { settings: { ...mergeSettings(obj.settings || {}), micExplained: true }, progress: normalizeProgress(obj.progress) },
    exportedAt: obj.exportedAt,
  };
}

export function emptyProgress() {
  return normalizeProgress(DEFAULT_PROGRESS);
}

/** Läuft die App vom Home-Bildschirm (eigenes Fenster statt Safari-Tab)? */
export function isStandalone() {
  if (typeof window === 'undefined') return false;
  return window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}

export function isIOS() {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/**
 * Bittet den Browser, die Daten dieser App nicht automatisch zu löschen.
 * → 'persisted' | 'not-persisted' | 'unsupported'
 */
export async function requestPersistence() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return 'unsupported';
    if (await navigator.storage.persisted()) return 'persisted';
    return (await navigator.storage.persist()) ? 'persisted' : 'not-persisted';
  } catch {
    return 'unsupported';
  }
}
