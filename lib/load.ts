// Lectura completa de un evento, en el navegador o en el servidor.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { EventBundle } from './types';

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

export async function loadRows(sb: SupabaseClient, k: Key, eventId: string, columns = '*') {
  // Supabase limita las filas por petición (1000 por defecto): se piden páginas hasta tenerlas todas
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

/** Todo el evento, o null si no existe o no se puede ver. */
export async function loadBundle(sb: SupabaseClient, eventId: string): Promise<EventBundle | null> {
  const { data: event, error } = await sb.from('events').select('*').eq('id', eventId).maybeSingle();
  if (error) throw error;
  if (!event) return null;
  const keys = Object.keys(TABLES) as Key[];
  const vals = await Promise.all(keys.map(k => loadRows(sb, k, eventId)));
  return { event, ...Object.fromEntries(keys.map((k, i) => [k, vals[i]])) } as unknown as EventBundle;
}
