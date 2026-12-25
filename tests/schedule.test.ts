import { describe, expect, it } from 'vitest';
import { cleanPlan, computePlan, type PlanItem, type PlanRound } from '../lib/schedule';
import { fileName, toCsv } from '../lib/export';

const day = { startsOn: '2026-12-25', startTime: '10:00:00', changeover: 2 };
const T = (hm: string, d = 25) => new Date(`2026-12-${d}T${hm}`).getTime();
const heat = (id: string, started_at: string | null = null, ended_at: string | null = null) => ({ id, started_at, ended_at });
const rounds = (...r: PlanRound[]) => new Map(r.map(x => [x.id, x]));
const it0 = (x: Partial<PlanItem>): PlanItem => ({ day: 0, track: 0, at: null, ...x });

describe('plan guardado', () => {
  it('sin guardar, sale el orden automático', () => {
    expect(cleanPlan([], ['a', 'b'], 0).map(x => x.round)).toEqual(['a', 'b']);
  });
  it('quita rondas borradas y repetidas, y añade las nuevas al final del último día', () => {
    const p = cleanPlan([{ round: 'b', day: 0, track: 0 }, { round: 'zz' }, { title: 'Comida', min: 45, day: 1, track: 0 }, { round: 'b' }], ['a', 'b'], 1);
    expect(p.map(x => [x.round ?? x.title, x.day])).toEqual([['b', 0], ['Comida', 1], ['a', 1]]);
  });
  it('corrige pistas que ya no existen y horas no válidas', () => {
    expect(cleanPlan([{ round: 'a', track: 3, day: -1, at: '25:00' }], ['a'], 2)[0]).toMatchObject({ track: 0, day: 0, at: null });
    expect(cleanPlan('basura', ['a'], 1)).toHaveLength(1);
  });
});

describe('horas', () => {
  const r = rounds({ id: 'a', minutes: 10, heats: [heat('a1'), heat('a2')], expected: 2 }, { id: 'b', minutes: 5, heats: [], expected: 3 });
  it('encadena series, pausa y ronda sin sortear', () => {
    const p = computePlan([it0({ round: 'a' }), it0({ title: 'Comida', min: 30 }), it0({ round: 'b' })], r, day);
    expect(p[0].heats.map(h => h.start)).toEqual([T('10:00'), T('10:12')]);
    expect([p[1].start, p[1].end]).toEqual([T('10:24'), T('10:54')]);
    expect([p[2].start, p[2].end]).toEqual([T('10:54'), T('11:13')]);
  });
  it('la hora fija espera, y avisa si lo anterior no acaba a tiempo', () => {
    const p = computePlan([it0({ round: 'a' }), it0({ round: 'b', at: '12:00' })], r, day);
    expect([p[1].start, p[1].late]).toEqual([T('12:00'), false]);
    const q = computePlan([it0({ round: 'a' }), it0({ round: 'b', at: '10:15' })], r, day);
    expect([q[1].start, q[1].late]).toEqual([T('10:24'), true]);
  });
  it('cada día y cada pista llevan su propia hora', () => {
    const p = computePlan([it0({ round: 'a' }), it0({ round: 'b', track: 1 }), it0({ title: 'Podio', min: 10, day: 1, at: '09:00' })], r, day);
    expect(p.map(x => x.start)).toEqual([T('10:00'), T('10:00'), T('09:00', 26)]);
  });
  it('un retraso real empuja lo que viene detrás', () => {
    const late = rounds({ id: 'a', minutes: 10, heats: [heat('a1', new Date(T('10:20')).toISOString(), new Date(T('10:40')).toISOString()), heat('a2')], expected: 2 });
    expect(computePlan([it0({ round: 'a' })], late, day)[0].heats.map(h => h.start)).toEqual([T('10:20'), T('10:42')]);
  });
});

describe('CSV', () => {
  it('usa punto y coma, coma decimal, comillas y no deja fórmulas', () => {
    expect(toCsv([['a;b', 'di "x"', 7.5, null, '=1+1', '-5']])).toBe('\ufeff"a;b";"di ""x""";7,5;;\'=1+1;\'-5\r\n');
  });
  it('nombre de archivo sin tildes ni espacios', () => {
    expect(fileName('Campeonato España 2026', 'resultados')).toBe('campeonato-espana-2026-resultados.csv');
  });
});
