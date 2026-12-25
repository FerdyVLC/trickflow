import { describe, expect, it } from 'vitest';
import { DEFAULT_POINTS, byCategory, formatSmall, nameKey, parsePoints, parseSmall, placeCategory, season } from '../lib/season';
import type { ResultDbRow } from '../lib/types';

const res = (event_id: string, rider: string, position: number | null, label = 'Senior', club: string | null = null): ResultDbRow =>
  ({ event_id, category_id: event_id + label, athlete_id: event_id + rider, label, position, total: 50, out: null, tied: false, athlete: { rider_id: rider, name: rider, club } });
const rules = { points: [1000, 860, 730], best_of: null, club_best: null, category_map: {} };
const ev = [{ id: 'e1', weight: 1 }, { id: 'e2', weight: 1.5 }, { id: 'e3', weight: 1 }];
const table = (r: ReturnType<typeof season>, i = 0) => r.categories[i].rows.map(x => [x.position, x.name, x.total]);

describe('ranking', () => {
  it('suma puntos con el peso de cada evento y deja fuera a quien no tiene puesto', () => {
    expect(table(season(rules, ev, [res('e1', 'Ana', 1), res('e1', 'Bea', 2), res('e1', 'Cai', null), res('e2', 'Bea', 1)]))).toEqual([[1, 'Bea', 2360], [2, 'Ana', 1000]]);
  });
  it('solo cuentan los mejores resultados', () => {
    const r = season({ ...rules, best_of: 2 }, ev, [res('e1', 'Ana', 3), res('e2', 'Ana', 1), res('e3', 'Ana', 1)]);
    expect(r.categories[0].rows[0].total).toBe(2500);
    expect(r.categories[0].rows[0].results.map(x => x.counts)).toEqual([false, true, true]);
  });
  it('los empatados comparten puesto y puntos, y el siguiente salta', () => {
    expect(table(season(rules, ev, [res('e1', 'Ana', 1), res('e1', 'Bea', 1), res('e1', 'Cai', 3)]))).toEqual([[1, 'Ana', 1000], [1, 'Bea', 1000], [3, 'Cai', 730]]);
  });
  it('más allá de la tabla no hay puntos', () => {
    expect(table(season(rules, ev, [res('e1', 'Ana', 9)]))).toEqual([[1, 'Ana', 0]]);
  });
  it('ignora eventos que no son del ranking', () => {
    expect(season(rules, ev, [res('otro', 'Ana', 1)]).categories).toEqual([]);
  });
});

describe('categorías', () => {
  const rs = [res('e1', 'Ana', 1, 'Absoluta Fem'), res('e2', 'Ana', 2, 'ABSOLUTA  fem.'), res('e3', 'Ana', 1, 'Senior Femenino'), res('e3', 'Bea', 1, 'Open')];
  it('une las que se escriben casi igual', () => { expect(season(rules, ev, rs).categories.map(c => [c.label, c.rows[0].total])).toEqual([['Open', 1000], ['Senior Femenino', 1000], ['Absoluta Fem', 2290]]); });
  it('respeta las equivalencias y las excluidas', () => {
    const r = season({ ...rules, category_map: { [nameKey('Senior Femenino')]: 'Absoluta Fem', open: null } }, ev, rs);
    expect(r.categories.map(c => [c.label, c.rows[0].total])).toEqual([['Absoluta Fem', 3290]]);
  });
  it('dos categorías unidas en el mismo evento no suman dos veces', () => {
    const r = season({ ...rules, category_map: { open: 'Senior' } }, ev, [res('e1', 'Ana', 2), res('e1', 'Ana', 1, 'Open')]);
    expect(table(r)).toEqual([[1, 'Ana', 1000]]);
  });
});

