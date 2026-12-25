// Solo servidor: lo que ve el público de un evento, leído sin sesión (las políticas de la base de datos dejan fuera los eventos
// privados, las inscripciones y las notas sin aprobar).
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { loadImported, loadOfficial, loadRows, type Key } from './load';
import type { EventBundle, EventRow, MemberRow, ScoreDbRow } from './types';

const EVENT = 'id,name,discipline,starts_on,start_time,place,max_score,drop_high_low,require_approval,hide_names,changeover_min,panel_size,published,schedule,tracks,reg_open,reg_opens_at,reg_closes_at,results_at,imported,two_rankings';
const COLUMNS: Record<Key, string> = {
  members: 'event_id,user_id,role,display_name',
  categories: 'id,event_id,name,position,preset,runs,tricks,count_runs,count_tricks,heat_minutes,max_run,max_trick,run_seconds',
  rounds: 'id,event_id,category_id,idx,name,heat_size,advance,runs,tricks,count_runs,count_tricks',
  athletes: 'id,event_id,category_id,name,club,seed,division,entry_round',
  heats: 'id,event_id,category_id,round_id,number,status,started_at,ended_at,clock',
  heatAthletes: 'heat_id,athlete_id,event_id,start_order,status',
  scores: 'heat_id,athlete_id,ride,judge_id,event_id,value',
  rideStatus: 'heat_id,athlete_id,ride,event_id,approved,dns',
};

const isId = (s: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
const anon = () => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function publicEvent(id: string, columns: string) {
  if (!isId(id)) return null;
  const { data, error } = await anon().from('events').select(columns).eq('id', id).eq('published', true).maybeSingle();
  if (error) throw error;
  return data as unknown as EventRow | null;
}

/** Datos para la vista previa del enlace. */
export const eventCard = (id: string) => publicEvent(id, 'name,discipline,starts_on,place');

/** Cambia las cuentas de los jueces por un número: el público ve las notas de cada uno, no quién las pone. */
export function hideJudges(members: MemberRow[], scores: ScoreDbRow[]): Pick<EventBundle, 'members' | 'scores'> {
  const panel = members.filter(m => m.role === 'judge').sort((a, b) => a.display_name.localeCompare(b.display_name) || a.user_id.localeCompare(b.user_id));
  const code = new Map(panel.map((m, i) => [m.user_id, `j${String(i + 1).padStart(2, '0')}`]));
  return {
    members: panel.map((m, i) => ({ event_id: m.event_id, user_id: code.get(m.user_id)!, role: m.role, display_name: `Juez ${String(i + 1).padStart(2, '0')}` })),
    // Las notas de quien ya no está en el panel no cuentan
    scores: scores.filter(s => code.has(s.judge_id)).map(s => ({ ...s, judge_id: code.get(s.judge_id)! })),
  };
}

/** Evento completo para el público, o null si no existe o no es público. */
export async function loadSnapshot(id: string): Promise<EventBundle | null> {
  const event = await publicEvent(id, EVENT);
  if (!event) return null;
  const sb = anon(), keys = Object.keys(COLUMNS) as Key[];
  const [imported, official, ...rows] = await Promise.all([loadImported(sb, event), loadOfficial(sb, event), ...keys.map(k => loadRows(sb, k, id, COLUMNS[k]))]);
  const b = { event, imported, official, ...Object.fromEntries(keys.map((k, i) => [k, rows[i]])) } as unknown as EventBundle;
  return { ...b, ...hideJudges(b.members, b.scores) };
}
