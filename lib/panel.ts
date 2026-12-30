// Qué enseña el panel principal: el evento destacado y lo que queda por hacer. Sin dependencias de red, para poder probarlo.
import { nameKey } from './season';
import type { Notice } from './notices';
import { lastDay } from './phase';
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

/** Avisos de los eventos que dirige esta persona, primero los que afectan a otras. Sin lista de riders no mira las fichas repetidas. */
export function todos(events: PanelEvent[], riders: { name: string }[], today: string): Notice[] {
  const mine = events.filter(e => e.role === 'director').sort((a, b) => (a.starts_on ?? '9').localeCompare(b.starts_on ?? '9')), out: Notice[] = [];
  const open = mine.filter(e => !e.imported && !e.results_at);
  for (const e of open) { const last = lastDay(e), left = e.heats.filter(h => h.status !== 'done').length;
    if (left && last && last < today && !isLive(e)) out.push({ key: `l${e.id}`, kind: 'problem', text: `la fecha ya ha pasado y ${left === 1 ? 'queda 1 serie' : `quedan ${left} series`} sin terminar.`, sub: e.name, href: `/e/${e.id}` }); }
  for (const e of mine) if (e.pending) out.push({ key: `p${e.id}`, kind: 'missing', text: `revisar ${e.pending} ${e.pending === 1 ? 'inscripción' : 'inscripciones'}.`, sub: e.name, href: `/e/${e.id}/inscripciones` });
  for (const e of open) if (e.heats.length && e.heats.every(h => h.status === 'done')) {
    out.push({ key: `r${e.id}`, kind: 'missing', text: 'publicar los resultados.', sub: e.name, href: `/e/${e.id}/gestion` });
  }
  for (const e of open) if (!e.heats.length && (!e.starts_on || e.starts_on >= today)) {
    const reg = regState(e), waiting = reg === 'open' || reg === 'soon';
    const left = [!e.starts_on && 'la fecha', !e.categories && 'las categorías', !e.judges && 'los jueces', !e.riders && !waiting && 'los riders'].filter((x): x is string => !!x);
    if (!left.length && waiting) continue; // El sorteo se hace al cerrar la inscripción
    // Abre la pestaña de lo primero que falta
    const tab = !e.starts_on ? 'datos' : !e.categories ? 'categorias' : !e.judges ? 'jueces' : '';
    out.push({ key: `s${e.id}`, kind: 'missing', text: left.length ? `añadir ${list(left)}.` : 'hacer el sorteo.', sub: e.name, href: left.length ? `/e/${e.id}/gestion${tab && `?tab=${tab}`}` : `/e/${e.id}/categorias` });
  }
  const n = repeated(riders).size;
  if (n) out.push({ key: 'dup', kind: 'problem', text: n === 1 ? 'hay un nombre repetido en las fichas.' : `hay ${n} nombres repetidos en las fichas.`, sub: 'Si son la misma persona, une sus fichas', href: '/riders?ver=repetidos' });
  return out;
}

/** Avisos de las pantallas principales: qué pasa ahora con los eventos de esta persona y lo que tiene pendiente. */
export function panelNotices(events: PanelEvent[], riders: { name: string }[], today: string): Notice[] {
  const top = featured(events, today), e = top?.event, jobs = todos(events, riders, today);
  const now: Notice = { key: 'now', kind: 'now', text: 'aún no tienes eventos.' };
  if (e && top.moment === 'live') Object.assign(now, { text: e.role === 'judge' ? 'hay una serie en marcha. Entra a puntuar.' : 'hay una serie en marcha.', sub: e.name, href: `/e/${e.id}/juez` });
  else if (e && top.moment === 'last') now.text = jobs.length ? 'no hay eventos próximos.' : 'no hay eventos próximos ni nada pendiente.';
  else if (e) { const d = e.starts_on ? daysTo(e.starts_on, today) : null; Object.assign(now, { text: d == null ? 'evento en preparación, sin fecha.' : d === 0 ? `el evento es hoy${e.start_time ? ` a las ${e.start_time.slice(0, 5)}` : ''}.` : d === 1 ? 'el evento es mañana.' : `faltan ${d} días para el próximo evento.`, sub: e.name, href: `/e/${e.id}` }); }
  return [now, ...jobs];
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
