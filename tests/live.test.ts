import { describe, expect, it } from 'vitest';
import { EventView } from '../lib/derive';
import { pace } from '../lib/live';
import { hideJudges } from '../lib/snapshot';
import type { EventBundle, MemberRow, ScoreDbRow } from '../lib/types';

const member = (user_id: string, role: MemberRow['role'], display_name: string): MemberRow => ({ event_id: 'e', user_id, role, display_name });
const score = (judge_id: string, value: number): ScoreDbRow => ({ heat_id: 'h', athlete_id: 'a', ride: 0, judge_id, event_id: 'e', value });

describe('copia para el público', () => {
  const members = [member('u-zoe', 'judge', 'Zoe'), member('u-dir', 'director', 'Dani'), member('u-ana', 'judge', 'Ana')];
  const out = hideJudges(members, [score('u-zoe', 80), score('u-ana', 70), score('u-fuera', 10)]);
  it('no lleva nombres ni cuentas de jueces ni del equipo', () => {
    expect(JSON.stringify(out)).not.toMatch(/u-|Zoe|Ana|Dani/);
    expect(out.members).toHaveLength(2);
  });
  it('mantiene el orden del panel y las notas que cuentan', () => {
    const panel = new EventView({ event: { max_score: 100 }, ...out, categories: [], rounds: [], athletes: [], heats: [], heatAthletes: [], rideStatus: [] } as unknown as EventBundle).rules.judgeIds;
    expect(panel.map(j => out.scores.find(s => s.judge_id === j)?.value)).toEqual([70, 80]);
    expect(out.scores).toHaveLength(2);
  });
});

describe('ritmo de actualización', () => {
  const b = (status: string, results_at: string | null) => ({ event: { results_at }, heats: [{ status }] }) as unknown as EventBundle;
  it('pregunta a menudo en directo y casi nada con resultados oficiales', () => {
    expect(pace(b('live', null))).toBeLessThan(pace(b('scheduled', null)));
    expect(pace(b('done', null))).toBeLessThan(pace(b('done', '2026-12-25')));
    expect(pace(b('live', '2026-12-25'))).toBe(pace(b('live', null)));
  });
});
