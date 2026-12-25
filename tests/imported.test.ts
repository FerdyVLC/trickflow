import { describe, expect, it } from 'vitest';
import { EventView } from '../lib/derive';
import { resultsCsv } from '../lib/export';
import type { EventBundle } from '../lib/types';

const row = (athlete_id: string, position: number | null, total: number | null, out: 'dns' | null = null) => ({ event_id: 'e', category_id: 'c', athlete_id, label: 'U14', position, total, out, tied: false, detail: position ? [{ l: 'Ronda 1', v: total }] : null });
const v = new EventView({
  event: { id: 'e', name: 'Copa', imported: 'Dos rondas.', results_at: '2026-03-01T19:00:00Z', max_score: 100, schedule: [], tracks: [] },
  members: [], heats: [], heatAthletes: [], scores: [], rideStatus: [],
  categories: [{ id: 'c', event_id: 'e', name: 'U14', position: 1, preset: 'park', runs: 2, tricks: 0, count_runs: 1, count_tricks: 0, heat_minutes: 10 }],
  rounds: [{ id: 'r', event_id: 'e', category_id: 'c', idx: 0, name: 'Final', heat_size: 20, advance: 0, runs: null }],
  athletes: ['ana', 'bea', 'cai', 'dani'].map((id, i) => ({ id, event_id: 'e', category_id: 'c', name: id, club: null, seed: i, division: null, entry_round: 0, rider_id: id })),
  // bea y ana tienen la misma nota redondeada: manda el puesto que se publicó
  imported: [row('ana', 2, 18.13), row('cai', null, null, 'dns'), row('bea', 1, 18.13)],
} as unknown as EventBundle);

describe('evento trasladado', () => {
  it('respeta el puesto publicado y deja al final a quien no salió', () => {
    expect(v.standing('c').map(r => [r.athleteId, r.finalPosition, r.total, r.out, r.tied])).toEqual([['bea', 1, 18.13, null, false], ['ana', 2, 18.13, null, false], ['cai', 0, 0, 'dns', false]]);
  });
  it('el podio solo lleva a quien tiene puesto, con todos los empatados', () => {
    expect(v.podium('c').map(r => r.athleteId)).toEqual(['bea', 'ana']);
    const tie = new EventView({ ...v.b, imported: [row('ana', 3, 10), row('bea', 1, 30), row('cai', 2, 20), row('dani', 3, 10)] });
    expect(tie.podium('c').map(r => r.finalPosition)).toEqual([1, 2, 3, 3]);
  });
  it('con dos rankings, el oficial recoloca los puestos y sale en la exportación', () => {
    expect(v.rankings).toEqual(['competicion']);
    const two = new EventView({ ...v.b, event: { ...v.b.event, two_rankings: true }, official: ['ana', 'cai'] });
    expect(two.ranking('competicion', 'c')).toEqual(v.standing('c'));
    expect(two.ranking('oficial', 'c').map(r => [r.athleteId, r.finalPosition])).toEqual([['ana', 1], ['cai', 0]]);
    expect(resultsCsv(two)).toContain('U14;2;ana;;;;Final;18,13;;Final;1');
  });
  it('está terminado aunque no tenga series', () => {
    expect(v.finished('c')).toBe(true);
    expect(v.stage()).toEqual({ status: 'done', text: 'Resultados publicados' });
  });
  it('se exporta y conserva las notas', () => {
    expect(resultsCsv(v)).toContain('U14;1;bea;;;;Final;18,13;;Final');
    expect(v.attempts('ana')).toEqual([{ l: 'Ronda 1', v: 18.13 }]);
    expect(v.attempts('cai')).toEqual([]);
  });
});
