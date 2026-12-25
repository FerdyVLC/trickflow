import { describe, expect, it } from 'vitest';
import { closeGaps, officialResults } from '../lib/official';
import { season } from '../lib/season';
import type { ResultDbRow } from '../lib/types';

const res = (event_id: string, rider: string, position: number | null, label = 'Senior', tied = false): ResultDbRow =>
  ({ event_id, category_id: event_id + label, athlete_id: event_id + rider, label, position, total: 50, out: position ? null : 'dns', tied, athlete: { rider_id: rider, name: rider, club: null } });
const places = (l: [string, number | null][]) => closeGaps(l, x => x[1]).map(x => [x.row[0], x.position, x.tied]);

describe('ranking oficial', () => {
  it('quien no puntúa deja su puesto a los siguientes', () => {
    expect(officialResults([res('e1', 'Ana', 1), res('e1', 'Bea', 2), res('e1', 'Cai', 3)], new Set(['Bea', 'Cai'])).map(r => [r.athlete!.name, r.position])).toEqual([['Bea', 1], ['Cai', 2]]);
  });
  it('mantiene los empates entre los que quedan y deshace los demás', () => {
    expect(places([['Ana', 2], ['Bea', 2], ['Cai', 4]])).toEqual([['Ana', 1, true], ['Bea', 1, true], ['Cai', 3, false]]);
    expect(places([['Ana', 2], ['Cai', 4]])).toEqual([['Ana', 1, false], ['Cai', 2, false]]);
  });
  it('quien no tiene puesto sigue sin él', () => { expect(places([['Ana', null], ['Bea', 5], ['Cai', 0]])).toEqual([['Ana', 0, false], ['Bea', 1, false], ['Cai', 0, false]]); });
  it('no mezcla categorías ni competiciones, ni cambia el ranking de la competición', () => {
    const rs = [res('e1', 'Ana', 1), res('e1', 'Bea', 2), res('e2', 'Bea', 3), res('e1', 'Dan', 2, 'U14')];
    expect(officialResults(rs, new Set(['Bea', 'Dan'])).map(r => r.position)).toEqual([1, 1, 1]);
    expect(rs.map(r => r.position)).toEqual([1, 2, 3, 2]);
  });
  it('en la liga, los puntos salen del puesto oficial y de cuántos puntúan en él', () => {
    const rules = { points: [1000, 860, 730], best_of: null, club_best: null, category_map: {}, points_small: { 2: [52, 48] } };
    const rs = [res('e1', 'Ana', 1), res('e1', 'Bea', 2), res('e1', 'Cai', 3)], ev = [{ id: 'e1', weight: 1 }];
    const table = (l: ResultDbRow[]) => season(rules, ev, l).categories[0].rows.map(r => [r.name, r.total]);
    expect(table(rs)).toEqual([['Ana', 1000], ['Bea', 860], ['Cai', 730]]);
    expect(table(officialResults(rs, new Set(['Bea', 'Cai'])))).toEqual([['Bea', 52], ['Cai', 48]]);
  });
});
