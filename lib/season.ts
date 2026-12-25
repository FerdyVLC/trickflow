// Ranking de una liga: puntos por puesto final, con peso por evento. Sin dependencias, para poder probarlo.
import type { CircuitRow, ResultDbRow } from './types';

/** Reparto por defecto, el mismo que usa Liveheats para los puestos 1 a 50. */
export const DEFAULT_POINTS = [
  1000, 860, 730, 670, 610, 583, 555, 528, 500, 488, 475, 462, 450, 438, 425, 413, 400, 395, 390, 385, 380, 375, 370, 365, 360,
  355, 350, 345, 340, 335, 332, 329, 325, 322, 319, 315, 312, 309, 305, 302, 300, 295, 292, 289, 285, 282, 279, 275, 270, 269,
];

/** Clave para comparar nombres de categorías y clubes sin acentos, mayúsculas ni signos. */
export const nameKey = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Sitio de una categoría en el orden de la casa: U10, U14, U18 (femenina y masculino), las que no se conocen, Master, Absoluta Femenina, Quad y Absoluta Masculino. */
const UNKNOWN = 1e5;
export function categoryRank(name: string): number {
  const k = nameKey(name), age = /\b(?:u|sub) ?(\d{1,2})\b/.exec(k), fem = /\bfem/.test(k);
  if (age) return Number(age[1]) * 10 + (fem ? 0 : /\bmasc/.test(k) ? 2 : 1);
  if (/\bmaster/.test(k)) return UNKNOWN + (fem ? 1 : 2);
  if (/\bquad/.test(k)) return UNKNOWN + 4;
  if (/\babsolut/.test(k)) return UNKNOWN + (fem ? 3 : 5);
  return UNKNOWN;
}
export const byCategory = (a: string, b: string) => categoryRank(a) - categoryRank(b);

/** Coloca una categoría en su sitio sin mover las demás. Si su nombre no se conoce, se queda donde está. */
export function placeCategory(cats: { id: string; name: string }[], id: string): string[] {
  const ids = cats.map(c => c.id), r = categoryRank(cats.find(c => c.id === id)!.name);
  if (r === UNKNOWN) return ids;
  const rest = cats.filter(c => c.id !== id), at = rest.findIndex(c => categoryRank(c.name) > r);
  return rest.map(c => c.id).toSpliced(at < 0 ? rest.length : at, 0, id);
}
const round2 = (x: number) => Math.round(x * 100) / 100;

export interface SeasonEvent { id: string; weight: number }
export interface EventPoints { eventId: string; position: number; points: number; counts: boolean; provisional: boolean }
export interface SeasonRow { id: string; name: string; club: string | null; total: number; position: number; tied: boolean; results: EventPoints[] }
export interface ClubRow { key: string; name: string; total: number; position: number; tied: boolean; riders: number }
export interface SeasonCategory { key: string; label: string; rows: SeasonRow[] }
type Rules = Pick<CircuitRow, 'points' | 'best_of' | 'club_best' | 'category_map'> & Partial<Pick<CircuitRow, 'points_small'>>;

/** Puntos de un puesto. Los empatados tienen el mismo puesto y se llevan los mismos puntos. */
export const pointsFor = (points: number[], position: number, weight: number) => round2(Number(points[position - 1] ?? 0) * weight);

/** Categoría con la que cuenta un resultado, o null si se ha excluido del ranking. */
export function targetLabel(map: CircuitRow['category_map'], label: string): string | null {
  const k = nameKey(label);
  return k in map ? map[k] : label;
}

function rank<T extends { total: number; position: number; tied: boolean; name: string }>(rows: T[]): T[] {
  rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'es'));
  rows.forEach((r, i) => {
    const p = rows[i - 1];
    r.position = p && p.total === r.total ? p.position : i + 1;
    if (p && p.total === r.total) p.tied = r.tied = true;
  });
  return rows;
}

