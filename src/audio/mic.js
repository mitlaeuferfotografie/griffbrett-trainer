// Mikrofon und Messschleife (Browser).
//
// iOS-Safari-Regeln:
// - startMic() muss direkt aus einem Klick-Handler aufgerufen werden: Der
//   AudioContext wird dort synchron angelegt und resume() angestoßen, erst
//   danach wird auf getUserMedia gewartet.
// - Beim Sperren des Bildschirms / App-Wechsel bricht die Audio-Session oft ab.
//   Beim Zurückkehren wird versucht fortzusetzen; klappt das nicht, geht der
//   Status auf 'interrupted' und die Oberfläche bittet um einen Tipp.
//
// Datenschutz: Das Signal wird nur im Speicher ausgewertet, nie aufgezeichnet
// oder übertragen. Der Analyser ist nicht mit den Lautsprechern verbunden
// (player.js spielt nur selbst berechnete Töne ab).
import { createPitchDetector } from './pitch.js';

export const BUFFER_SIZE = 4096;
// Schneller Modus (Improvisieren): halb so langes Messfenster (≈ 43 ms statt 85 ms),
// damit schnelle Läufe und Riffs mitkommen. Erkennt laut Selbsttest weiterhin ab 55 Hz.
// Gemessen wird dabei in festem Abstand: Zeichnet das iPhone langsamer (Stromsparmodus: 30 Bilder
// pro Sekunde), werden die ausgelassenen Fenster aus dem längeren Analyser-Puffer nachgeholt.
export const FAST_BUFFER_SIZE = 2048;
export const FAST_HOP_MS = 16;
const FAST_MAX_WINDOWS = 4;
const ANALYSER_SIZE = 8192;

/** Welche Messfenster sind fällig? Rückgabe: { ends: [ms vor jetzt], last } (last = Zeit des jüngsten Fensters) */
export function dueWindows(last, now, hop = FAST_HOP_MS, max = FAST_MAX_WINDOWS) {
  const n = Math.floor((now - last) / hop);
  if (n < 1) return { ends: [], last };
  // Nach einer längeren Pause (oder beim ersten Mal) nicht alles nachholen
  if (n > max) return { ends: Array.from({ length: max }, (_, i) => (max - 1 - i) * hop), last: now };
  return { ends: Array.from({ length: n }, (_, i) => now - (last + (i + 1) * hop)), last: last + n * hop };
}

let state = { status: 'idle', error: null, sampleRate: null };
const statusListeners = new Set();
const frameListeners = new Set();

let ctx = null;
let stream = null;
let source = null;
let analyser = null;
let buffer = null;
let detector = null;
let fastDetector = null;
let fastMode = false;
let lastWindow = 0;
let clickFilter = false;
let filters = [];

/** Schnellen Modus ein-/ausschalten (gilt bis zum Ausschalten oder stopMic). */
export function setFastMode(on) {
  fastMode = !!on;
}

/** Hohe Metronom-Klicks (clicks.js) vor der Erkennung wegfiltern. */
export function setClickFilter(on) {
  if (clickFilter === !!on) return;
  clickFilter = !!on;
  if (source && analyser) connectSource();
}

function connectSource() {
  source.disconnect();
  filters.forEach((f) => f.disconnect());
  filters = [];
  let node = source;
  if (clickFilter) {
    // 3 × 12 dB pro Oktave ab 2,2 kHz: Klick (≥ 5 kHz) ca. 40 dB leiser, Grundtöne bis 1,3 kHz bleiben
    for (let i = 0; i < 3; i++) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 2200;
      node.connect(f);
      filters.push(f);
      node = f;
    }
  }
  node.connect(analyser);
}

let raf = 0;
let running = false;

function setState(patch) {
  state = { ...state, ...patch };
  statusListeners.forEach((fn) => fn(state));
}

/** AudioContext des Mikrofons, auch zum Vorspielen genutzt (player.js). */
export function getAudioContext() {
  return ctx;
}

export function getMicState() {
  return state;
}

