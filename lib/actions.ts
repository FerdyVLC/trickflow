'use client';
// Escrituras del cliente. La seguridad la imponen las políticas RLS de Supabase.
import { supabase } from './supabase';
import { PRESETS, heatSizeFor, snakeSeed, tieSolved, type OutStatus, type PresetKey } from './scoring';
import { loadBundle } from './load';
import { EventView, type OfficialRow } from './derive';
import { DEFAULT_POINTS, categoryRank, placeCategory } from './season';
import type { PanelEvent, PanelHeat } from './panel';
import { eventPhase, isOver, leaguePhase, localNow, type Dated, type Phase } from './phase';
import type { EventExtras } from './notices';
import type { PlanItem } from './schedule';
import type { CategoryRow, CircuitEventRow, CircuitRow, EmailRow, EntryStatus, EventRow, HeatRow, InviteRow, RegistrationRow, RegistrationStatus, ResultDbRow, RiderPrivate, RiderRow, Role } from './types';

async function ok<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}

export async function createEvent(input: { name: string; discipline: string; starts_on: string; start_time: string; place: string; max_score: number }) {
  const row = await ok(supabase().from('events').insert(input).select('id').single());
  return (row as { id: string }).id;
}

export async function updateEvent(id: string, patch: Record<string, unknown>) {
  await ok(supabase().from('events').update(patch).eq('id', id));
}

export async function invite(eventId: string, email: string, role: Role, name: string) {
  return ok(supabase().rpc('invite_member', { e: eventId, mail: email, r: role, name })) as Promise<string>;
}
/** Invitados que aún no han creado su cuenta. */
export async function loadInvites(eventId: string) { return ok(supabase().from('event_invites').select('id,event_id,email,role,display_name').eq('event_id', eventId).order('created_at')) as Promise<InviteRow[]>; }
/** Email de cada persona del equipo. Solo devuelve algo al director. */
export async function loadTeamEmails(eventId: string) { return ok(supabase().rpc('team_emails', { e: eventId })) as Promise<{ user_id: string; email: string }[]>; }
export async function removeInvite(id: string) { await ok(supabase().from('event_invites').delete().eq('id', id)); }
/** Envíos de los últimos 30 días, del más nuevo al más antiguo: al equipo o a quien se ha inscrito. */
export async function loadEmails(eventId: string, kinds: ('invite' | 'member' | 'registration' | 'place')[]) {
  return pages<EmailRow>((a, b) => supabase().from('emails').select('to_email,registration_id,created_at,sent_at,failed_at', { count: 'exact' }).eq('event_id', eventId).in('kind', kinds).order('created_at', { ascending: false }).order('id').range(a, b));
}
export async function removeMember(eventId: string, userId: string) {
  await ok(supabase().from('event_members').delete().eq('event_id', eventId).eq('user_id', userId));
}

export async function createCategory(eventId: string, position: number) {
  const p = PRESETS.street;
  const c = await ok(supabase().from('categories').insert({
    event_id: eventId, name: 'Nueva categoría', position, preset: 'street',
    runs: p.runs, tricks: p.tricks, count_runs: p.countRuns, count_tricks: p.countTricks, heat_minutes: 12,
  }).select('id').single()) as { id: string };
  await ok(supabase().from('rounds').insert({ event_id: eventId, category_id: c.id, idx: 0, name: 'Final', heat_size: 10, advance: 0 }));
  return c.id;
}

export interface RoundFormat { runs: number; tricks: number; count_runs: number; count_tricks: number }
export interface CategoryDraft {
  name: string; preset: PresetKey; runs: number; tricks: number; count_runs: number; count_tricks: number; heat_minutes: number; run_seconds: number | null;
  max_run: number | null; max_trick: number | null;
  /** format: el propio de la ronda, o null para usar el de la categoría. */
  rounds: { id?: string; name: string; heat_size: number; advance: number; format: RoundFormat | null }[];
}

