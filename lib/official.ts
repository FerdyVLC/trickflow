// Ranking oficial de los campeonatos en los que solo puntúan los riders con DNI español. Sin dependencias, para poder probarlo.
import type { ResultDbRow } from './types';

export type Ranking = 'competicion' | 'oficial';
export const RANKING_LABEL: Record<Ranking, string> = { oficial: 'Oficial', competicion: 'Competición' };
export const RANKING_TITLE: Record<Ranking, string> = { oficial: 'Ranking oficial', competicion: 'Ranking de la competición' };

/** Recoloca a los que quedan como si los demás no hubieran competido. Los empates entre ellos se mantienen; 0 o null = sin puesto. */
export function closeGaps<T>(rows: T[], position: (r: T) => number | null): { row: T; position: number; tied: boolean }[] {
  const places = rows.map(r => position(r) || 0);
  return rows.map((row, i) => {
    const p = places[i];
    return { row, position: p && 1 + places.filter(x => x && x < p).length, tied: !!p && places.filter(x => x === p).length > 1 };
  });
}

/** Resultados de una liga dejando solo a los riders que puntúan en el oficial, con sus puestos recolocados en cada competición y categoría. */
export function officialResults(results: ResultDbRow[], riders: Set<string>): ResultDbRow[] {
  const groups = new Map<string, ResultDbRow[]>();
  for (const r of results) {
    if (!r.athlete?.rider_id || !riders.has(r.athlete.rider_id)) continue;
    const k = `${r.event_id}|${r.category_id}|${r.label}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()].flatMap(g => closeGaps(g, r => r.position).map(x => ({ ...x.row, position: x.position || null, tied: x.tied })));
}