export function subscribeStatus(fn) {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

/** fn({ time, freq, clarity, rms, computeMs }) – ca. 60 × pro Sekunde */
export function subscribeFrames(fn) {
  frameListeners.add(fn);
  return () => frameListeners.delete(fn);
}

function trackAlive() {
  return !!stream && stream.getAudioTracks().some((t) => t.readyState === 'live');
}

function loop() {
  if (!running) return;
  analyser.getFloatTimeDomainData(buffer);
  const now = performance.now();
  const measure = (det, agoMs) => {
    const t0 = performance.now();
    const end = buffer.length - Math.round((agoMs / 1000) * ctx.sampleRate);
    const r = det.detect(buffer.subarray(Math.max(0, end - det.bufferSize), end));
    const frame = { time: now - agoMs, freq: r.freq, clarity: r.clarity, rms: r.rms, computeMs: performance.now() - t0 };
    frameListeners.forEach((fn) => fn(frame));
  };
  if (fastMode && fastDetector) {
    const due = dueWindows(lastWindow, now);
    lastWindow = due.last;
    due.ends.forEach((ago) => measure(fastDetector, ago));
  } else measure(detector, 0);
  raf = requestAnimationFrame(loop);
}

function startLoop() {
  if (running) return;
  running = true;
  raf = requestAnimationFrame(loop);
}

function stopLoop() {
  running = false;
  cancelAnimationFrame(raf);
}

export async function startMic() {
  if (typeof window === 'undefined') return;
  if (!window.isSecureContext) return setState({ status: 'error', error: 'insecure' });
  if (!navigator.mediaDevices?.getUserMedia) return setState({ status: 'error', error: 'unsupported' });

  // synchron im Klick-Handler (iOS)
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!ctx || ctx.state === 'closed') {
    ctx = new AC({ latencyHint: 'interactive' });
    ctx.onstatechange = () => {
      if (state.status === 'running' && ctx.state !== 'running') {
        stopLoop();
        setState({ status: 'interrupted' });
      }
    };
  }
  const resumed = ctx.resume().catch(() => {});
  setState({ status: 'starting', error: null });

  try {
    if (!trackAlive()) {
      stream?.getTracks().forEach((t) => t.stop());
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      });
      stream.getAudioTracks().forEach((t) => {
        t.onended = () => {
          if (state.status === 'running') {
            stopLoop();
            setState({ status: 'interrupted' });
          }
        };
      });
      source?.disconnect();
      source = null;
    }
    await resumed;
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    if (ctx.state !== 'running') {
      setState({ status: 'interrupted' });
      return;
    }
    if (!source) {
      source = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = ANALYSER_SIZE;
      analyser.smoothingTimeConstant = 0;
      buffer = new Float32Array(ANALYSER_SIZE);
      connectSource();
    }
    if (!detector || detector.sampleRate !== ctx.sampleRate) {
      detector = createPitchDetector({ sampleRate: ctx.sampleRate, bufferSize: BUFFER_SIZE });
      fastDetector = createPitchDetector({ sampleRate: ctx.sampleRate, bufferSize: FAST_BUFFER_SIZE });
    }
    setState({ status: 'running', error: null, sampleRate: ctx.sampleRate });
    startLoop();
  } catch (e) {
    const name = e?.name || '';
    const error =
      name === 'NotAllowedError' || name === 'SecurityError' ? 'denied'
      : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'nodevice'
      : name === 'NotReadableError' ? 'busy'
      : 'unknown';
    setState({ status: 'error', error, detail: String(e?.message || e) });
  }
}

/** Mikrofon freigeben (orangener Punkt in iOS verschwindet). */
export function stopMic() {
  fastMode = false;
  clickFilter = false;
  stopLoop();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  source?.disconnect();
  source = null;
  analyser = null;
  if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
  if (state.status !== 'error') setState({ status: 'idle' });
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'hidden') {
      if (state.status === 'running') stopLoop();
      return;
    }
    if (state.status !== 'running') return;
    if (!trackAlive()) {
      setState({ status: 'interrupted' });
      return;
    }
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    if (ctx.state === 'running') startLoop();
    else setState({ status: 'interrupted' });
  });
}