export async function saveCategory(v: EventView, cat: CategoryRow, d: CategoryDraft) {
  const sb = supabase();
  await ok(sb.from('categories').update({
    name: d.name, preset: d.preset, runs: d.runs, tricks: d.tricks, count_runs: d.count_runs, count_tricks: d.count_tricks, heat_minutes: d.heat_minutes,
    max_run: d.max_run, max_trick: d.max_trick, run_seconds: d.run_seconds,
  }).eq('id', cat.id));
  // Al ponerle nombre va a su sitio; si solo se corrige, se respeta el orden que haya elegido el director
  if (categoryRank(d.name) !== categoryRank(cat.name)) {
    const cats = v.categories(), ids = placeCategory(cats.map(c => (c.id === cat.id ? { id: c.id, name: d.name } : c)), cat.id);
    if (ids.some((x, i) => x !== cats[i].id)) await moveCategories(ids);
  }
  const existing = v.rounds(cat.id);
  // Reescribe rondas: actualiza por índice, crea las nuevas y borra las que sobran si no tienen series
  for (let i = 0; i < d.rounds.length; i++) {
    const r = d.rounds[i];
    const row: Record<string, unknown> = { event_id: cat.event_id, category_id: cat.id, idx: i, name: r.name, heat_size: r.heat_size, advance: i < d.rounds.length - 1 ? r.advance : 0,
      ...(r.format ?? { runs: null, tricks: null, count_runs: null, count_tricks: null }) };
    const cur = existing.find(x => x.idx === i);
    if (cur) await ok(sb.from('rounds').update(row).eq('id', cur.id));
    else await ok(sb.from('rounds').insert(row));
  }
  for (const r of existing.filter(x => x.idx >= d.rounds.length)) {
    if (v.b.heats.some(h => h.round_id === r.id)) throw new Error(`La ronda ${r.name} ya tiene series: rehaz el sorteo antes de quitarla.`);
    await ok(sb.from('rounds').delete().eq('id', r.id));
  }
}

export async function deleteCategory(id: string) { await ok(supabase().from('categories').delete().eq('id', id)); }
export async function moveCategories(ids: string[]) {
  await Promise.all(ids.map((id, i) => ok(supabase().from('categories').update({ position: i + 1 }).eq('id', id))));
}

export async function addAthletes(v: EventView, cat: CategoryRow, list: { name: string; club?: string }[], division?: string) {
  let seed = Math.max(0, ...v.athletes(cat.id).map(a => a.seed));
  await ok(supabase().from('athletes').insert(list.map(a => ({ event_id: cat.event_id, category_id: cat.id, name: a.name, club: a.club || null, division: division || null, seed: ++seed }))));
}
export async function updateAthlete(id: string, patch: { name: string; club: string | null; division: string | null; entry_round: number }) {
  await ok(supabase().from('athletes').update(patch).eq('id', id));
}
export async function removeAthlete(id: string) { await ok(supabase().from('athletes').delete().eq('id', id)); }
export async function reorderAthletes(ids: string[]) {
  await Promise.all(ids.map((id, i) => ok(supabase().from('athletes').update({ seed: i + 1 }).eq('id', id))));
}

/** Crea las series de una ronda repartiendo en serpiente (mejor primero). */
async function createHeats(cat: CategoryRow, roundId: string, heatSize: number, ordered: string[]) {
  const sb = supabase();
  const groups = snakeSeed(ordered, heatSize);
  for (let i = 0; i < groups.length; i++) {
    const h = await ok(sb.from('heats').insert({ event_id: cat.event_id, category_id: cat.id, round_id: roundId, number: i + 1 }).select('id').single()) as { id: string };
    await ok(sb.from('heat_athletes').insert(groups[i].map((a, k) => ({ heat_id: h.id, athlete_id: a, event_id: cat.event_id, start_order: k + 1 }))));
  }
}

