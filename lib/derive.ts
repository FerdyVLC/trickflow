import {
  ScoreIndex, categoryResult, heatRanking, roundRanking, type Format, type HeatRef, type Rules,
} from './scoring';
import type { CategoryRow, EventBundle, HeatRow, Role } from './types';

/** Vista calculada de un evento: índices y atajos usados por todas las pantallas. */
export class EventView {
  readonly idx: ScoreIndex;
  readonly rules: Rules;
  constructor(readonly b: EventBundle) {
    this.idx = new ScoreIndex(b.scores, b.rideStatus);
    const panel = b.members.filter(m => m.role === 'judge').sort((x, y) => x.display_name.localeCompare(y.display_name));
    this.rules = {
      judgeIds: panel.map(m => m.user_id),
      dropHighLow: b.event.drop_high_low,
      requireApproval: b.event.require_approval,
      maxScore: Number(b.event.max_score),
    };
  }
  get panel() { return this.b.members.filter(m => m.role === 'judge').sort((x, y) => x.display_name.localeCompare(y.display_name)); }
  judgeName(id: string) { return this.b.members.find(m => m.user_id === id)?.display_name || 'Juez'; }
  roleOf(userId: string | null | undefined): Role | null {
    if (!userId) return null;
    if (this.b.event.owner_id === userId) return 'director';
    return this.b.members.find(m => m.user_id === userId)?.role ?? null;
  }
  categories() { return [...this.b.categories].sort((a, c) => a.position - c.position || a.name.localeCompare(c.name)); }
  category(id: string) { return this.b.categories.find(c => c.id === id); }
  rounds(catId: string) { return this.b.rounds.filter(r => r.category_id === catId).sort((a, c) => a.idx - c.idx); }
  athletes(catId: string) { return this.b.athletes.filter(a => a.category_id === catId).sort((a, c) => a.seed - c.seed); }
  athleteName(id: string) { return this.b.athletes.find(a => a.id === id)?.name ?? '—'; }
  athlete(id: string) { return this.b.athletes.find(a => a.id === id); }
  heatAthletes(heatId: string) {
    return this.b.heatAthletes.filter(h => h.heat_id === heatId).sort((a, c) => a.start_order - c.start_order).map(h => h.athlete_id);
  }
  roundIdx(h: HeatRow) { return this.b.rounds.find(r => r.id === h.round_id)?.idx ?? 0; }
  heats(catId: string) {
    return this.b.heats.filter(h => h.category_id === catId).sort((a, c) => this.roundIdx(a) - this.roundIdx(c) || a.number - c.number);
  }
  heatRefs(catId: string): HeatRef[] {
    return this.heats(catId).map(h => ({ id: h.id, roundIdx: this.roundIdx(h), number: h.number, athleteIds: this.heatAthletes(h.id) }));
  }
  heatName(h: HeatRow) {
    const r = this.b.rounds.find(x => x.id === h.round_id);
    const n = this.b.heats.filter(x => x.round_id === h.round_id).length;
    return (r?.name ?? 'Ronda') + (n > 1 ? ` · Serie ${h.number}` : '');
  }
  heatRanking(h: HeatRow) { return heatRanking(this.rules, fmtOf(this.category(h.category_id)!), this.idx, h.id, this.heatAthletes(h.id)); }
  roundRanking(catId: string, roundIdx: number) { return roundRanking(this.rules, fmtOf(this.category(catId)!), this.idx, this.heatRefs(catId), roundIdx); }
  result(catId: string) { return categoryResult(this.rules, fmtOf(this.category(catId)!), this.idx, this.heatRefs(catId)); }
  status(): HeatRow['status'] {
    const hs = this.b.heats;
    if (hs.some(h => h.status === 'live')) return 'live';
    if (hs.length && hs.every(h => h.status === 'done')) return 'done';
    return 'scheduled';
  }
  /** Orden y hora estimada de cada serie: primero las rondas previas de todas las categorías. */
  schedule() {
    const cats = this.categories();
    const pos = new Map(cats.map((c, i) => [c.id, i]));
    const dist = (h: HeatRow) => this.rounds(h.category_id).length - 1 - this.roundIdx(h);
    const hs = this.b.heats.filter(h => pos.has(h.category_id))
      .sort((a, c) => dist(c) - dist(a) || pos.get(a.category_id)! - pos.get(c.category_id)! || a.number - c.number);
    const ev = this.b.event;
    let t = new Date(`${ev.starts_on ?? new Date().toLocaleDateString('sv')}T${(ev.start_time ?? '10:00').slice(0, 5)}`).getTime();
    if (Number.isNaN(t)) t = Date.now();
    return hs.map(h => {
      const c = this.category(h.category_id)!;
      const st = h.started_at ? Date.parse(h.started_at) : t;
      const en = h.ended_at ? Date.parse(h.ended_at) : st + c.heat_minutes * 60000;
      t = Math.max(t, en) + ev.changeover_min * 60000;
      return { heat: h, category: c, start: st };
    });
  }
}

export function fmtOf(c: CategoryRow): Format {
  return { runs: c.runs, tricks: c.tricks, countRuns: c.count_runs, countTricks: c.count_tricks };
}

export const fmt2 = (v: number | null | undefined) =>
  v == null ? '–' : (Math.round(v * 100) / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmt1 = (v: number | null | undefined) =>
  v == null ? '–' : (Math.round(v * 10) / 10).toLocaleString('es-ES', { maximumFractionDigits: 1 });
export const hm = (ms: number) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const HEAT_LABEL = { scheduled: 'Programada', live: 'En vivo', done: 'Completada' } as const;
export const EVENT_LABEL = { scheduled: 'Programado', live: 'En vivo', done: 'Completado' } as const;
export const DISCIPLINES = ['Roller Freestyle', 'Scooter', 'Skateboard', 'BMX'];
