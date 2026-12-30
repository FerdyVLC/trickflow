// Avisos de arriba: qué sucede, qué falta y qué problema hay. Sin dependencias de red, para poder probarlo.
import { hm, type EventView } from './derive';
import { daysTo } from './panel';
import { lastDay } from './phase';
import { regState, when } from './registration';
import { rideLabels, rideValue, tieSolved } from './scoring';
import type { HeatRow, ResultDbRow } from './types';

export type NoticeKind = 'now' | 'missing' | 'problem';
export interface Notice { key: string; kind: NoticeKind; text: string; sub?: string; href?: string; onClick?: () => void }
/** Lo que no viene con el evento y solo puede leer su director. */
export interface EventExtras { pending: number; invited: number; unmarked: number; results: ResultDbRow[] | null }

const ORDER: Record<NoticeKind, number> = { now: 0, problem: 1, missing: 2 };
export const byKind = (l: Notice[]) => [...l].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
export const names = (l: string[]) => (l.length > 3 ? `${l.slice(0, 3).join(', ')} y ${l.length - 3} más` : l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0] ?? '');
const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;

/** Lo publicado ya no coincide con el resultado de ahora. */
export function resultsStale(saved: ResultDbRow[], rows: ReturnType<EventView['official']>): boolean {
  const sign = (l: Pick<ResultDbRow, 'athlete_id' | 'label' | 'position' | 'total' | 'out' | 'tied'>[]) =>
    JSON.stringify(l.map(r => [r.athlete_id, r.label, r.position, Number(r.total).toFixed(2), r.out, r.tied]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  return sign(saved) !== sign(rows);
}

/** Notas que un juez aún no ha enviado en una serie. */
export function leftToScore(v: EventView, h: HeatRow, judgeId: string): number {
  const outs = v.outs(h.id);
  return v.heatAthletes(h.id).filter(a => !outs[a]).flatMap(a => rideLabels(v.heatFormat(h)).filter(l => !v.idx.rideStatus(h.id, a, l.i)?.dns && v.idx.score(h.id, a, l.i, judgeId) == null)).length;
}

/** Qué está pasando en el evento, en una frase. Siempre hay una. */
function status(v: EventView, now: number): Notice {
  const ev = v.b.event, base = `/e/${ev.id}`, say = (text: string, href?: string): Notice => ({ key: 'now', kind: 'now', text, href });
  if (v.imported) return say('competición terminada, con los resultados que se publicaron en la otra aplicación.');
  const sch = v.schedule(), live = sch.filter(x => x.heat.status === 'live'), next = sch.find(x => x.heat.status === 'scheduled');
  const name = (x: (typeof sch)[number]) => `${x.category.name}, ${v.heatName(x.heat)}`;
  if (live.length) return say(`en marcha ${names(live.map(name))}.`, `${base}/s/${live[0].heat.id}`);
  const cats = v.categories(), over = cats.length > 0 && cats.every(c => v.finished(c.id));
  if (over) return say(ev.results_at ? 'evento terminado, con los resultados publicados.' : 'todas las series han terminado.');
  if (v.b.heats.some(h => h.status === 'done')) return say(next ? `ninguna serie en marcha. La siguiente es ${name(next)}, prevista a las ${hm(next.start)}.` : 'ninguna serie en marcha ni preparada.', next && `${base}/s/${next.heat.id}`);
  const reg = regState(ev, now);
  const open = reg === 'open' ? ` Inscripción abierta${ev.reg_closes_at ? ` hasta el ${when(ev.reg_closes_at)}` : ''}.` : reg === 'soon' ? ` La inscripción se abre el ${when(ev.reg_opens_at!)}.` : '';
  if (!ev.starts_on) return say(`evento en preparación, sin fecha.${open}`);
  const days = daysTo(ev.starts_on, new Date(now).toLocaleDateString('sv')), at = ev.start_time ? ` a las ${ev.start_time.slice(0, 5)}` : '';
  if (days > 1) return say(`faltan ${days} días para el evento.${open}`);
  if (days >= 0) return say(`el evento es ${days ? 'mañana' : 'hoy'}${at}.${open}`);
  return say('la fecha del evento ya ha pasado.');
}

/**
 * Avisos de un evento para quien lo mira: el director ve todo lo pendiente, el juez principal lo que afecta a las notas
 * y cada juez lo que le queda por puntuar. El primero siempre dice qué está pasando.
 */
export function eventNotices(v: EventView, userId: string | undefined, extras: EventExtras | null = null, now = Date.now()): Notice[] {
  const ev = v.b.event, base = `/e/${ev.id}`, role = v.roleOf(userId), out: Notice[] = [status(v, now)];
  const add = (kind: NoticeKind, key: string, text: string, path?: string) => { out.push({ key, kind, text, href: path === undefined ? undefined : base + path }); };
  if (!role || v.imported) return out;
  const live = v.b.heats.filter(h => h.status === 'live');
  const label = (h: HeatRow) => `${v.category(h.category_id)?.name}, ${v.heatName(h)}`;

  if (role === 'judge') {
    for (const h of live) { const left = leftToScore(v, h, userId!); if (left) add('missing', `j${h.id}`, `enviar ${n(left, 'nota', 'notas')} de ${label(h)}.`, '/juez'); }
    return out;
  }

  const director = role === 'director', cats = v.categories(), panel = v.panel, need = ev.panel_size ?? 0;
  const open = !ev.results_at, reg = regState(ev, now), waiting = reg === 'open' || reg === 'soon';
  const today = new Date(now).toLocaleDateString('sv');
  const unfinished = cats.filter(c => !v.finished(c.id));

  // Notas: afectan al resultado, las ven el director y el juez principal
  if (panel.length && need > panel.length) add('problem', 'panel', `hacen falta ${need} jueces para que una nota cuente y en el panel solo hay ${panel.length}. Ninguna nota cuenta.`, director ? '/gestion?tab=datos' : undefined);
  const approve: HeatRow[] = []; let toApprove = 0;
  for (const h of v.b.heats.filter(x => x.status !== 'scheduled')) {
    const outs = v.outs(h.id), aths = v.heatAthletes(h.id).filter(a => !outs[a]);
    const rides = aths.flatMap(a => rideLabels(v.heatFormat(h)).map(l => ({ st: v.idx.rideStatus(h.id, a, l.i), rv: rideValue(v.rules, v.idx, h.id, a, l.i) })));
    if (ev.require_approval) { const k = rides.filter(x => x.rv?.complete && !x.rv.dns && !x.st?.approved).length; if (k) { approve.push(h); toApprove += k; } }
    if (h.status !== 'done' || !open) continue;
    if (aths.length && rides.every(x => !x.rv)) add('problem', `e${h.id}`, `${label(h)} ha terminado sin ninguna nota.`, `/juez?serie=${h.id}`);
    else if (need <= panel.length) {
      const bad = rides.filter(x => x.rv && !x.rv.complete);
      const who = panel.filter((_, i) => bad.some(x => x.rv!.judgeScores[i] === null)).map(j => j.display_name || 'un juez');
      if (bad.length) add('problem', `i${h.id}`, `${label(h)} ha terminado y ${n(bad.length, 'nota no cuenta', 'notas no cuentan')} porque falta puntuar a ${names(who)}.`, `/juez?serie=${h.id}`);
    }
  }
  if (toApprove) add('missing', 'approve', `aprobar ${n(toApprove, 'nota', 'notas')} de ${names(approve.map(label))}. Hasta entonces no ${toApprove === 1 ? 'cuenta ni la' : 'cuentan ni las'} ve el público.`, `/juez?serie=${approve[0].id}`);

  if (open && cats.length && !panel.length) {
    const inv = extras?.invited ?? 0;
    add('missing', 'judges', inv ? `que entren los jueces. ${n(inv, 'persona invitada aún no se ha', 'personas invitadas aún no se han')} registrado.` : director ? 'invitar a los jueces.' : 'que el director invite a los jueces.', director ? '/gestion?tab=jueces' : undefined);
  }
  const late = unfinished.length ? v.agenda().find(b => b.late && !(b.heats.length && b.heats.every(x => v.b.heats.find(h => h.id === x.id)?.status === 'done'))) : undefined;
  if (late) {
    const r = v.b.rounds.find(x => x.id === late.round);
    add('problem', 'late', `${r ? `${v.category(r.category_id)?.name}, ${r.name}` : late.title} no llega a las ${late.at}: lo anterior termina después.`, '/cronograma');
  }
  if (!director) return byKind(out);

  // Preparación
  const last = lastDay(ev);
  if (open && last && last < today && unfinished.length) {
    const left = v.b.heats.filter(h => h.status !== 'done').length;
    add('problem', 'past', left ? `la fecha ya ha pasado y ${left === 1 ? 'queda 1 serie' : `quedan ${left} series`} sin terminar.` : 'la fecha ya ha pasado y el evento no está terminado. Si se ha aplazado, cambia la fecha.', left ? '/cronograma' : '/gestion?tab=datos');
  }
  if (live.length && !ev.published) add('problem', 'private', 'el público no puede ver el directo porque el evento es privado.', '/gestion?tab=datos');
  if (open && extras?.pending) add('missing', 'pending', `revisar ${n(extras.pending, 'inscripción', 'inscripciones')}.`, '/inscripciones');
  if (open && !ev.starts_on) add('missing', 'date', 'poner la fecha del evento.', '/gestion?tab=datos');
  if (open && !cats.length) add('missing', 'cats', 'crear las categorías.', '/gestion?tab=categorias');
  const cat = (l: typeof cats, tab: string) => (l.length === 1 ? `/c/${l[0].id}?tab=${tab}` : '/categorias');
  if (open && !waiting) {
    const empty = cats.filter(c => !v.athletes(c.id).length);
    if (empty.length) add('missing', 'riders', empty.length === cats.length ? 'apuntar a los riders o abrir la inscripción.' : `apuntar riders en ${names(empty.map(c => c.name))}.`, cat(empty, 'riders'));
    const undrawn = cats.filter(c => v.athletes(c.id).length && !v.heats(c.id).length);
    if (undrawn.length) add('missing', 'draw', `hacer el sorteo de ${names(undrawn.map(c => c.name))}.`, cat(undrawn, 'sorteo'));
  }
  if (open) for (const c of unfinished) {
    const hs = v.heats(c.id);
    if (!hs.length) continue;
    const maxR = Math.max(...hs.map(h => v.roundIdx(h))), rounds = v.rounds(c.id), next = rounds[maxR + 1];
    // Apuntados después del sorteo: si nadie los mete en una serie, no compiten
    const inside = new Set(hs.flatMap(h => v.heatAthletes(h.id)));
    const outside = rounds.slice(0, maxR + 1).flatMap(r => v.entering(c.id, r.idx)).filter(a => !inside.has(a.id));
    if (outside.length) add('problem', `o${c.id}`, `${names(outside.map(a => a.name))} no ${outside.length === 1 ? 'está' : 'están'} en ninguna serie de ${c.name}.`, `/c/${c.id}?tab=sorteo`);
    if (next && hs.every(h => h.status === 'done')) {
      const cut = v.cutLine(c.id, maxR, rounds[maxR].advance || 1);
      if (tieSolved(cut, [])) add('missing', `n${c.id}`, `generar la ronda ${next.name} de ${c.name}.`, `/c/${c.id}?tab=sorteo`);
      else add('problem', `t${c.id}`, `hay un empate en el corte de ${c.name}. Elige quién pasa a ${next.name}.`, `/c/${c.id}?tab=sorteo`);
    }
  }
  if (open && cats.length && !unfinished.length) add('missing', 'publish', 'publicar los resultados.', '/gestion');
  if (!open && extras?.results && resultsStale(extras.results, v.official())) add('missing', 'stale', 'publicar otra vez los resultados, porque han cambiado.', '/gestion');
  if (ev.two_rankings && extras?.unmarked) add('missing', 'dni', `marcar si ${n(extras.unmarked, 'rider tiene', 'riders tienen')} DNI español. Sin marcar no ${extras.unmarked === 1 ? 'sale' : 'salen'} en el ranking oficial.`, '/gestion?tab=ranking');
  return byKind(out);
}