export async function drawFirstRound(v: EventView, cat: CategoryRow, random: boolean) {
  const r0 = v.rounds(cat.id)[0];
  let ids = v.entering(cat.id, 0).map(a => a.id);
  if (random) ids = ids.map(x => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  if (!ids.length) throw new Error('No hay riders que entren en la primera ronda.');
  await createHeats(cat, r0.id, r0.heat_size, ids);
}

/** Genera la ronda siguiente. Si hay empate en el corte, chosen son los empatados que pasan según el director. */
export async function drawNextRound(v: EventView, cat: CategoryRow, chosen: string[] = []) {
  const rounds = v.rounds(cat.id);
  const cur = Math.max(...v.heatRefs(cat.id).map(h => h.roundIdx));
  const next = rounds[cur + 1];
  if (!next) throw new Error('No hay más rondas.');
  const cut = v.cutLine(cat.id, cur, rounds[cur].advance || 1);
  const picked = cut.tied.filter(a => chosen.includes(a));
  if (!tieSolved(cut, picked)) throw new Error('Hay un empate en el corte: elige quién pasa o clasifica a todos los empatados.');
  // Los cabezas de serie que entran en esta ronda se reparten como los mejores
  const direct = v.entering(cat.id, next.idx).map(a => a.id);
  const q = [...direct, ...[...cut.sure, ...picked].filter(a => !direct.includes(a))];
  if (!q.length) throw new Error('No hay clasificados con nota.');
  await createHeats(cat, next.id, heatSizeFor(next.heat_size, direct.length + cut.sure.length + cut.places, q.length), q);
}

// ===== Cambios con el sorteo hecho =====
/** Guarda el orden de salida de una serie; los riders que no estaban, entran. */
export async function setHeatOrder(h: HeatRow, ids: string[]) {
  await ok(supabase().from('heat_athletes').upsert(ids.map((a, i) => ({ heat_id: h.id, athlete_id: a, event_id: h.event_id, start_order: i + 1 }))));
}
/** Saca a un rider de la serie. Sus notas se conservan: si vuelve a entrar, las recupera. */
export async function removeFromHeat(heatId: string, athleteId: string) {
  await ok(supabase().from('heat_athletes').delete().match({ heat_id: heatId, athlete_id: athleteId }));
}
export async function moveToHeat(v: EventView, athleteId: string, from: HeatRow, to: HeatRow) {
  if (v.b.scores.some(s => s.heat_id === from.id && s.athlete_id === athleteId)) throw new Error('Ya tiene notas en esta serie: no se puede mover.');
  const last = Math.max(0, ...v.b.heatAthletes.filter(x => x.heat_id === to.id).map(x => x.start_order));
  await ok(supabase().from('heat_athletes').update({ heat_id: to.id, start_order: last + 1, status: null }).match({ heat_id: from.id, athlete_id: athleteId }));
}
export async function addHeat(v: EventView, like: HeatRow) {
  const number = Math.max(...v.b.heats.filter(h => h.round_id === like.round_id).map(h => h.number)) + 1;
  await ok(supabase().from('heats').insert({ event_id: like.event_id, category_id: like.category_id, round_id: like.round_id, number }));
}
export async function deleteHeat(id: string) { await ok(supabase().from('heats').delete().eq('id', id)); }

export async function saveSchedule(eventId: string, schedule: PlanItem[], tracks: string[]) { await updateEvent(eventId, { schedule, tracks }); }

export async function startClock(heatId: string, athleteId: string, ride: number, sec: number) {
  await ok(supabase().rpc('set_clock', { h: heatId, action: 'start', a: athleteId, r: ride, sec }));
}
export async function setClock(heatId: string, action: 'pause' | 'resume' | 'clear') {
  await ok(supabase().rpc('set_clock', { h: heatId, action }));
}

// ===== Inscripciones =====
export interface RegistrationDraft { name: string; club: string; birth: string; email: string; phone: string; guardian: string; consent: boolean; cats: string[]; answers: Record<string, string>; spanish_id: boolean | null }
/** Si hay que preguntar por el DNI español: la competición o una de sus ligas tiene ranking oficial. */
export async function asksSpanishId(eventId: string) { return ok(supabase().rpc('asks_spanish_id', { e: eventId })) as Promise<boolean>; }
/** Devuelve el código privado con el que se consulta o cancela. */
export async function registerRider(eventId: string, d: RegistrationDraft) { return ok(supabase().rpc('register_rider', { e: eventId, d })) as Promise<string>; }
export async function registrationStatus(token: string) { return ok(supabase().rpc('registration_status', { t: token })) as Promise<RegistrationStatus | null>; }
export async function cancelRegistration(token: string, catId: string) { await ok(supabase().rpc('cancel_registration', { t: token, c: catId })); }
export async function setRegistration(regId: string, catId: string, status: EntryStatus) { await ok(supabase().rpc('set_registration', { reg: regId, c: catId, s: status })); }
export async function setPaid(regId: string, paid: boolean) { await ok(supabase().from('registrations').update({ paid }).eq('id', regId)); }
export async function deleteRegistration(regId: string) { await ok(supabase().from('registrations').delete().eq('id', regId)); }
export async function deleteRegistrations(eventId: string) { await ok(supabase().from('registrations').delete().eq('event_id', eventId)); }
export async function loadRegistrations(eventId: string): Promise<RegistrationRow[]> {
  const all: RegistrationRow[] = [];
  for (;;) {
    const { data, error, count } = await supabase().from('registrations').select('*, entries:registration_entries(category_id,status,athlete_id,n)', { count: 'exact' })
      .eq('event_id', eventId).order('created_at').order('id').range(all.length, all.length + 999);
    if (error) throw new Error(error.message);
    all.push(...((data ?? []) as RegistrationRow[]));
    if (!data?.length || all.length >= (count ?? 0)) return all;
  }
}
export async function saveRegistrationRules(eventId: string, patch: Partial<EventRow>, cats: { id: string; min_age: number | null; max_age: number | null; capacity: number | null }[]) {
  for (const { id, ...rules } of cats) await ok(supabase().from('categories').update(rules).eq('id', id));
  await updateEvent(eventId, patch);
}

// ===== Temporada =====
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null; count: number | null }>;
/** Supabase limita las filas por petición: pide páginas hasta tenerlas todas. */
async function pages<T>(q: (from: number, to: number) => unknown): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const { data, error, count } = await (q(all.length, all.length + 999) as Page<T>);
    if (error) throw new Error(error.message);
    all.push(...(data ?? []));
    if (!data?.length || all.length >= (count ?? 0)) return all;
  }
}
const RESULT = '*, athlete:athletes(rider_id,name,club)';
export const loadResults = (eventIds: string[]) => (eventIds.length ? pages<ResultDbRow>((a, b) => supabase().from('results').select(RESULT, { count: 'exact' }).in('event_id', eventIds).order('category_id').order('athlete_id').range(a, b)) : Promise.resolve([]));
export async function publishResults(eventId: string, rows: OfficialRow[]) { await ok(supabase().rpc('publish_results', { e: eventId, d: rows })); }

