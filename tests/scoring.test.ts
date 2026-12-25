import { describe, expect, it } from 'vitest';
import {
  ScoreIndex, athleteTotal, categoryResult, currentStandings, cutLine, heatRanking, heatSizeFor, tieSolved, parseScore, rideValue, rideWarning, rankSubset, roundRanking, snakeSeed,
  type Format, type Rules, type ScoreRow, type HeatRef,
} from '../lib/scoring';

const J = ['j1', 'j2', 'j3'];
const rules: Rules = { judgeIds: J, dropHighLow: false, requireApproval: false, maxScore: 100 };
const street: Format = { runs: 2, tricks: 3, countRuns: 1, countTricks: 1 };
const park: Format = { runs: 3, tricks: 0, countRuns: 1, countTricks: 0 };

/** Crea notas de los 3 jueces para cada ride: rides = [[j1,j2,j3], ...] */
function rows(heat: string, ath: string, rides: (number[] | null)[]): ScoreRow[] {
  return rides.flatMap((vals, ride) => vals ? vals.map((value, k) => ({ heat_id: heat, athlete_id: ath, ride, judge_id: J[k], value })) : []);
}

describe('media del panel por ride', () => {
  it('hace la media de los 3 jueces', () => {
    const idx = new ScoreIndex(rows('h', 'a', [[16, 17.6, 16.8]]));
    expect(rideValue(rules, idx, 'h', 'a', 0)?.value).toBe(16.8);
  });
  it('no cuenta hasta que puntúa todo el panel', () => {
    const idx = new ScoreIndex([{ heat_id: 'h', athlete_id: 'a', ride: 0, judge_id: 'j1', value: 50 }]);
    const v = rideValue(rules, idx, 'h', 'a', 0)!;
    expect(v.complete).toBe(false);
    expect(v.final).toBe(false);
  });
  it('excluye la más alta y la más baja con 4 jueces o más', () => {
    const r4: Rules = { ...rules, judgeIds: ['j1', 'j2', 'j3', 'j4'], dropHighLow: true };
    const idx = new ScoreIndex(['j1', 'j2', 'j3', 'j4'].map((j, k) => ({ heat_id: 'h', athlete_id: 'a', ride: 0, judge_id: j, value: [10, 50, 60, 90][k] })));
    expect(rideValue(r4, idx, 'h', 'a', 0)?.value).toBe(55);
  });
  it('con aprobación obligatoria solo cuenta cuando está aprobada', () => {
    const ra: Rules = { ...rules, requireApproval: true };
    const sc = rows('h', 'a', [[60, 60, 60]]);
    expect(rideValue(ra, new ScoreIndex(sc), 'h', 'a', 0)?.final).toBe(false);
    expect(rideValue(ra, new ScoreIndex(sc, [{ heat_id: 'h', athlete_id: 'a', ride: 0, approved: true, dns: false }]), 'h', 'a', 0)?.final).toBe(true);
  });
  it('DNS cuenta como 0', () => {
    const idx = new ScoreIndex([], [{ heat_id: 'h', athlete_id: 'a', ride: 3, approved: false, dns: true }]);
    expect(rideValue(rules, idx, 'h', 'a', 3)).toMatchObject({ dns: true, value: 0 });
  });
});

describe('formato Street 2/3/2: mejor run + mejor truco', () => {
  // Medias tomadas de una final real: runs 38.4/40.6/38.4 → 39.13 y 51.2/51.6/48.8 → 50.53; truco 13.6/13/12.8 → 13.13
  const sc = rows('f', 'joel', [[38.4, 40.6, 38.4], [51.2, 51.6, 48.8], [13.6, 13.0, 12.8], [0, 0, 0], [0, 0, 0]]);
  it('suma la mejor run y el mejor truco', () => {
    const t = athleteTotal(rules, street, new ScoreIndex(sc), 'f', 'joel');
    expect(t.total).toBe(63.66);
    expect([...t.counted].sort()).toEqual([1, 2]);
  });
});

