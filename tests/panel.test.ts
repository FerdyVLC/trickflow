import { describe, expect, it } from 'vitest';
import { daysTo, featured, find, repeated, todos, type PanelEvent, type PanelHeat } from '../lib/panel';

const T = '2026-12-25';
const ev = (id: string, p: Partial<PanelEvent>) => ({ id, name: id, role: 'director', starts_on: null, imported: null, results_at: null, reg_open: false, reg_opens_at: null, reg_closes_at: null, categories: 1, riders: 1, judges: 1, pending: 0, heats: [], ...p }) as PanelEvent;
const heat = (status: PanelHeat['status']) => ({ event_id: '', status, number: 1, category: null, round: null });

describe('evento destacado', () => {
  const past = ev('past', { starts_on: '2026-12-01' }), next = ev('next', { starts_on: '2027-01-10' }), far = ev('far', { starts_on: '2027-05-01' });
  it('prefiere el que está en marcha, luego hoy, luego el próximo y por fin el último', () => {
    expect(featured([far, past, ev('live', { starts_on: '2026-12-24', heats: [heat('live')] }), next], T)).toMatchObject({ event: { id: 'live' }, moment: 'live' });
    expect(featured([far, next, ev('hoy', { starts_on: T })], T)).toMatchObject({ event: { id: 'hoy' }, moment: 'today' });
    expect(featured([far, past, next], T)).toMatchObject({ event: { id: 'next' }, moment: 'next' });
    expect(featured([past, ev('viejo', { starts_on: '2026-01-01' })], T)).toMatchObject({ event: { id: 'past' }, moment: 'last' });
    expect(featured([], T)).toBeNull();
  });
  it('entre los pasados se salta los vacíos', () => {
    expect(featured([past, ev('vacio', { starts_on: '2026-12-24', riders: 0 })], T)?.event.id).toBe('past');
  });
  it('cuenta los días que faltan', () => { expect(daysTo('2027-01-01', T)).toBe(7); });
});

describe('por hacer', () => {
  it('avisa de inscripciones, resultados sin publicar y preparación', () => {
    const l = todos([ev('a', { pending: 1 , starts_on: '2027-01-10' }), ev('b', { starts_on: '2026-12-20', heats: [heat('done')] }), ev('c', { starts_on: '2027-02-01', categories: 0, judges: 0, riders: 0 })], [], T);
    expect(l.map(x => x.title)).toEqual(['1 inscripción por revisar', 'Resultados sin publicar', 'Falta hacer el sorteo', 'Falta añadir las categorías, los jueces y los riders']);
  });
  it('no pide nada de eventos ajenos, trasladados, publicados, en curso o pasados sin series', () => {
    expect(todos([ev('a', { role: 'judge', pending: 3 }), ev('b', { imported: 'x' }), ev('c', { results_at: 'x', heats: [heat('done')] }), ev('d', { heats: [heat('done'), heat('scheduled')] }), ev('e', { starts_on: '2026-12-24', riders: 0 })], [], T)).toEqual([]);
  });
  it('encuentra nombres repetidos sin mirar acentos', () => {
    const r = [{ name: 'Álex Gil' }, { name: 'alex gil' }, { name: 'Noa' }];
    expect([...repeated(r)]).toEqual(['alex gil']);
    expect(todos([], r, T)).toHaveLength(1);
  });
});

it('busca sin acentos, por palabras y con prioridad al principio', () => {
  const l = ['Laura Martín', 'Martina Gil', 'Ana Ibáñez'];
  expect(find(l, x => x, 'mart')).toEqual(['Martina Gil', 'Laura Martín']);
  expect(find(l, x => x, 'ibanez ana')).toEqual(['Ana Ibáñez']);
  expect(find(l, x => x, ' ')).toEqual(l);
});