/** En qué momento está cada evento. Solo mira las series de los que no han terminado. */
export async function loadPhases(events: Dated[]): Promise<Map<string, Phase>> {
  const now = localNow(), open = [...new Set(events.filter(e => !isOver(e, now)).map(e => e.id))];
  const heats = open.length ? await pages<Pick<HeatRow, 'event_id' | 'status'>>((a, b) => supabase().from('heats').select('event_id,status', { count: 'exact' }).in('event_id', open).order('id').range(a, b)) : [];
  return new Map(events.map(e => [e.id, eventPhase(e, heats.filter(h => h.event_id === e.id).map(h => h.status), now)]));
}
export type PublicEvent = EventRow & { phase: Phase };
/** Eventos que puede ver cualquiera, del más reciente al más antiguo. */
export async function loadPublicEvents(): Promise<PublicEvent[]> {
  const list = await ok(supabase().from('events').select('*').eq('published', true).order('starts_on', { ascending: false }).limit(100)) as EventRow[];
  const phases = await loadPhases(list);
  return list.map(e => ({ ...e, phase: phases.get(e.id)! }));
}
export type LeagueRow = CircuitRow & { phase: Phase; done: number; total: number };
/** Las ligas públicas y, con cuenta, también las propias. */
export async function loadLeagues(): Promise<LeagueRow[]> {
  const rows = await ok(supabase().from('circuits').select('*,circuit_events(event:events(id,starts_on,start_time,schedule,results_at,imported))').order('created_at', { ascending: false })) as unknown as (CircuitRow & { circuit_events: { event: Dated | null }[] })[];
  const phases = await loadPhases(rows.flatMap(c => c.circuit_events.flatMap(x => x.event ?? [])));
  return rows.map(({ circuit_events, ...c }) => {
    const l = circuit_events.map(x => (x.event ? phases.get(x.event.id)! : null));
    return { ...c, phase: leaguePhase(l), done: l.filter(p => p === 'done').length, total: l.filter(Boolean).length };
  });
}
export async function loadCircuit(id: string) {
  const [circuit, events] = await Promise.all([
    ok(supabase().from('circuits').select('*').eq('id', id).maybeSingle()) as Promise<CircuitRow | null>,
    ok(supabase().from('circuit_events').select('*, event:events(id,name,starts_on,start_time,schedule,results_at,imported,published)').eq('circuit_id', id)) as unknown as Promise<CircuitEventRow[]>,
  ]);
  if (!circuit) throw new Error('Liga no encontrada');
  events.sort((a, b) => (a.event?.starts_on ?? '9').localeCompare(b.event?.starts_on ?? '9'));
  const ids = events.map(e => e.event_id);
  const [results, spanish, started, phases] = await Promise.all([loadResults(ids),
    circuit.two_rankings ? ok(supabase().rpc('official_riders', { c: id })) as Promise<string[]> : [],
    ids.length ? pages<{ event_id: string; category_id: string }>((a, b) => supabase().from('heats').select('event_id,category_id', { count: 'exact' }).in('event_id', ids).in('status', ['live', 'done']).order('id').range(a, b)) : [],
    loadPhases(events.flatMap(e => e.event ?? []))]);
  // Competiciones con alguna categoría empezada que aún no tiene resultado oficial
  const official = new Set(results.map(r => r.category_id));
  return { circuit, events, results, phase: leaguePhase(events.map(e => (e.event ? phases.get(e.event_id)! : null))), spanish: new Set(spanish), open: [...new Set(started.filter(h => !official.has(h.category_id)).map(h => h.event_id))] };
}
/** Cómo van ahora mismo las competiciones sin resultado oficial. */
export async function loadProvisional(d: { open: string[]; results: ResultDbRow[] }): Promise<ResultDbRow[]> {
  const official = new Set(d.results.map(r => r.category_id));
  return (await Promise.all(d.open.map(id => loadBundle(supabase(), id)))).flatMap(b => (b ? new EventView(b).provisional(official) : []));
}
export async function createCircuit(name: string) { return (await ok(supabase().from('circuits').insert({ name, points: DEFAULT_POINTS }).select('id').single()) as { id: string }).id; }
/** Guarda los ajustes y deja en la liga solo los eventos de la lista. */
export async function saveCircuit(id: string, patch: Partial<CircuitRow>, before: string[], events: { event_id: string; weight: number }[]) {
  await ok(supabase().from('circuits').update(patch).eq('id', id));
  const gone = before.filter(x => !events.some(e => e.event_id === x));
  if (events.length) await ok(supabase().from('circuit_events').upsert(events.map(e => ({ circuit_id: id, ...e }))));
  if (gone.length) await ok(supabase().from('circuit_events').delete().eq('circuit_id', id).in('event_id', gone));
}
/** Ligas de un organizador, con lo que hace falta para saber si un evento está en ellas. */
export async function loadLeaguesOf(userId: string, eventId: string) {
  const list = await ok(supabase().from('circuits').select('id,name,circuit_events(event_id)').eq('owner_id', userId).eq('circuit_events.event_id', eventId).order('created_at', { ascending: false })) as unknown as { id: string; name: string; circuit_events: unknown[] }[];
  return list.map(c => ({ id: c.id, name: c.name, on: c.circuit_events.length > 0 }));
}
export async function setInLeague(circuitId: string, eventId: string, on: boolean) {
  const t = supabase().from('circuit_events');
  await ok(on ? t.insert({ circuit_id: circuitId, event_id: eventId }) : t.delete().match({ circuit_id: circuitId, event_id: eventId }));
}
/** Fichas que compiten en los eventos de la liga, con el número de eventos de cada una. */
export async function loadCompeting(eventIds: string[]) {
  const rows = eventIds.length ? await pages<{ event_id: string; rider: Pick<RiderRow, 'id' | 'name' | 'club'> | null }>((a, b) => supabase().from('athletes').select('event_id, rider:riders(id,name,club)', { count: 'exact' }).in('event_id', eventIds).order('id').range(a, b)) : [];
  const m = new Map<string, { id: string; name: string; club: string | null; events: Set<string> }>();
  for (const { event_id, rider } of rows) if (rider) { if (!m.has(rider.id)) m.set(rider.id, { ...rider, events: new Set() }); m.get(rider.id)!.events.add(event_id); }
  return [...m.values()].map(r => ({ ...r, events: r.events.size }));
}
export async function deleteCircuit(id: string) { await ok(supabase().from('circuits').delete().eq('id', id)); }
export async function loadMyEvents(userId: string) {
  return ok(supabase().from('events').select('id,name,starts_on,start_time,schedule,results_at,imported,published').eq('owner_id', userId).order('starts_on')) as unknown as Promise<NonNullable<CircuitEventRow['event']>[]>;
}

