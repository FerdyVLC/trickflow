import { describe, expect, it } from 'vitest';
import { EventView } from '../lib/derive';
import { eventNotices, type EventExtras } from '../lib/notices';
import type { EventBundle, HeatStatus } from '../lib/types';

const NOW = Date.parse('2026-12-25T12:00:00');
/** Un evento con una categoría de dos rondas, dos riders, dos jueces y una serie. */
function make(p: { event?: object; heat?: HeatStatus | null; b?: Partial<Record<keyof EventBundle, unknown>>; scores?: [string, string, number][] } = {}) {
  const heat = p.heat === undefined ? 'live' : p.heat;
  return new EventView({
    event: { id: 'e', owner_id: 'dir', starts_on: '2026-12-25', start_time: '10:00', max_score: 100, panel_size: null, drop_high_low: false, require_approval: false, published: true, changeover_min: 2, schedule: [], tracks: [], results_at: null, imported: null, reg_open: false, two_rankings: false, ...p.event },
    members: [{ event_id: 'e', user_id: 'j1', role: 'judge', display_name: 'Ana' }, { event_id: 'e', user_id: 'j2', role: 'judge', display_name: 'Bea' }, { event_id: 'e', user_id: 'hj', role: 'head_judge', display_name: 'Cai' }],
    categories: [{ id: 'c', event_id: 'e', name: 'Open', position: 1, preset: 'street', runs: 1, tricks: 0, count_runs: 1, count_tricks: 0, heat_minutes: 5, max_run: null, max_trick: null }],
    rounds: [{ id: 'r0', category_id: 'c', idx: 0, name: 'Semifinal', heat_size: 4, advance: 1, runs: null }, { id: 'r1', category_id: 'c', idx: 1, name: 'Final', heat_size: 4, advance: 0, runs: null }],
    athletes: [{ id: 'a', category_id: 'c', name: 'Leo', seed: 1, entry_round: 0 }, { id: 'b', category_id: 'c', name: 'Mia', seed: 2, entry_round: 0 }],
    heats: heat ? [{ id: 'h', category_id: 'c', round_id: 'r0', number: 1, status: heat, started_at: heat === 'scheduled' ? null : '2026-12-25T11:00:00', ended_at: null }] : [],
    heatAthletes: heat ? [{ heat_id: 'h', athlete_id: 'a', start_order: 1, status: null }, { heat_id: 'h', athlete_id: 'b', start_order: 2, status: null }] : [],
    scores: (p.scores ?? []).map(([judge_id, athlete_id, value]) => ({ heat_id: 'h', athlete_id, ride: 0, judge_id, event_id: 'e', value })),
    rideStatus: [], ...p.b,
  } as unknown as EventBundle);
}
const see = (v: EventView, who?: string, x?: Partial<EventExtras>) => eventNotices(v, who, x ? { pending: 0, invited: 0, unmarked: 0, results: null, ...x } : null, NOW).map(n => `${n.kind}: ${n.text}`);
const full: [string, string, number][] = [['j1', 'a', 80], ['j2', 'a', 80], ['j1', 'b', 70], ['j2', 'b', 70]];