describe('clasificación de la serie y nota necesaria', () => {
  it('Park: el que va detrás necesita líder + 0,01 en una run', () => {
    const sc = [...rows('p', 'a', [[62, 62, 62.2]]), ...rows('p', 'b', [[60, 60, 60.2]])];
    const r = heatRanking(rules, park, new ScoreIndex(sc), 'p', ['a', 'b']);
    expect(r[0].athleteId).toBe('a');
    expect(r[0].need).toEqual({ kind: 'win', by: 2 });
    expect(r[1].need).toEqual({ kind: 'need', value: 62.08, ride: 'R' });
  });
  it('Street: sustituye su peor ride que cuenta del tipo más favorable', () => {
    const sc = [
      ...rows('s', 'lead', [[60, 60, 60], [40, 40, 40], [16.2, 16.2, 16.2]]),        // 76.2
      ...rows('s', 'b', [[57.1, 57.1, 57.1], [0, 0, 0], [12.8, 12.8, 12.8]]),        // 69.9
    ];
    const r = heatRanking(rules, street, new ScoreIndex(sc), 's', ['b', 'lead']);
    expect(r[1].total).toBe(69.9);
    // con una run: 76.2 - 12.8 + 0.01 = 63.41 ; con un truco: 76.2 - 57.1 + 0.01 = 19.11
    expect(r[1].need).toEqual({ kind: 'need', value: 19.11, ride: 'T' });
  });
  it('si un ride no basta, necesita combinación', () => {
    const sc = [...rows('c', 'a', [[90, 90, 90], null, [90, 90, 90]]), ...rows('c', 'b', [[5, 5, 5]])];
    const r = heatRanking(rules, street, new ScoreIndex(sc), 'c', ['a', 'b']);
    expect(r[1].need?.kind).toBe('comb');
  });
  it('empates comparten posición', () => {
    const sc = [...rows('e', 'a', [[50, 50, 50]]), ...rows('e', 'b', [[50, 50, 50]]), ...rows('e', 'c', [[40, 40, 40]])];
    const r = heatRanking(rules, park, new ScoreIndex(sc), 'e', ['a', 'b', 'c']);
    expect(r.map(x => x.position)).toEqual([1, 1, 3]);
  });
});