export const loadMyRiders = (userId: string) => pages<RiderRow>((a, b) => supabase().from('riders').select('id,owner_id,name,club', { count: 'exact' }).eq('owner_id', userId).order('name').order('id').range(a, b));
export interface RiderStats extends RiderRow { events: number; podiums: number }
/** Tus fichas con lo que ha hecho cada una. */
export async function loadRiderStats(userId: string): Promise<RiderStats[]> {
  const rows = await pages<RiderRow & { athletes: { event_id: string; results: { position: number | null }[] }[] }>((a, b) => supabase().from('riders')
    .select('id,owner_id,name,club,athletes(event_id,results(position))', { count: 'exact' }).eq('owner_id', userId).order('name').order('id').range(a, b));
  return rows.map(({ athletes, ...r }) => ({ ...r, events: new Set(athletes.map(a => a.event_id)).size, podiums: athletes.flatMap(a => a.results).filter(x => x.position != null && x.position <= 3).length }));
}

// ===== Panel =====
/** Eventos en los que esta persona es director o juez. Los públicos de otras organizaciones no entran. */
export async function loadTeamEvents(userId: string): Promise<PanelEvent[]> {
  const roles = new Map((await ok(supabase().from('event_members').select('event_id,role').eq('user_id', userId)) as { event_id: string; role: Role }[]).map(m => [m.event_id, m.role]));
  const count = (l: { count: number }[]) => l[0]?.count ?? 0;
  type Raw = EventRow & { categories: { count: number }[]; athletes: { count: number }[]; event_members: { role: Role }[] };
  const rows = await pages<Raw>((a, b) => {
    const q = supabase().from('events').select('*,categories(count),athletes(count),event_members(role)', { count: 'exact' });
    return (roles.size ? q.or(`owner_id.eq.${userId},id.in.(${[...roles.keys()].join(',')})`) : q.eq('owner_id', userId)).order('starts_on', { ascending: false }).order('id').range(a, b);
  });
  // Las series y las inscripciones solo hacen falta en lo que aún no está cerrado
  const open = rows.filter(e => !e.results_at && !e.imported).map(e => e.id);
  const [heats, pending] = open.length ? await Promise.all([
    pages<PanelHeat>((a, b) => supabase().from('heats').select('event_id,status,number,category:categories!heats_category_id_fkey(name),round:rounds!heats_round_id_fkey(name)', { count: 'exact' }).in('event_id', open).order('number').order('id').range(a, b)),
    pages<{ event_id: string }>((a, b) => supabase().from('registration_entries').select('event_id', { count: 'exact' }).in('event_id', open).eq('status', 'pending').order('n').range(a, b)),
  ]) : [[], []];
  return rows.map(({ categories, athletes, event_members, ...e }) => ({
    ...e, role: e.owner_id === userId ? 'director' : roles.get(e.id)!, categories: count(categories), riders: count(athletes), judges: event_members.filter(m => m.role !== 'director').length,
    heats: heats.filter(h => h.event_id === e.id), pending: pending.filter(p => p.event_id === e.id).length,
  }));
}
export async function loadMyCircuits(userId: string) {
  return ok(supabase().from('circuits').select('*').eq('owner_id', userId).order('created_at', { ascending: false })) as Promise<CircuitRow[]>;
}

