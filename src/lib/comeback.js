// Wiedereinstieg nach einer Übungspause: kurze Runde nur aus Bekanntem, das Stärkste zuerst.
// An diesem Tag kostet kein Fehler etwas (applyAnswer: gentle), und es kommt nichts Neues dazu.
import { dayKey, daysBetween } from './srs.js';
import { dailyLoads, planDaily, DAILY_AREAS } from './daily.js';
import { refreshPath } from './cagedpath.js';

export const COMEBACK_DAYS = 7;
export const COMEBACK_BLOCK_SEC = 60;

const known = (units) => Object.values(units || {}).some((u) => u.n > 0);

/** Tage seit dem letzten Übungstag (0 = heute), null = noch nie geübt. */
export function daysAway(progress, now) {
  const days = Object.entries(progress.days)
    .filter(([, d]) => d.answers > 0 || d.sec >= 60)
    .map(([k]) => k)
    .sort();
  return days.length ? daysBetween(days[days.length - 1], dayKey(now)) : null;
}

/** Wiedereinstieg anbieten? Nur, wenn es etwas aufzufrischen gibt. */
export function isComeback(progress, now) {
  const away = daysAway(progress, now);
  return away != null && away >= COMEBACK_DAYS && [progress.units, progress.intervals.units, progress.caged.units, progress.triads.units].some(known);
}

/** Schontag beginnen; auf dem CAGED-Weg ist die Form zuerst wieder ganz zu sehen. */
export function startComeback(progress, now) {
  return { ...progress, comeback: { day: dayKey(now) }, caged: { ...progress.caged, path: refreshPath(progress.caged.path) } };
}

/** Tag des Wiedereinstiegs: keine Rückstufung, nichts Neues. */
export function gentleDay(progress, now) {
  return progress.comeback?.day === dayKey(now);
}

/** Je Bereich mit Bekanntem ein kurzer Block. loads aus dailyLoads. */
export function planComeback(loads) {
  return loads.filter((l) => l.known > 0).map((l) => ({ mic: false, ...DAILY_AREAS.find((a) => a.id === l.id), due: l.due, sec: COMEBACK_BLOCK_SEC }));
}

/** Heutige Runde: { plan, comeback }. Am Schontag beginnt auch eine weitere Runde keinen neuen Bereich. */
export function todaysPlan({ settings, progress, tuning, now }) {
  const loads = dailyLoads({ settings, progress, tuning, now });
  const familiar = loads.filter((l) => l.known > 0);
  if (familiar.length && isComeback(progress, now)) return { plan: planComeback(loads), comeback: true };
  return { plan: planDaily(familiar.length && gentleDay(progress, now) ? familiar : loads, settings.sessionMinutes), comeback: false };
}