describe('orden de las categorías', () => {
  const ORDER = ['U10', 'U14', 'U18 Femenina', 'U18 Masculino', 'MASTER', 'ABSOLUTA Femenina', 'Quad', 'Absoluta Masculino'];
  it('sigue el orden de la casa, se escriban como se escriban', () => {
    expect([...ORDER].reverse().sort(byCategory)).toEqual(ORDER);
    expect(['Absoluto masc.', 'Absoluta Femenino', 'Máster', 'Sub-18 Fem', 'u 9'].sort(byCategory)).toEqual(['u 9', 'Sub-18 Fem', 'Máster', 'Absoluta Femenino', 'Absoluto masc.']);
  });
  it('las que no conoce van tras las de edad, antes de Master', () => {
    expect(['ABSOLUTA Femenina', 'Junior Femenina', 'Junior Masculino', 'ABSOLUTA Masculino', 'U14'].sort(byCategory)).toEqual(['U14', 'Junior Femenina', 'Junior Masculino', 'ABSOLUTA Femenina', 'ABSOLUTA Masculino']);
  });
  it('el ranking de la liga lo usa', () => {
    expect(season(rules, ev, [...ORDER].reverse().map((l, i) => res('e1', `R${i}`, 1, l))).categories.map(c => c.label)).toEqual(ORDER);
  });
  it('coloca una categoría sin mover las demás', () => {
    const cats = [{ id: 'a', name: 'Quad' }, { id: 'b', name: 'U14' }, { id: 'c', name: 'Absoluta Masculino' }];
    expect(placeCategory([...cats, { id: 'x', name: 'U10' }], 'x')).toEqual(['x', 'a', 'b', 'c']);
    expect(placeCategory([...cats, { id: 'x', name: 'Open' }], 'x')).toEqual(['a', 'b', 'c', 'x']);
  });
});

it('clubes: suman sus riders, o solo los mejores de cada evento y categoría', () => {
  const rs = [res('e1', 'Ana', 1, 'Senior', 'Royals'), res('e1', 'Bea', 2, 'Senior', 'ROYALS'), res('e1', 'Cai', 3, 'Senior', 'Alcoy'), res('e3', 'Cai', 1, 'Senior', 'Alcoy'), res('e1', 'Dan', 1, 'U14')];
  expect(season(rules, ev, rs).clubs.map(c => [c.position, c.name, c.total, c.riders])).toEqual([[1, 'Royals', 1860, 2], [2, 'Alcoy', 1730, 1]]);
  expect(season({ ...rules, club_best: 1 }, ev, rs).clubs.map(c => [c.name, c.total])).toEqual([['Alcoy', 1730], ['Royals', 1000]]);
});

it('lee la tabla de puntos escrita a mano', () => {
  expect(DEFAULT_POINTS).toHaveLength(50);
  expect(parsePoints('100, 80;60\n40')).toEqual([100, 80, 60, 40]);
  expect(() => parsePoints('100, x')).toThrow(); expect(() => parsePoints('')).toThrow(); expect(() => parsePoints('50, 60')).toThrow();
});

it('marca los puntos provisionales', () => {
  const s = season(rules, ev, [res('e1', 'Ana', 1), { ...res('e2', 'Ana', 2), provisional: true }]);
  expect(s.categories[0].rows[0].results.map(x => x.provisional)).toEqual([false, true]);
});

describe('puntos según cuántos compiten', () => {
  const small = { ...rules, points_small: { 1: [48], 2: [52, 48], 3: [65, 52, 48] } };
  it('usa la tabla de su tamaño y, si no hay, la general', () => {
    const r = season(small, ev, [res('e1', 'Ana', 1), res('e1', 'Bea', 2), ...['Ana', 'Bea', 'Cai', 'Dani'].map((n, i) => res('e3', n, i + 1))]);
    expect(table(r).slice(0, 2)).toEqual([[1, 'Ana', 1052], [2, 'Bea', 908]]);
  });
  it('cuenta también a los que no salieron', () => {
    const rs = [res('e1', 'Ana', 1), res('e1', 'Bea', 2), { ...res('e1', 'Cai', null), out: 'dns' as const }];
    expect(table(season(small, ev, rs))).toEqual([[1, 'Ana', 65], [2, 'Bea', 52]]);
  });
  it('se escribe con una línea por tamaño', () => {
    expect(parseSmall('2: 52, 48\n\n1: 48')).toEqual({ 1: [48], 2: [52, 48] });
    expect(formatSmall({ 2: [52, 48], 1: [48] })).toBe('1: 48\n2: 52, 48');
    expect(() => parseSmall('52, 48')).toThrow('número de riders');
    expect(() => parseSmall('1: 48\n1: 50')).toThrow('dos líneas');
  });
});