describe('avisos de un evento', () => {
  it('el público solo ve qué sucede', () => {
    expect(see(make())).toEqual(['now: en marcha Open, Semifinal.']);
    expect(see(make({ heat: null, event: { starts_on: null } }))).toEqual(['now: evento en preparación, sin fecha.']);
  });
  it('a cada juez le dice las notas que le quedan', () => {
    const v = make({ scores: [['j1', 'a', 80]] });
    expect(see(v, 'j1')).toContain('missing: enviar 1 nota de Open, Semifinal.');
    expect(see(v, 'j2')).toContain('missing: enviar 2 notas de Open, Semifinal.');
    expect(see(make({ scores: full }), 'j1')).toHaveLength(1);
  });
  it('con todo en orden el director solo ve qué sucede', () => { expect(see(make({ scores: full }), 'dir')).toEqual(['now: en marcha Open, Semifinal.']); });
  it('dice qué falta para prepararlo', () => {
    expect(see(make({ heat: null, event: { starts_on: null }, b: { categories: [], rounds: [], athletes: [], members: [] } }), 'dir')).toEqual(['now: evento en preparación, sin fecha.', 'missing: poner la fecha del evento.', 'missing: crear las categorías.']);
    expect(see(make({ heat: null, b: { members: [] } }), 'dir', { pending: 2 })).toEqual(['now: el evento es hoy a las 10:00.', 'missing: invitar a los jueces.', 'missing: revisar 2 inscripciones.', 'missing: hacer el sorteo de Open.']);
    expect(see(make({ heat: null, b: { members: [] } }), 'dir', { invited: 1 })[1]).toContain('1 persona invitada aún no se ha registrado');
  });
  it('con la inscripción abierta no pide riders ni sorteo', () => { expect(see(make({ heat: null, event: { reg_open: true } }), 'dir')).toEqual(['now: el evento es hoy a las 10:00. Inscripción abierta.']); });
  it('avisa de notas que no cuentan y de series sin notas', () => {
    expect(see(make({ heat: 'done', scores: full.slice(0, 3) }), 'hj')).toContain('problem: Open, Semifinal ha terminado y 1 nota no cuenta porque falta puntuar a Bea.');
    expect(see(make({ heat: 'done' }), 'hj')).toContain('problem: Open, Semifinal ha terminado sin ninguna nota.');
    expect(see(make({ event: { panel_size: 3 } }), 'hj')[1]).toContain('hacen falta 3 jueces');
    expect(see(make({ scores: full, event: { require_approval: true } }), 'hj')[1]).toContain('aprobar 2 notas de Open, Semifinal.');
  });
  it('pide la ronda siguiente o que se resuelva el empate', () => {
    expect(see(make({ heat: 'done', scores: full }), 'dir')).toContain('missing: generar la ronda Final de Open.');
    expect(see(make({ heat: 'done', scores: full.map(([j, a]) => [j, a, 80]) }), 'dir')).toContain('problem: hay un empate en el corte de Open. Elige quién pasa a Final.');
  });
  it('avisa de quien se apuntó después del sorteo', () => {
    const v = make({ scores: full });
    const w = new EventView({ ...v.b, athletes: [...v.b.athletes, { ...v.b.athletes[0], id: 'z', name: 'Noa' }] });
    expect(see(w, 'dir')).toContain('problem: Noa no está en ninguna serie de Open.');
  });
  it('al terminar pide publicar, y otra vez si cambia', () => {
    const one = [{ id: 'r0', category_id: 'c', idx: 0, name: 'Final', heat_size: 4, advance: 0, runs: null }];
    expect(see(make({ heat: 'done', scores: full, b: { rounds: one } }), 'dir')).toEqual(['now: todas las series han terminado.', 'missing: publicar los resultados.']);
    const v = make({ heat: 'done', scores: full, event: { results_at: '2026-12-25T11:30:00' }, b: { rounds: one } });
    const saved = v.official().map(r => ({ ...r, event_id: 'e', category_id: 'c', athlete: null }));
    expect(see(v, 'dir', { results: saved })).toEqual(['now: evento terminado, con los resultados publicados.']);
    expect(see(v, 'dir', { results: [{ ...saved[0], total: 1 }, saved[1]] })[1]).toContain('publicar otra vez');
  });
  it('avisa si la fecha pasó o el directo es privado', () => {
    expect(see(make({ heat: null, event: { starts_on: '2026-12-01' } }), 'dir')[1]).toContain('problem: la fecha ya ha pasado y el evento no está terminado');
    expect(see(make({ scores: full, event: { published: false } }), 'dir')[1]).toContain('el evento es privado');
  });
  it('nada pendiente en un evento trasladado', () => { expect(see(make({ heat: null, event: { imported: 'x' } }), 'dir')).toHaveLength(1); });
});