describe('rondas, progresión y resultado', () => {
  const heats: HeatRef[] = [
    { id: 's1', roundIdx: 0, number: 1, athleteIds: ['a', 'b', 'c'] },
    { id: 's2', roundIdx: 0, number: 2, athleteIds: ['d', 'e', 'f'] },
  ];
  const sc = [
    ...rows('s1', 'a', [[80, 80, 80]]), ...rows('s1', 'b', [[30, 30, 30]]), ...rows('s1', 'c', [[70, 70, 70]]),
    ...rows('s2', 'd', [[75, 75, 75]]), ...rows('s2', 'e', [[20, 20, 20]]), ...rows('s2', 'f', [[60, 60, 60]]),
  ];
  const idx0 = new ScoreIndex(sc);
  it('clasifican los mejores de la ronda, no de cada serie', () => {
    expect(cutLine(rules, park, idx0, heats, 0, 3)).toEqual({ sure: ['a', 'd', 'c'], tied: [], places: 0 });
  });
  it('el resultado pone primero a los finalistas', () => {
    const all: HeatRef[] = [...heats, { id: 'fin', roundIdx: 1, number: 1, athleteIds: ['a', 'd', 'c'] }];
    const idx = new ScoreIndex([...sc, ...rows('fin', 'c', [[90, 90, 90]]), ...rows('fin', 'a', [[50, 50, 50]]), ...rows('fin', 'd', [[40, 40, 40]])]);
    const res = categoryResult(rules, park, idx, all);
    expect(res.map(r => r.athleteId)).toEqual(['c', 'a', 'd', 'f', 'b', 'e']);
    expect(res.map(r => r.finalPosition)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('sorteo en serpiente', () => {
  it('reparte 14 riders en 2 series equilibradas y el mejor sale el último', () => {
    const g = snakeSeed(Array.from({ length: 14 }, (_, i) => i), 8);
    expect(g.length).toBe(2);
    expect(g[0]).toEqual([12, 11, 8, 7, 4, 3, 0]);
    expect(g[1]).toEqual([13, 10, 9, 6, 5, 2, 1]);
  });
  it('si caben todos, una sola serie', () => {
    expect(snakeSeed([1, 2, 3], 10)).toEqual([[3, 2, 1]]);
  });
});

describe('entrada de notas', () => {
  it('acepta coma decimal y redondea a 1 decimal', () => {
    expect(parseScore('75,55', 100)).toBe(75.6);
    expect(parseScore('8.5', 10)).toBe(8.5);
  });
  it('rechaza fuera de rango', () => {
    expect(parseScore('101', 100)).toBeNull();
    expect(parseScore('-1', 100)).toBeNull();
    expect(parseScore('abc', 100)).toBeNull();
  });
});

describe('formato distinto en cada ronda', () => {
  it('semifinal de 2 runs y final de 2 runs + 3 trucos, como en Scooter Street', () => {
    const semi: Format = { runs: 2, tricks: 0, countRuns: 1, countTricks: 0 };
    const sc = [
      ...rows('s', 'a', [[62.4, 62.4, 62.4], [64.4, 64.4, 64.4]]), ...rows('s', 'b', [[60, 60, 60]]),
      ...rows('f', 'a', [[70, 70, 70], null, [80, 80, 80]]), ...rows('f', 'b', [[75, 75, 75]]),
    ];
    const heats: HeatRef[] = [
      { id: 's', roundIdx: 0, number: 1, athleteIds: ['a', 'b'], format: semi },
      { id: 'f', roundIdx: 1, number: 1, athleteIds: ['a', 'b'], format: street },
    ];
    const idx = new ScoreIndex(sc);
    expect(roundRanking(rules, street, idx, heats, 0)[0]).toMatchObject({ athleteId: 'a', total: 64.4 });
    expect(roundRanking(rules, street, idx, heats, 0)[0].rides.length).toBe(2);
    expect(categoryResult(rules, street, idx, heats).map(r => r.total)).toEqual([150, 75]);
  });
});

describe('escalas distintas para runs y trucos', () => {
  const f: Format = { ...street, maxRun: 80, maxTrick: 20 };
  it('no propone un truco por encima de su máximo', () => {
    // Le faltan 30,01 puntos: con un truco (máx. 20) no llega, con una run de 70,01 sí
    const sc = [...rows('h', 'a', [[60, 60, 60], null, [15, 15, 15]]), ...rows('h', 'b', [[40, 40, 40], null, [5, 5, 5]])];
    expect(heatRanking(rules, f, new ScoreIndex(sc), 'h', ['a', 'b'])[1].need).toEqual({ kind: 'need', value: 70.01, ride: 'R' });
  });
  it('si no cabe en ninguna de las dos, necesita combinación', () => {
    const sc = [...rows('h', 'a', [[80, 80, 80], null, [20, 20, 20]]), ...rows('h', 'b', [[10, 10, 10], null, [5, 5, 5]])];
    expect(heatRanking(rules, f, new ScoreIndex(sc), 'h', ['a', 'b'])[1].need?.kind).toBe('comb');
  });
});

describe('riders fuera del resultado', () => {
  const sc = [...rows('h', 'a', [[50, 50, 50]]), ...rows('h', 'b', [[90, 90, 90]]), ...rows('h', 'c', [[40, 40, 40]])];
  it('un descalificado va al final, sin puesto, y no cuenta como líder', () => {
    const r = heatRanking(rules, park, new ScoreIndex(sc), 'h', ['a', 'b', 'c'], { b: 'dsq' });
    expect(r.map(x => [x.athleteId, x.position, x.out])).toEqual([['a', 1, null], ['c', 2, null], ['b', 0, 'dsq']]);
    expect(r[0].need).toEqual({ kind: 'win', by: 10 });
    expect(r[2].need).toBeNull();
  });
  it('DNS en todos los rides equivale a no salir', () => {
    const st = [0, 1, 2].map(ride => ({ heat_id: 'h', athlete_id: 'd', ride, approved: false, dns: true }));
    const r = heatRanking(rules, park, new ScoreIndex(sc, st), 'h', ['a', 'd']);
    expect(r[1]).toMatchObject({ athleteId: 'd', position: 0, out: 'dns' });
  });
  it('no clasifica ni ocupa plaza, y en el resultado queda al final de su ronda', () => {
    const heats: HeatRef[] = [{ id: 'h', roundIdx: 0, number: 1, athleteIds: ['a', 'b', 'c'], outs: { b: 'dnf' } }];
    expect(cutLine(rules, park, new ScoreIndex(sc), heats, 0, 2).sure).toEqual(['a', 'c']);
    expect(categoryResult(rules, park, new ScoreIndex(sc), heats).map(r => r.finalPosition)).toEqual([1, 2, 0]);
  });
});

describe('empates', () => {
  const heats: HeatRef[] = [{ id: 'h', roundIdx: 0, number: 1, athleteIds: ['a', 'b', 'c', 'd'] }];
  const idx = new ScoreIndex([['a', 70], ['b', 50], ['c', 50], ['d', 30]].flatMap(([a, x]) => rows('h', a as string, [[x, x, x] as number[]])));
  it('en el corte no elige: devuelve los empatados y las plazas que quedan', () => {
    expect(cutLine(rules, park, idx, heats, 0, 2)).toEqual({ sure: ['a'], tied: ['b', 'c'], places: 1 });
  });
  it('si el empate no cae en el corte, pasan todos', () => {
    expect(cutLine(rules, park, idx, heats, 0, 3)).toMatchObject({ sure: ['a', 'b', 'c'], tied: [] });
  });
  it('los marca en la clasificación', () => {
    expect(heatRanking(rules, park, idx, 'h', ['a', 'b', 'c', 'd']).map(r => r.tied)).toEqual([false, true, true, false]);
  });
});

describe('resolver empates', () => {
  const cut = { tied: ['b', 'c', 'd'], places: 1 };
  it('vale elegir tantos como plazas o clasificar a todos, nada intermedio', () => {
    expect([[], ['b'], ['b', 'c'], ['b', 'c', 'd']].map(p => tieSolved(cut, p))).toEqual([false, true, false, true]);
    expect(tieSolved({ tied: [], places: 0 }, [])).toBe(true);
  });
  it('clasificar a todos no parte la final en dos series', () => {
    expect(heatSizeFor(8, 8, 9)).toBe(9);
    expect(heatSizeFor(8, 16, 17)).toBe(9);
    expect(heatSizeFor(8, 6, 6)).toBe(8);
  });
  it('en la final los empatados comparten puesto y el siguiente salta', () => {
    const heats: HeatRef[] = [{ id: 'f', roundIdx: 0, number: 1, athleteIds: ['a', 'b', 'c'] }];
    const idx = new ScoreIndex([['a', 70], ['b', 70], ['c', 50]].flatMap(([a, x]) => rows('f', a as string, [[x, x, x] as number[]])));
    expect(categoryResult(rules, park, idx, heats).map(r => [r.finalPosition, r.tied])).toEqual([[1, true], [1, true], [3, false]]);
    expect(heatRanking(rules, park, idx, 'f', ['a', 'b', 'c']).map(r => r.need?.kind ?? null)).toEqual([null, null, 'need']);
  });
});

describe('subcategorías', () => {
  it('renumera cada una por separado, con sus empates', () => {
    const heats: HeatRef[] = [{ id: 'f', roundIdx: 0, number: 1, athleteIds: ['a', 'b', 'c', 'd'] }];
    const idx = new ScoreIndex([['a', 70], ['b', 60], ['c', 50], ['d', 50]].flatMap(([a, x]) => rows('f', a as string, [[x, x, x] as number[]])));
    const res = categoryResult(rules, park, idx, heats);
    const own = (ids: string[]) => rankSubset(res.filter(r => ids.includes(r.athleteId))).map(r => [r.athleteId, r.finalPosition, r.tied]);
    expect(own(['b', 'd'])).toEqual([['b', 1, false], ['d', 2, false]]);
    expect(own(['c', 'd'])).toEqual([['c', 1, true], ['d', 1, true]]);
  });
});

describe('panel y avisos al juez principal', () => {
  const two = (a: number, b: number) => new ScoreIndex([a, b].map((value, k) => ({ heat_id: 'h', athlete_id: 'a', ride: 0, judge_id: J[k], value })));
  it('con tamaño de panel 2, la nota cuenta con dos jueces de tres', () => {
    expect(rideValue({ ...rules, panelSize: 2 }, two(50, 60), 'h', 'a', 0)).toMatchObject({ value: 55, complete: true, final: true });
    expect(rideValue(rules, two(50, 60), 'h', 'a', 0)?.complete).toBe(false);
  });
  it('avisa del juez que falta y de diferencias de más del 15 % de la escala', () => {
    expect(rideWarning(rules, park, 'R', rideValue(rules, two(50, 65), 'h', 'a', 0))).toEqual({ missing: ['j3'], spread: null });
    expect(rideWarning(rules, park, 'R', rideValue(rules, two(50, 66), 'h', 'a', 0))).toEqual({ missing: ['j3'], spread: 16 });
    expect(rideWarning(rules, { ...street, maxTrick: 20 }, 'T', rideValue({ ...rules, panelSize: 2 }, two(10, 14), 'h', 'a', 0))).toEqual({ missing: [], spread: 4 });
  });
});

describe('clasificación con la competición a medias', () => {
  const semi: HeatRef = { id: 's', roundIdx: 0, number: 1, athleteIds: ['a', 'b', 'c', 'd', 'e'], outs: { e: 'dns' } };
  const fin: HeatRef = { id: 'f', roundIdx: 1, number: 1, athleteIds: ['z', 'c', 'b', 'a'] };
  const sc = [['a', 80], ['b', 70], ['c', 60], ['d', 50]].flatMap(([a, x]) => rows('s', a as string, [[x, x, x] as number[]]));
  const places = (extra: ScoreRow[], heats: HeatRef[], only?: (a: string) => boolean) => currentStandings(rules, park, new ScoreIndex([...sc, ...extra]), heats, only).map(r => [r.athleteId, r.finalPosition]);
  it('en la primera ronda, quien no tiene nota no tiene puesto', () => {
    expect(places([], [{ ...semi, athleteIds: ['x', ...semi.athleteIds] }])).toEqual([['a', 1], ['b', 2], ['c', 3], ['d', 4], ['x', 0], ['e', 0]]);
  });
  it('con la final sorteada, los finalistas mantienen su orden y quien entra directo va detrás de ellos', () => {
    expect(places([], [semi, fin])).toEqual([['a', 1], ['b', 2], ['c', 3], ['z', 4], ['d', 5], ['e', 0]]);
  });
  it('en la final, primero los que ya tienen nota', () => {
    expect(places(rows('f', 'c', [[40, 40, 40]]), [semi, fin])).toEqual([['c', 1], ['a', 2], ['b', 3], ['z', 4], ['d', 5], ['e', 0]]);
  });
  it('clasifica solo una subcategoría', () => {
    expect(places([], [semi, fin], a => a !== 'a')).toEqual([['b', 1], ['c', 2], ['z', 3], ['d', 4], ['e', 0]]);
  });
});
