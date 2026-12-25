import {
  ScoreIndex, athleteTotal, rankSubset, categoryResult, currentStandings, cutLine, heatRanking, rideLabels, roundRanking, formatCode, type Format, type HeatRef, type Need, type Outs, type OutStatus, type ResultRow, type Rules,
} from './scoring';
import { cleanPlan, computePlan, timeOn, type Block, type PlanItem, type PlanRound } from './schedule';
import { closeGaps, type Ranking } from './official';
import { regState } from './registration';
import { byCategory } from './season';
import type { CategoryRow, EventBundle, HeatRow, ResultDbRow, Role, RoundRow } from './types';

/** Fila del resultado oficial, tal como se publica. */
export interface OfficialRow { athlete_id: string; label: string; position: number | null; total: number; out: OutStatus | null; tied: boolean }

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
  /** Riders que entran en una ronda sin venir de la anterior. Si su ronda ya no existe, entran en la última. */
  entering(catId: string, roundIdx: number) {
    const last = this.rounds(catId).length - 1;
    return this.athletes(catId).filter(a => Math.min(a.entry_round ?? 0, last) === roundIdx);
  }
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
  /** Clasificación ahora mismo, de toda la categoría o de una subcategoría. finalPosition 0 = sin puesto. */
  standing(catId: string, division?: string | null): ResultRow[] {
    const only = (a: string) => division === undefined || this.division(a) === division;
    if (this.imported) return this.importedResult(catId).filter(r => only(r.athleteId));
    if (this.finished(catId)) return rankSubset(this.result(catId).filter(r => only(r.athleteId))).map(r => (r.hasScores ? r : { ...r, finalPosition: 0 }));
    return currentStandings(this.rules, fmtOf(this.category(catId)!), this.idx, this.heatRefs(catId), only);
  }
  /** Los tres primeros puestos, con todos los empatados. Quien no tiene puesto no sale. */
  podium(catId: string): ResultRow[] {
    const st = this.standing(catId);
    return st.some(r => r.hasScores) ? st.filter(r => !r.out && r.finalPosition > 0 && r.finalPosition <= 3) : [];
  }
  /** Rankings que tiene el evento. El oficial solo cuenta a los riders con DNI español. */
  get rankings(): Ranking[] { return this.b.event.two_rankings ? ['competicion', 'oficial'] : ['competicion']; }
  /** Clasificación de uno de los rankings. En el oficial, los demás no ocupan puesto. */
  ranking(which: Ranking, catId: string, division?: string | null): ResultRow[] {
    const rows = this.standing(catId, division);
    if (which === 'competicion') return rows;
    const ids = new Set(this.b.official);
    return closeGaps(rows.filter(r => ids.has(r.athleteId)), r => r.finalPosition).map(x => ({ ...x.row, finalPosition: x.position, tied: x.tied }));
  }
  /** Trasladado de otra aplicación: no tiene series y su resultado es el que se publicó allí. */
  get imported() { return this.b.event.imported; }
  /** Notas de un rider en un evento trasladado. */
  attempts(ath: string) { return this.b.imported?.find(r => r.athlete_id === ath)?.detail ?? []; }
  private importedResult(catId: string): ResultRow[] {
    return (this.b.imported ?? []).filter(r => r.category_id === catId)
      .sort((a, c) => (a.position ?? 1e9) - (c.position ?? 1e9) || this.athleteName(a.athlete_id).localeCompare(this.athleteName(c.athlete_id), 'es'))
      .map(r => ({
        athleteId: r.athlete_id, rides: [], total: Number(r.total ?? 0), counted: new Set<number>(), countedRuns: [], countedTricks: [], hasScores: r.position != null, out: r.out,
        position: r.position ?? 0, tied: r.tied, need: null, heatId: '', roundPosition: r.position ?? 0, roundIdx: this.rounds(catId).length - 1, finalPosition: r.position ?? 0,
      }));
  }
  status(): HeatRow['status'] {
    if (this.imported) return 'done';
    const hs = this.b.heats;
    if (hs.some(h => h.status === 'live')) return 'live';
    if (hs.length && hs.every(h => h.status === 'done')) return 'done';
    return 'scheduled';
  }
  /** Terminada: la última ronda está generada y no queda ninguna serie por acabar. */
  finished(catId: string) {
    if (this.imported) return true;
    const hs = this.heats(catId), last = this.rounds(catId).length - 1;
    return hs.some(h => this.roundIdx(h) === last) && hs.every(h => h.status === 'done');
  }
  /** Resultado de las categorías terminadas. Con subcategorías, cada rider puntúa en la suya. */
  official(): OfficialRow[] {
    return this.categories().filter(c => this.finished(c.id)).flatMap(c => {
      const res = this.result(c.id), divs = this.divisions(c.id);
      return (divs.length ? divs : [null]).flatMap(d => {
        const rows = divs.length ? rankSubset(res.filter(r => this.division(r.athleteId) === d)) : res;
        return rows.map(r => { const ranked = r.hasScores && !r.out; return { athlete_id: r.athleteId, label: d ?? c.name, position: ranked ? r.finalPosition : null, total: r.total, out: r.out ?? null, tied: ranked && r.tied }; });
      });
    });
  }
  /** Resultado provisional de las categorías empezadas, salvo las que ya tienen resultado oficial. */
  provisional(official: Set<string>): ResultDbRow[] {
    return this.categories().filter(c => !official.has(c.id)).flatMap(c => {
      const divs = this.divisions(c.id);
      return (divs.length ? divs : [undefined]).flatMap(d => this.standing(c.id, d).map(r => {
        const a = this.athlete(r.athleteId)!;
        return { event_id: c.event_id, category_id: c.id, athlete_id: a.id, label: d ?? c.name, position: r.finalPosition || null, total: r.total, out: r.out, tied: r.tied, provisional: true,
          athlete: { rider_id: a.rider_id, name: a.name, club: a.club } };
      }));
    });
  }
  /** Momento en el que está el evento, en una palabra. */
  stage(): { status: HeatRow['status']; text: string } {
    const s = this.status();
    if (s === 'live') return { status: s, text: 'En vivo' };
    if (this.b.event.results_at) return { status: 'done', text: 'Resultados publicados' };
    if (this.categories().length && this.categories().every(c => this.finished(c.id))) return { status: 'done', text: 'Completado' };
    if (this.b.heats.some(h => h.status === 'done')) return { status: 'scheduled', text: 'En curso' };
    return { status: 'scheduled', text: regState(this.b.event) === 'open' ? 'Inscripción abierta' : 'Programado' };
  }
  /** Rondas en el orden automático: primero las previas de todas las categorías y al final las finales. */
  private roundOrder(): RoundRow[] {
    const cats = this.categories();
    const pos = new Map(cats.map((c, i) => [c.id, i]));
    const left = (r: RoundRow) => this.rounds(r.category_id).length - 1 - r.idx;
    return this.b.rounds.filter(r => pos.has(r.category_id)).sort((a, c) => left(c) - left(a) || pos.get(a.category_id)! - pos.get(c.category_id)!);
  }
  get tracks() { return this.b.event.tracks ?? []; }
  trackName(i: number) { return this.tracks[i] || `Pista ${i + 1}`; }
  /** Bloques del cronograma guardado, o el automático si no se ha tocado. */
  plan(): PlanItem[] { return cleanPlan(this.b.event.schedule, this.roundOrder().map(r => r.id), this.tracks.length); }
  /** Orden automático, sin pausas, en un día y una pista. */
  agendaAuto(): PlanItem[] { return cleanPlan([], this.roundOrder().map(r => r.id), 1); }
  /** Cronograma con horas. Con items calcula un borrador sin guardar. */
  agenda(items: PlanItem[] = this.plan()): Block[] {
    const ev = this.b.event;
    const rounds = new Map(this.b.rounds.map((r): [string, PlanRound] => {
      const prev = this.b.rounds.find(x => x.category_id === r.category_id && x.idx === r.idx - 1);
      const riders = (prev?.advance ?? 0) + this.entering(r.category_id, r.idx).length;
      return [r.id, {
        id: r.id, minutes: this.category(r.category_id)?.heat_minutes ?? 10,
        heats: this.b.heats.filter(h => h.round_id === r.id).sort((a, c) => a.number - c.number),
        expected: Math.max(1, Math.ceil(riders / r.heat_size)),
      }];
    }));
    return computePlan(items, rounds, { startsOn: ev.starts_on, startTime: ev.start_time, changeover: ev.changeover_min });
  }
  /** Todas las series generadas, por día y hora. */
  schedule() {
    return this.agenda()
      .flatMap(b => b.heats.map(x => ({ heat: this.b.heats.find(h => h.id === x.id)!, start: x.start, day: b.day, track: b.track })))
      .map(x => ({ ...x, category: this.category(x.heat.category_id)! }))
      .sort((a, c) => a.day - c.day || a.start - c.start || a.track - c.track);
  }
  dayLabel(day: number, short = false) {
    return new Date(timeOn({ startsOn: this.b.event.starts_on, startTime: null, changeover: 0 }, day, '12:00')).toLocaleDateString('es-ES', short ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' });
  }
  division(ath: string) { return this.athlete(ath)?.division || null; }
  /** Subcategorías de la categoría, en el orden de la casa y, si no se conocen, en el de inscripción. Vacío si nadie tiene; null agrupa a los que quedan sin ella. */
  divisions(catId: string): (string | null)[] {
    const all = [...new Set(this.athletes(catId).map(a => a.division || null))];
    return all.some(Boolean) ? all.sort((a, b) => Number(a === null) - Number(b === null) || byCategory(a ?? '', b ?? '')) : [];
  }
  /** Turno que toca: el siguiente al que está en pista o, si no hay nadie, el primero sin notas. Salen todos en un ride antes de pasar al siguiente. */
  nextTurn(h: HeatRow): { a: string; r: number } | null {
    const outs = this.outs(h.id), aths = this.heatAthletes(h.id);
    const turns = rideLabels(this.heatFormat(h)).flatMap(l => aths.map(a => ({ a, r: l.i })));
    const can = (x: { a: string; r: number }) => !outs[x.a] && !this.idx.rideStatus(h.id, x.a, x.r)?.dns;
    if (h.clock) {
      const i = turns.findIndex(x => x.a === h.clock!.a && x.r === h.clock!.r);
      return turns.slice(i + 1).find(can) ?? null;
    }
    const scored = new Set(this.b.scores.filter(s => s.heat_id === h.id).map(s => `${s.athlete_id}|${s.ride}`));
    return turns.find(x => can(x) && !scored.has(`${x.a}|${x.r}`)) ?? null;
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
