import {
  ScoreIndex, athleteTotal, categoryResult, cutLine, heatRanking, roundRanking, formatCode, type Format, type HeatRef, type Need, type Outs, type Rules,
} from './scoring';
import type { CategoryRow, EventBundle, HeatRow, Role, RoundRow } from './types';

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
      panelSize: b.event.panel_size,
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
    return this.heats(catId).map(h => ({ id: h.id, roundIdx: this.roundIdx(h), number: h.number, athleteIds: this.heatAthletes(h.id), format: this.heatFormat(h), outs: this.outs(h.id) }));
  }
  /** Formato con el que se puntúa una serie: el de su ronda o, si no tiene, el de la categoría. */
  heatFormat(h: HeatRow): Format { return fmtOf(this.category(h.category_id)!, this.b.rounds.find(r => r.id === h.round_id)); }
  /** Formatos de la categoría en una línea; si cambian entre rondas, los nombra. */
  formatText(catId: string) {
    const c = this.category(catId)!, rs = this.rounds(catId);
    const codes = rs.map(r => formatCode(fmtOf(c, r)));
    return new Set(codes).size > 1 ? rs.map((r, i) => `${r.name}: ${codes[i]}`).join(' · ') : codes[0] ?? formatCode(fmtOf(c));
  }
  outs(heatId: string): Outs { return Object.fromEntries(this.b.heatAthletes.filter(x => x.heat_id === heatId).map(x => [x.athlete_id, x.status])); }
  total(h: HeatRow, ath: string) { return athleteTotal(this.rules, this.heatFormat(h), this.idx, h.id, ath, this.outs(h.id)[ath]); }
  cutLine(catId: string, roundIdx: number, advance: number) { return cutLine(this.rules, fmtOf(this.category(catId)!), this.idx, this.heatRefs(catId), roundIdx, advance); }
  heatName(h: HeatRow) {
    const r = this.b.rounds.find(x => x.id === h.round_id);
    const n = this.b.heats.filter(x => x.round_id === h.round_id).length;
    return (r?.name ?? 'Ronda') + (n > 1 ? ` · Serie ${h.number}` : '');
  }
  heatRanking(h: HeatRow) { return heatRanking(this.rules, this.heatFormat(h), this.idx, h.id, this.heatAthletes(h.id), this.outs(h.id)); }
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

export function fmtOf(c: CategoryRow, r?: RoundRow): Format {
  const own = r?.runs != null ? r as { runs: number; tricks: number; count_runs: number; count_tricks: number } : c;
  return {
    runs: own.runs, tricks: own.tricks, countRuns: own.count_runs, countTricks: own.count_tricks,
    maxRun: c.max_run == null ? null : Number(c.max_run), maxTrick: c.max_trick == null ? null : Number(c.max_trick),
  };
}

/** «Gana por», «Necesita» o combinación. Con runs y trucos dice en cuál, porque pueden puntuarse sobre escalas distintas. */
export function needText(need: Need, f: Format): string {
  if (!need) return '';
  if (need.kind === 'win') return `Gana por ${fmt2(need.by)}`;
  if (need.kind === 'comb') return `Combinación: ${fmt2(need.target)}`;
  return `Necesita ${fmt2(need.value)}${f.countRuns && f.countTricks ? (need.ride === 'R' ? ' en run' : ' en truco') : ''}`;
}

export const fmt2 = (v: number | null | undefined) =>
  v == null ? '–' : (Math.round(v * 100) / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmt1 = (v: number | null | undefined) =>
  v == null ? '–' : (Math.round(v * 10) / 10).toLocaleString('es-ES', { maximumFractionDigits: 1 });
export const hm = (ms: number) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const HEAT_LABEL = { scheduled: 'Programada', live: 'En vivo', done: 'Completada' } as const;
export const EVENT_LABEL = { scheduled: 'Programado', live: 'En vivo', done: 'Completado' } as const;
export const DISCIPLINES = ['Roller Freestyle', 'Scooter', 'Skateboard', 'BMX'];