export interface Participation { id: string; event_id: string; name: string; club: string | null; division: string | null; category: { name: string } | null; event: { id: string; name: string; starts_on: string | null; place: string | null } | null; results: Pick<ResultDbRow, 'label' | 'position' | 'total' | 'out' | 'tied'>[] }
export async function loadRider(id: string) {
  const [rider, entries] = await Promise.all([
    ok(supabase().from('riders').select('id,owner_id,name,club').eq('id', id).maybeSingle()) as Promise<RiderRow | null>,
    ok(supabase().from('athletes').select('id,event_id,name,club,division,category:categories!athletes_category_id_fkey(name),event:events!athletes_event_id_fkey(id,name,starts_on,place),results(label,position,total,out,tied)').eq('rider_id', id)) as unknown as Promise<Participation[]>,
  ]);
  if (!rider) throw new Error('Rider no encontrado');
  return { rider, entries: entries.sort((a, b) => (b.event?.starts_on ?? '').localeCompare(a.event?.starts_on ?? '')) };
}
export async function saveRider(id: string, patch: { name: string; club: string | null }) { await ok(supabase().from('riders').update(patch).eq('id', id)); }
/** Solo devuelve algo a quien tiene la ficha. */
export async function loadRiderPrivate(id: string) { return ok(supabase().from('rider_private').select('birth,license,federation,spanish_id').eq('rider_id', id).maybeSingle()) as Promise<RiderPrivate | null>; }
export async function saveRiderPrivate(id: string, d: RiderPrivate) { await ok(supabase().from('rider_private').upsert({ rider_id: id, ...d })); }
/** Fichas que compiten en estos eventos y si tienen DNI español (null = sin indicar). Solo se lee en las propias. */
export async function loadSpanishIds(eventIds: string[]) {
  type Row = { rider: (Pick<RiderRow, 'id' | 'name' | 'club'> & { rider_private: Pick<RiderPrivate, 'spanish_id'> | null }) | null };
  const rows = eventIds.length ? await pages<Row>((a, b) => supabase().from('athletes').select('rider:riders(id,name,club,rider_private(spanish_id))', { count: 'exact' }).in('event_id', eventIds).order('id').range(a, b)) : [];
  return [...new Map(rows.flatMap(({ rider: r }) => (r ? [[r.id, { id: r.id, name: r.name, club: r.club, spanish: r.rider_private?.spanish_id ?? null }] as const] : []))).values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
}
export async function setSpanishId(riderIds: string[], spanish_id: boolean | null) {
  if (riderIds.length) await ok(supabase().from('rider_private').upsert(riderIds.map(rider_id => ({ rider_id, spanish_id }))));
}
export async function setLeagueTwoRankings(id: string, two_rankings: boolean) { await ok(supabase().from('circuits').update({ two_rankings }).eq('id', id)); }
export async function mergeRiders(keep: string, gone: string) { await ok(supabase().rpc('merge_riders', { keep, gone })); }
export async function splitRider(athleteId: string) { return ok(supabase().rpc('split_rider', { a: athleteId })) as Promise<string>; }

export async function clearDraw(catId: string) { await ok(supabase().from('heats').delete().eq('category_id', catId)); }

export async function setHeatStatus(id: string, status: 'scheduled' | 'live' | 'done') {
  const patch: Record<string, unknown> = { status };
  if (status === 'live') { patch.ended_at = null; }
  if (status === 'done') { patch.ended_at = new Date().toISOString(); patch.clock = null; }
  const sb = supabase();
  if (status === 'live') {
    const { data } = await sb.from('heats').select('started_at').eq('id', id).single();
    if (!data?.started_at) patch.started_at = new Date().toISOString();
  }
  await ok(sb.from('heats').update(patch).eq('id', id));
}

export async function submitScore(eventId: string, heatId: string, athleteId: string, ride: number, value: number, judgeId: string) {
  await ok(supabase().from('scores').upsert({ event_id: eventId, heat_id: heatId, athlete_id: athleteId, ride, value, judge_id: judgeId }));
}
export async function deleteScore(heatId: string, athleteId: string, ride: number, judgeId: string) {
  await ok(supabase().from('scores').delete().match({ heat_id: heatId, athlete_id: athleteId, ride, judge_id: judgeId }));
}

export async function setRideStatus(eventId: string, heatId: string, athleteId: string, ride: number, patch: { approved?: boolean; dns?: boolean }) {
  const sb = supabase();
  const { data } = await sb.from('ride_status').select('approved,dns').match({ heat_id: heatId, athlete_id: athleteId, ride }).maybeSingle();
  await ok(sb.from('ride_status').upsert({ event_id: eventId, heat_id: heatId, athlete_id: athleteId, ride, approved: data?.approved ?? false, dns: data?.dns ?? false, ...patch }));
}

export async function setRiderStatus(heatId: string, athleteId: string, status: OutStatus | null) {
  await ok(supabase().rpc('set_rider_status', { h: heatId, a: athleteId, s: status }));
}

export async function deleteEvent(id: string) { await ok(supabase().from('events').delete().eq('id', id)); }

// ===== Avisos =====
/** Inscripciones por revisar, invitados sin registrar, riders sin marcar y resultados publicados. Solo para el director. */
export async function loadEventExtras(ev: EventRow, owner: boolean): Promise<EventExtras> {
  const count = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => { const { count: c, error } = await q; if (error) throw new Error(error.message); return c ?? 0; };
  const [pending, invited, marks, results] = await Promise.all([
    count(supabase().from('registration_entries').select('n', { count: 'exact', head: true }).eq('event_id', ev.id).eq('status', 'pending')),
    count(supabase().from('event_invites').select('id', { count: 'exact', head: true }).eq('event_id', ev.id).eq('role', 'judge')),
    ev.two_rankings && owner ? loadSpanishIds([ev.id]) : [],
    ev.results_at ? loadResults([ev.id]) : null,
  ]);
  return { pending, invited, unmarked: marks.filter(r => r.spanish == null).length, results };
}
