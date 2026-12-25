// Cálculo del cronograma. Puro (sin red ni React) para poder probarlo.

/** Bloque del cronograma: una ronda de una categoría (con round) o una pausa (con title). El orden es el de la lista. */
export interface PlanItem {
  round?: string;
  title?: string;
  min?: number;        // duración de la pausa
  day: number;         // 0 = primer día
  track: number;       // 0 = primera pista
  at?: string | null;  // 'HH:MM': no empieza antes de esta hora
}
export interface PlanHeat { id: string; started_at: string | null; ended_at: string | null }
/** expected: series previstas mientras no haya sorteo. */
export interface PlanRound { id: string; minutes: number; heats: PlanHeat[]; expected: number }
export interface PlanDay { startsOn: string | null; startTime: string | null; changeover: number }
export interface Block extends PlanItem {
  key: string; start: number; end: number;
  late: boolean;                              // no cabe a su hora fija: lo anterior termina más tarde
  heats: { id: string; start: number }[];
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const MAX_DAYS = 7;

/** Plan guardado, limpio: sin rondas borradas ni repetidas, y con las que falten al final. */
export function cleanPlan(raw: unknown, roundIds: string[], tracks: number): PlanItem[] {
  const pending = new Set(roundIds);
  const int = (x: unknown, max: number) => (Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max ? x as number : 0);
  const out: PlanItem[] = [];
  for (const x of (Array.isArray(raw) ? raw : []) as Partial<PlanItem>[]) {
    if (!x || typeof x !== 'object') continue;
    const base = { day: int(x.day, MAX_DAYS - 1), track: int(x.track, Math.max(1, tracks) - 1), at: typeof x.at === 'string' && HHMM.test(x.at) ? x.at : null };
    if (x.round) { if (pending.delete(x.round)) out.push({ round: x.round, ...base }); }
    else if (x.title) out.push({ title: String(x.title), min: Math.min(600, Math.max(1, Number(x.min) || 15)), ...base });
  }
  const day = Math.max(0, ...out.map(x => x.day));
  for (const id of roundIds) if (pending.has(id)) out.push({ round: id, day, track: 0, at: null });
  return out;
}

export function timeOn(d: PlanDay, day: number, hhmm: string): number {
  const t = new Date(`${d.startsOn ?? new Date().toLocaleDateString('sv')}T${hhmm}`);
  t.setDate(t.getDate() + day);
  return Number.isNaN(t.getTime()) ? Date.now() : t.getTime();
}

/** Pone hora a cada bloque y serie. Cada día y cada pista avanzan por separado; las series jugadas usan su hora real. */
export function computePlan(items: PlanItem[], rounds: Map<string, PlanRound>, d: PlanDay): Block[] {
  const cursor = new Map<string, number>();
  const gap = d.changeover * 60000;
  return items.map((it, i) => {
    const lane = `${it.day}|${it.track}`;
    const free = cursor.get(lane) ?? timeOn(d, it.day, (d.startTime ?? '10:00').slice(0, 5));
    const at = it.at ? timeOn(d, it.day, it.at) : null;
    // Sin nada antes en su pista, la hora fija manda aunque sea anterior al inicio del evento
    let t = at === null ? free : cursor.has(lane) ? Math.max(free, at) : at;
    const late = at !== null && t > at;
    const r = it.round ? rounds.get(it.round) : undefined;
    const heats: Block['heats'] = [];
    let start = t, end = t;
    if (!r) { end = t + (it.min ?? 0) * 60000; t = end; }
    else if (!r.heats.length) { t += r.expected * (r.minutes * 60000 + gap); end = t - gap; }
    else {
      for (const h of r.heats) {
        const st = h.started_at ? Date.parse(h.started_at) : t;
        const en = h.ended_at ? Date.parse(h.ended_at) : st + r.minutes * 60000;
        heats.push({ id: h.id, start: st });
        t = Math.max(t, en) + gap;
        end = en;
      }
      start = heats[0].start;
    }
    cursor.set(lane, t);
    return { ...it, key: it.round ?? `pausa-${i}`, start, end, late, heats };
  });
}