export function season(rules: Rules, events: SeasonEvent[], results: ResultDbRow[]): { categories: SeasonCategory[]; clubs: ClubRow[] } {
  const order = new Map(events.map((e, i) => [e.id, i])), weight = new Map(events.map(e => [e.id, Number(e.weight)]));
  const cats = new Map<string, { label: string; riders: Map<string, SeasonRow> }>();
  const clubOf = new Map<string, string | null>(); // club con el que compitió en cada resultado
  // Cuántos había en cada categoría, también los que no salieron
  const size = new Map<string, number>(), group = (r: ResultDbRow) => `${r.event_id}|${r.category_id}|${nameKey(r.label)}`;
  for (const r of results) size.set(group(r), (size.get(group(r)) ?? 0) + 1);
  for (const r of [...results].sort((a, b) => (order.get(a.event_id) ?? 0) - (order.get(b.event_id) ?? 0))) {
    if (r.position == null || !weight.has(r.event_id) || !r.athlete) continue;
    const label = targetLabel(rules.category_map, r.label);
    if (label == null) continue;
    const key = nameKey(label), id = r.athlete.rider_id ?? r.athlete_id;
    if (!cats.has(key)) cats.set(key, { label, riders: new Map() });
    const riders = cats.get(key)!.riders;
    const row = riders.get(id) ?? { id, name: '', club: null, total: 0, position: 0, tied: false, results: [] };
    riders.set(id, row);
    // El nombre y el club son los del último evento
    row.name = r.athlete.name; row.club = r.athlete.club ?? row.club;
    const x: EventPoints = { eventId: r.event_id, position: r.position, points: pointsFor(rules.points_small?.[size.get(group(r))!] ?? rules.points, r.position, weight.get(r.event_id)!), counts: true, provisional: !!r.provisional };
    // Dos categorías del mismo evento que cuentan como una: vale su mejor resultado
    const i = row.results.findIndex(y => y.eventId === x.eventId);
    if (i >= 0 && row.results[i].points >= x.points) continue;
    if (i >= 0) row.results[i] = x; else row.results.push(x);
    clubOf.set(`${key}|${id}|${r.event_id}`, r.athlete.club);
  }
  const categories: SeasonCategory[] = [...cats].map(([key, { label, riders }]) => {
    const rows = [...riders.values()];
    for (const r of rows) {
      const best = [...r.results].sort((a, b) => b.points - a.points);
      best.forEach((x, i) => { x.counts = !rules.best_of || i < rules.best_of; });
      r.total = round2(best.filter(x => x.counts).reduce((s, x) => s + x.points, 0));
    }
    return { key, label, rows: rank(rows) };
  }).sort((a, b) => byCategory(a.label, b.label) || a.label.localeCompare(b.label, 'es', { numeric: true }));

  // Clubes: suman los puntos de sus riders en cada evento y categoría, o solo los mejores
  const clubs = new Map<string, ClubRow & { ids: Set<string> }>(), teams = new Map<string, { club: string; id: string; points: number }[]>();
  for (const c of categories) for (const r of c.rows) for (const x of r.results) {
    const club = clubOf.get(`${c.key}|${r.id}|${x.eventId}`);
    if (!club || !nameKey(club)) continue;
    const k = `${nameKey(club)}|${c.key}|${x.eventId}`;
    teams.set(k, [...(teams.get(k) ?? []), { club, id: r.id, points: x.points }]);
  }
  for (const team of teams.values()) for (const m of team.sort((a, b) => b.points - a.points).slice(0, rules.club_best ?? undefined)) {
    const key = nameKey(m.club);
    const c = clubs.get(key) ?? { key, name: m.club, total: 0, position: 0, tied: false, riders: 0, ids: new Set() };
    c.total = round2(c.total + m.points); c.ids.add(m.id); c.riders = c.ids.size;
    clubs.set(key, c);
  }
  return { categories, clubs: rank([...clubs.values()].map(({ ids: _ids, ...c }) => c)) };
}

/** Lee una lista de puntos escrita a mano: 1000, 860, 730… */
export function parsePoints(s: string): number[] {
  const out = s.split(/[\s;,]+/).filter(Boolean).map(Number);
  if (!out.length || out.length > 200 || out.some(x => !Number.isFinite(x) || x < 0)) throw new Error('Revisa los puntos: escribe solo números, separados por comas.');
  if (out.some((x, i) => i > 0 && x > out[i - 1])) throw new Error('Revisa los puntos: un puesto no puede dar más que el anterior.');
  return out;
}

/** Puntos para categorías con pocos riders, una línea por tamaño: 3: 65, 52, 48 */
export function parseSmall(s: string): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const line of s.split('\n').map(l => l.trim()).filter(Boolean)) {
    const m = /^(\d{1,3})\s*:\s*(.+)$/.exec(line), n = Number(m?.[1]);
    if (!m || !n) throw new Error(`Revisa «${line}»: escribe el número de riders, dos puntos y los puntos de cada puesto.`);
    if (n in out) throw new Error(`Hay dos líneas para ${n} riders.`);
    out[n] = parsePoints(m[2]);
  }
  return out;
}
export const formatSmall = (p: Record<string, number[]> | null | undefined) => Object.entries(p ?? {}).sort((a, b) => Number(a[0]) - Number(b[0])).map(([n, l]) => `${n}: ${l.join(', ')}`).join('\n');
