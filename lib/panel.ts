// Qué enseña el panel principal: el evento destacado y lo que queda por hacer. Sin dependencias de red, para poder probarlo.
import { nameKey } from './season';
import { regState } from './registration';
import type { EventRow, HeatStatus, Role } from './types';

export interface PanelHeat { event_id: string; status: HeatStatus; number: number; category: { name: string } | null; round: { name: string } | null }
export interface PanelEvent extends EventRow { role: Role; categories: number; riders: number; judges: number; pending: number; heats: PanelHeat[] }
export type Moment = 'live' | 'today' | 'next' | 'last';

export const isLive = (e: PanelEvent) => e.heats.some(h => h.status === 'live');

/** El evento que más importa ahora: el que está en marcha, el de hoy, el próximo o, si no queda ninguno, el último. */
export function featured(events: PanelEvent[], today: string): { event: PanelEvent; moment: Moment } | null {
  const dated = events.filter(e => e.starts_on).sort((a, b) => a.starts_on!.localeCompare(b.starts_on!));
  const live = events.find(isLive);
  if (live) return { event: live, moment: 'live' };
  const next = dated.find(e => e.starts_on! >= today);
  if (next) return { event: next, moment: next.starts_on === today ? 'today' : 'next' };
  // Entre los pasados, el último con contenido: un evento vacío no dice nada
  const past = dated.reverse(), last = past.find(e => e.riders > 0) ?? past[0] ?? events[0];
  return last ? { event: last, moment: last.starts_on ? 'last' : 'next' } : null;
}

export function daysTo(date: string, today: string) { return Math.round((Date.parse(date) - Date.parse(today)) / 86400000); }

const list = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0]);

export interface Todo { key: string; kind: 'entries' | 'results' | 'setup' | 'riders'; title: string; sub: string; href: string }
/** Tareas pendientes del director, primero las que afectan a otras personas. */
export function todos(events: PanelEvent[], riders: { name: string }[], today: string): Todo[] {
  const mine = events.filter(e => e.role === 'director').sort((a, b) => (a.starts_on ?? '9').localeCompare(b.starts_on ?? '9')), out: Todo[] = [];
  for (const e of mine) if (e.pending) out.push({ key: `p${e.id}`, kind: 'entries', title: `${e.pending} ${e.pending === 1 ? 'inscripción' : 'inscripciones'} por revisar`, sub: e.name, href: `/e/${e.id}/inscripciones` });
  for (const e of mine) if (!e.imported && !e.results_at && e.heats.length && e.heats.every(h => h.status === 'done')) {
    out.push({ key: `r${e.id}`, kind: 'results', title: 'Resultados sin publicar', sub: e.name, href: `/e/${e.id}/gestion` });
  }
  for (const e of mine) if (!e.imported && !e.results_at && !e.heats.length && (!e.starts_on || e.starts_on >= today)) {
    const left = [!e.starts_on && 'la fecha', !e.categories && 'las categorías', !e.judges && 'los jueces', !e.riders && regState(e) === 'off' && 'los riders'].filter((x): x is string => !!x);
    // Abre la pestaña de lo primero que falta
    const tab = !e.starts_on ? 'datos' : !e.categories ? 'categorias' : !e.judges ? 'jueces' : '';
    out.push({ key: `s${e.id}`, kind: 'setup', title: left.length ? `Falta añadir ${list(left)}` : 'Falta hacer el sorteo', sub: e.name, href: left.length ? `/e/${e.id}/gestion${tab && `?tab=${tab}`}` : `/e/${e.id}/categorias` });
  }
  const n = repeated(riders).size;
  if (n) out.push({ key: 'dup', kind: 'riders', title: n === 1 ? 'Un nombre repetido en las fichas' : `${n} nombres repetidos en las fichas`, sub: 'Si son la misma persona, une sus fichas', href: '/riders?ver=repetidos' });
  return out;
}

/** Nombres que tienen más de una ficha. */
export function repeated(riders: { name: string }[]): Set<string> {
  const seen = new Set<string>(), out = new Set<string>();
  for (const r of riders) { const k = nameKey(r.name); if (seen.has(k)) out.add(k); seen.add(k); }
  return out;
}

/** Busca por palabras sueltas, sin acentos ni mayúsculas. Primero lo que empieza por lo escrito. */
export function find<T>(items: T[], text: (x: T) => string, q: string): T[] {
  const words = nameKey(q).split(' ').filter(Boolean);
  if (!words.length) return items;
  const rank = (k: string) => (k.startsWith(words[0]) ? 0 : ` ${k}`.includes(` ${words[0]}`) ? 1 : 2);
  return items.map((x, i) => ({ x, i, k: nameKey(text(x)) })).filter(o => words.every(w => o.k.includes(w)))
    .sort((a, b) => rank(a.k) - rank(b.k) || a.i - b.i).map(o => o.x);
}
