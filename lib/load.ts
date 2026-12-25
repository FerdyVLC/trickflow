import type { SupabaseClient } from '@supabase/supabase-js';
import type { EventBundle, EventRow } from './types';

export const TABLES = {
  members: 'event_members', categories: 'categories', rounds: 'rounds', athletes: 'athletes', heats: 'heats',
  heatAthletes: 'heat_athletes', scores: 'scores', rideStatus: 'ride_status',
} as const;
export type Key = keyof typeof TABLES;
// Orden estable para leer por páginas (clave primaria de cada tabla)
const ORDER: Record<Key, string[]> = {
  members: ['user_id'], categories: ['id'], rounds: ['id'], athletes: ['id'], heats: ['id'],
  heatAthletes: ['heat_id', 'athlete_id'], scores: ['heat_id', 'athlete_id', 'ride', 'judge_id'], rideStatus: ['heat_id', 'athlete_id', 'ride'],
};

/** Lee una tabla entera de un evento. Supabase limita las filas por petición (1000 por defecto): se piden páginas hasta tenerlas todas. */
export async function loadRows(sb: SupabaseClient, k: Key, eventId: string, columns = '*'): Promise<unknown[]> {
  const all: unknown[] = [];
  for (;;) {
    let q = sb.from(TABLES[k]).select(columns, { count: 'exact' }).eq('event_id', eventId);
    for (const col of ORDER[k]) q = q.order(col);
    const { data, error, count } = await q.range(all.length, all.length + 999);
    if (error) throw error;
    all.push(...(data ?? []));
    if (!data?.length || all.length >= (count ?? 0)) return all;
  }
}

/** Resultado publicado de un evento trasladado, que no tiene series de las que calcularlo. */
export async function loadImported(sb: SupabaseClient, event: Pick<EventRow, 'id' | 'imported'>): Promise<EventBundle['imported']> {
  if (!event.imported) return undefined;
  const { data, error } = await sb.from('results').select('event_id,category_id,athlete_id,label,position,total,out,tied,detail').eq('event_id', event.id).order('category_id').order('athlete_id').limit(1000);
  if (error) throw error;
  return data as EventBundle['imported'];
}

/** Riders que puntúan en el ranking oficial. La base de datos solo lo dice en los eventos que lo tienen. */
export async function loadOfficial(sb: SupabaseClient, event: Pick<EventRow, 'id' | 'two_rankings'>): Promise<EventBundle['official']> {
  if (!event.two_rankings) return undefined;
  const { data, error } = await sb.rpc('official_athletes', { e: event.id });
  if (error) throw error;
  return data as string[];
}

/** Todo el evento, o null si no existe o no se puede ver. */
export async function loadBundle(sb: SupabaseClient, eventId: string): Promise<EventBundle | null> {
  const { data: event, error } = await sb.from('events').select('*').eq('id', eventId).maybeSingle();
  if (error) throw error;
  if (!event) return null;
  const keys = Object.keys(TABLES) as Key[];
  const [imported, official, ...vals] = await Promise.all([loadImported(sb, event), loadOfficial(sb, event), ...keys.map(k => loadRows(sb, k, eventId))]);
  return { event, imported, official, ...Object.fromEntries(keys.map((k, i) => [k, vals[i]])) } as unknown as EventBundle;
}
