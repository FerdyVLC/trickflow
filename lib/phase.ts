// En qué momento está un evento o una liga: próximo, en curso o finalizado. Sin dependencias de red, para poder probarlo.
import type { EventRow, HeatStatus } from './types';

export type Phase = 'now' | 'next' | 'done';
export const EVENT_PHASE: Record<Phase, string> = { now: 'En curso', next: 'Próximo', done: 'Finalizado' };
export const LEAGUE_PHASE: Record<Phase, string> = { now: 'En curso', next: 'Próxima', done: 'Finalizada' };
export type Dated = Pick<EventRow, 'id' | 'starts_on' | 'start_time' | 'schedule' | 'results_at' | 'imported'>;

/** Fecha y hora de este dispositivo, AAAA-MM-DDTHH:MM. */
export const localNow = (d = new Date()) => `${d.toLocaleDateString('sv')}T${d.toLocaleTimeString('sv').slice(0, 5)}`;

/** Último día del evento: el cronograma puede ocupar varios. */
export function lastDay(e: Pick<Dated, 'starts_on' | 'schedule'>): string | null {
  if (!e.starts_on) return null;
  const extra = Math.max(0, ...(Array.isArray(e.schedule) ? e.schedule : []).map(x => Number(x.day) || 0));
  return new Date(Date.parse(e.starts_on) + extra * 86400000).toISOString().slice(0, 10);
}

/** Terminado del todo: ya no hace falta mirar sus series. */
export const isOver = (e: Dated, now: string) => !!e.imported || (!!e.results_at && (lastDay(e) ?? '') < now.slice(0, 10));

export function eventPhase(e: Dated, heats: HeatStatus[], now: string): Phase {
  if (heats.includes('live')) return 'now';
  if (isOver(e, now)) return 'done';
  const last = lastDay(e), today = now.slice(0, 10), started = heats.includes('done');
  if (!last) return started ? 'now' : 'next';
  if (last < today) return 'done';
  // Los resultados se pueden publicar por categorías: hasta la última serie del último día, sigue en curso
  if (e.results_at && last === today && !heats.includes('scheduled')) return 'done';
  if (started) return 'now';
  return now < `${e.starts_on}T${(e.start_time ?? '00:00').slice(0, 5)}` ? 'next' : 'now';
}

/** null: un evento que esta persona no puede ver. Cuenta como pendiente, para no dar por acabada una liga que sigue. */
export function leaguePhase(events: (Phase | null)[]): Phase {
  if (events.length && events.every(p => p === 'done')) return 'done';
  return events.some(p => p === 'done' || p === 'now') ? 'now' : 'next';
}
