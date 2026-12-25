import { describe, expect, it } from 'vitest';
import { eventPhase, lastDay, leaguePhase, localNow, type Dated } from '../lib/phase';

const NOW = '2026-12-25T12:00';
const ev = (p: Partial<Dated>): Dated => ({ id: 'x', starts_on: null, start_time: '10:00:00', schedule: [], results_at: null, imported: null, ...p });
const day2 = [{ round: 'r', day: 1, track: 0 }];

describe('momento de un evento', () => {
  it('depende de la fecha y la hora de inicio', () => {
    expect(eventPhase(ev({ starts_on: '2026-12-26' }), [], NOW)).toBe('next');
    expect(eventPhase(ev({ starts_on: '2026-12-25' }), [], NOW)).toBe('now');
    expect(eventPhase(ev({ starts_on: '2026-12-25', start_time: '16:00:00' }), ['scheduled'], NOW)).toBe('next');
    expect(eventPhase(ev({ starts_on: '2026-12-25', start_time: null }), [], NOW)).toBe('now');
    expect(eventPhase(ev({ starts_on: '2026-12-24' }), [], NOW)).toBe('done');
    expect(eventPhase(ev({}), [], NOW)).toBe('next');
  });
  it('una serie en marcha o ya hecha manda sobre la hora', () => {
    expect(eventPhase(ev({ starts_on: '2026-12-26' }), ['live'], NOW)).toBe('now');
    expect(eventPhase(ev({ starts_on: '2026-12-25', start_time: '16:00' }), ['done', 'scheduled'], NOW)).toBe('now');
    expect(eventPhase(ev({}), ['done'], NOW)).toBe('now');
  });
  it('cuenta todos los días del cronograma', () => {
    expect(lastDay({ starts_on: '2026-12-31', schedule: day2 })).toBe('2027-01-01');
    expect(eventPhase(ev({ starts_on: '2026-12-24', schedule: day2 }), ['done'], NOW)).toBe('now');
    expect(eventPhase(ev({ starts_on: '2026-12-23', schedule: day2 }), ['done'], NOW)).toBe('done');
  });
  it('publicar una categoría no lo da por acabado', () => {
    const today = ev({ starts_on: '2026-12-25', results_at: 'x' });
    expect(eventPhase(today, ['done', 'scheduled'], NOW)).toBe('now');
    expect(eventPhase(today, ['done'], NOW)).toBe('done');
    expect(eventPhase(ev({ starts_on: '2026-12-25', results_at: 'x', schedule: day2 }), ['done'], NOW)).toBe('now');
  });
  it('uno trasladado con resultados está acabado', () => { expect(eventPhase(ev({ starts_on: '2026-12-13', imported: 'x', results_at: 'x' }), [], NOW)).toBe('done'); });
});

it('momento de una liga', () => {
  expect(leaguePhase([])).toBe('next');
  expect(leaguePhase(['next', 'next'])).toBe('next');
  expect(leaguePhase(['done', 'next'])).toBe('now');
  expect(leaguePhase(['now'])).toBe('now');
  expect(leaguePhase(['done', 'done'])).toBe('done');
  expect(leaguePhase(['done', null])).toBe('now');
});
it('hora local', () => { expect(localNow(new Date(2026, 0, 5, 9, 7))).toBe('2026-01-05T09:07'); });
