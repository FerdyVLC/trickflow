'use client';
// Escrituras del cliente. La seguridad la imponen las políticas RLS de Supabase.
import { supabase } from './supabase';
import { PRESETS, heatSizeFor, snakeSeed, tieSolved, type OutStatus, type PresetKey } from './scoring';
import type { EventView } from './derive';
import type { CategoryRow, Role } from './types';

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
  name: string; preset: PresetKey; runs: number; tricks: number; count_runs: number; count_tricks: number; heat_minutes: number;
  max_run: number | null; max_trick: number | null;
  /** format: el propio de la ronda, o null para usar el de la categoría. */
  rounds: { id?: string; name: string; heat_size: number; advance: number; format: RoundFormat | null }[];
}

export async function saveCategory(v: EventView, cat: CategoryRow, d: CategoryDraft) {
  const sb = supabase();
  await ok(sb.from('categories').update({
    name: d.name, preset: d.preset, runs: d.runs, tricks: d.tricks, count_runs: d.count_runs, count_tricks: d.count_tricks, heat_minutes: d.heat_minutes,
    max_run: d.max_run, max_trick: d.max_trick,
  }).eq('id', cat.id));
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

export async function addAthletes(v: EventView, cat: CategoryRow, list: { name: string; club?: string }[]) {
  let seed = Math.max(0, ...v.athletes(cat.id).map(a => a.seed));
  await ok(supabase().from('athletes').insert(list.map(a => ({ event_id: cat.event_id, category_id: cat.id, name: a.name, club: a.club || null, seed: ++seed }))));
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
  let ids = v.athletes(cat.id).map(a => a.id);
  if (random) ids = ids.map(x => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  if (!ids.length) throw new Error('No hay riders.');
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
  const q = [...cut.sure, ...picked];
  if (!q.length) throw new Error('No hay clasificados con nota.');
  await createHeats(cat, next.id, heatSizeFor(next.heat_size, cut.sure.length + cut.places, q.length), q);
}

export async function clearDraw(catId: string) { await ok(supabase().from('heats').delete().eq('category_id', catId)); }

export async function setHeatStatus(id: string, status: 'scheduled' | 'live' | 'done') {
  const patch: Record<string, unknown> = { status };
  if (status === 'live') { patch.ended_at = null; }
  if (status === 'done') patch.ended_at = new Date().toISOString();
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
