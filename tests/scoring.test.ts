import { describe, expect, it } from 'vitest';
import {
  ScoreIndex, athleteTotal, categoryResult, heatRanking, parseScore, qualifiers, rideValue, snakeSeed,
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
    expect(r[1].need).toEqual({ kind: 'need', value: 62.08 });
  });
  it('Street: sustituye su peor ride que cuenta del tipo más favorable', () => {
    const sc = [
      ...rows('s', 'lead', [[60, 60, 60], [40, 40, 40], [16.2, 16.2, 16.2]]),        // 76.2
      ...rows('s', 'b', [[57.1, 57.1, 57.1], [0, 0, 0], [12.8, 12.8, 12.8]]),        // 69.9
    ];
    const r = heatRanking(rules, street, new ScoreIndex(sc), 's', ['b', 'lead']);
    expect(r[1].total).toBe(69.9);
    // con una run: 76.2 - 12.8 + 0.01 = 63.41 ; con un truco: 76.2 - 57.1 + 0.01 = 19.11
    expect(r[1].need).toEqual({ kind: 'need', value: 19.11 });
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
    expect(qualifiers(rules, park, idx0, heats, 0, 3)).toEqual(['a', 'd', 'c']);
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
