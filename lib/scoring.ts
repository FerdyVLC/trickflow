// Lógica de puntuación de TrickFlow. Pura (sin red ni React) para poder probarla
// y reutilizarla en el cliente, en el servidor o en una función de base de datos.

export type RideType = 'R' | 'T';

export interface Format {
  runs: number;        // nº de runs por rider y serie
  tricks: number;      // nº de trucos sueltos por rider y serie
  countRuns: number;   // cuántas runs suman al total (las mejores)
  countTricks: number; // cuántos trucos suman al total (los mejores)
}

export interface Rules {
  judgeIds: string[];        // panel de la serie
  dropHighLow: boolean;      // excluir la más alta y la más baja (con 4+ jueces)
  requireApproval: boolean;  // el juez principal aprueba cada ride
  maxScore: number;          // 10 o 100 normalmente
}

export interface ScoreRow { heat_id: string; athlete_id: string; ride: number; judge_id: string; value: number }
export interface RideStatusRow { heat_id: string; athlete_id: string; ride: number; approved: boolean; dns: boolean }

export interface RideLabel { i: number; t: RideType; label: string; short: string }

export const PRESETS = {
  street: { name: 'Street (runs + trucos)', runs: 2, tricks: 3, countRuns: 1, countTricks: 1 },
  park: { name: 'Park / Vert / Bowl', runs: 3, tricks: 0, countRuns: 1, countTricks: 0 },
  besttrick: { name: 'Best trick', runs: 0, tricks: 5, countRuns: 0, countTricks: 2 },
  jam: { name: 'Jam', runs: 1, tricks: 0, countRuns: 1, countTricks: 0 },
} as const;
export type PresetKey = keyof typeof PRESETS;

export function rideLabels(f: Format): RideLabel[] {
  const out: RideLabel[] = [];
  for (let i = 0; i < f.runs; i++) out.push({ i, t: 'R', label: `Run ${i + 1}`, short: `R${i + 1}` });
  for (let k = 0; k < f.tricks; k++) out.push({ i: f.runs + k, t: 'T', label: `Truco ${k + 1}`, short: `T${k + 1}` });
  return out;
}

export function formatCode(f: Format): string {
  const p: string[] = [];
  if (f.runs) p.push(`${f.runs} run${f.runs > 1 ? 's' : ''} (cuenta${f.countRuns > 1 ? 'n' : ''} ${f.countRuns})`);
  if (f.tricks) p.push(`${f.tricks} truco${f.tricks > 1 ? 's' : ''} (cuenta${f.countTricks > 1 ? 'n' : ''} ${f.countTricks})`);
  return p.join(' + ');
}

/** Índice en memoria de notas y estados para consultas O(1). */
export class ScoreIndex {
  private scores = new Map<string, number>();
  private status = new Map<string, RideStatusRow>();
  constructor(scores: ScoreRow[] = [], statuses: RideStatusRow[] = []) {
    for (const s of scores) this.scores.set(ScoreIndex.k4(s.heat_id, s.athlete_id, s.ride, s.judge_id), Number(s.value));
    for (const r of statuses) this.status.set(ScoreIndex.k3(r.heat_id, r.athlete_id, r.ride), r);
  }
  static k4(h: string, a: string, r: number, j: string) { return `${h}|${a}|${r}|${j}`; }
  static k3(h: string, a: string, r: number) { return `${h}|${a}|${r}`; }
  score(h: string, a: string, r: number, j: string): number | null {
    const v = this.scores.get(ScoreIndex.k4(h, a, r, j));
    return v === undefined ? null : v;
  }
  rideStatus(h: string, a: string, r: number) { return this.status.get(ScoreIndex.k3(h, a, r)); }
}

export interface RideValue {
  dns: boolean;
  value: number;               // media del panel (0 si DNS)
  judgeScores: (number | null)[];
  complete: boolean;           // todos los jueces han puntuado
  final: boolean;              // cuenta para el total
}

const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
export const round2 = (v: number) => Math.round(v * 100) / 100;

export function rideValue(rules: Rules, idx: ScoreIndex, heat: string, ath: string, ride: number): RideValue | null {
  const st = idx.rideStatus(heat, ath, ride);
  if (st?.dns) return { dns: true, value: 0, judgeScores: [], complete: true, final: true };
  const judgeScores = rules.judgeIds.map(j => idx.score(heat, ath, ride, j));
  const got = judgeScores.filter((v): v is number => v !== null);
  if (!got.length) return null;
  const complete = got.length === rules.judgeIds.length;
  let used = [...got].sort((a, b) => a - b);
  if (rules.dropHighLow && complete && used.length >= 4) used = used.slice(1, -1);
  const final = rules.requireApproval ? !!st?.approved : complete;
  return { dns: false, value: round2(avg(used)), judgeScores, complete, final };
}

export interface AthleteTotal {
  athleteId: string;
  rides: (RideLabel & { v: RideValue | null })[];
  total: number;
  counted: Set<number>;
  countedRuns: number[];   // valores, de mayor a menor
  countedTricks: number[];
  hasScores: boolean;
}

export function athleteTotal(rules: Rules, f: Format, idx: ScoreIndex, heat: string, ath: string): AthleteTotal {
  const rides = rideLabels(f).map(l => ({ ...l, v: rideValue(rules, idx, heat, ath, l.i) }));
  const best = (t: RideType, n: number) => rides
    .filter(x => x.t === t && x.v && x.v.final && !x.v.dns)
    .sort((a, b) => b.v!.value - a.v!.value)
    .slice(0, n);
  const r = best('R', f.countRuns), t = best('T', f.countTricks);
  const total = round2([...r, ...t].reduce((s, x) => s + x.v!.value, 0));
  return {
    athleteId: ath,
    rides,
    total,
    counted: new Set([...r, ...t].map(x => x.i)),
    countedRuns: r.map(x => x.v!.value),
    countedTricks: t.map(x => x.v!.value),
    hasScores: rides.some(x => x.v),
  };
}

export type Need = { kind: 'win'; by: number } | { kind: 'need'; value: number } | { kind: 'comb'; target: number } | null;

export interface RankedRow extends AthleteTotal { position: number; need: Need }

/**
 * Clasificación de una serie. Para cada rider por detrás del líder calcula la nota
 * que necesitaría en UN ride más para superarle (sustituyendo su peor nota que cuenta
 * del tipo correspondiente). Si supera la nota máxima, necesita combinación.
 */
export function heatRanking(rules: Rules, f: Format, idx: ScoreIndex, heat: string, athleteIds: string[]): RankedRow[] {
  const rows = athleteIds.map(a => athleteTotal(rules, f, idx, heat, a));
  rows.sort((x, y) => y.total - x.total || Number(y.hasScores) - Number(x.hasScores));
  const leader = rows[0]?.total ?? 0;
  let pos = 0, prev: number | null = null;
  return rows.map((r, i) => {
    if (r.total !== prev) { pos = i + 1; prev = r.total; }
    let need: Need = null;
    if (i === 0) need = rows[1] ? { kind: 'win', by: round2(leader - rows[1].total) } : null;
    else {
      const opts: number[] = [];
      for (const [cnt, cs] of [[f.countRuns, r.countedRuns], [f.countTricks, r.countedTricks]] as const) {
        if (!cnt) continue;
        const base = cs.length < cnt ? r.total : r.total - cs[cs.length - 1];
        opts.push(leader - base + 0.01);
      }
      if (opts.length) {
        const n = round2(Math.min(...opts));
        need = n > rules.maxScore ? { kind: 'comb', target: round2(leader + 0.01) } : { kind: 'need', value: Math.max(0, n) };
      }
    }
    return { ...r, position: pos, need };
  });
}

export interface HeatRef { id: string; roundIdx: number; number: number; athleteIds: string[] }

export interface RoundRow extends RankedRow { heatId: string; roundPosition: number }

/** Tabla de la ronda: todas sus series juntas, ordenadas por total. */
export function roundRanking(rules: Rules, f: Format, idx: ScoreIndex, heats: HeatRef[], roundIdx: number): RoundRow[] {
  const rows = heats.filter(h => h.roundIdx === roundIdx)
    .flatMap(h => heatRanking(rules, f, idx, h.id, h.athleteIds).map(r => ({ ...r, heatId: h.id, roundPosition: 0 })));
  rows.sort((x, y) => y.total - x.total);
  let pos = 0, prev: number | null = null;
  rows.forEach((r, i) => { if (r.total !== prev) { pos = i + 1; prev = r.total; } r.roundPosition = pos; });
  return rows;
}

export interface ResultRow extends RoundRow { roundIdx: number; finalPosition: number }

/** Resultado de la categoría: primero la ronda más avanzada alcanzada, luego la nota. */
export function categoryResult(rules: Rules, f: Format, idx: ScoreIndex, heats: HeatRef[]): ResultRow[] {
  if (!heats.length) return [];
  const maxR = Math.max(...heats.map(h => h.roundIdx));
  const out: ResultRow[] = [];
  const seen = new Set<string>();
  for (let r = maxR; r >= 0; r--) {
    for (const row of roundRanking(rules, f, idx, heats, r)) {
      if (seen.has(row.athleteId)) continue;
      seen.add(row.athleteId);
      out.push({ ...row, roundIdx: r, finalPosition: 0 });
    }
  }
  let pos = 0, prev = '';
  out.forEach((r, i) => { const k = `${r.roundIdx}|${r.total}`; if (k !== prev) { pos = i + 1; prev = k; } r.finalPosition = pos; });
  return out;
}

/**
 * Reparte riders (mejor primero) en series en serpiente para equilibrarlas.
 * Dentro de cada serie el orden de salida es inverso: el mejor sale el último.
 */
export function snakeSeed<T>(ordered: T[], heatSize: number): T[][] {
  const size = Math.max(1, Math.floor(heatSize) || 1);
  const n = Math.max(1, Math.ceil(ordered.length / size));
  const groups: T[][] = Array.from({ length: n }, () => []);
  ordered.forEach((a, i) => {
    const forward = Math.floor(i / n) % 2 === 0;
    groups[forward ? i % n : n - 1 - (i % n)].push(a);
  });
  return groups.map(g => g.reverse());
}

/** Riders que pasan a la siguiente ronda según la tabla de la ronda. */
export function qualifiers(rules: Rules, f: Format, idx: ScoreIndex, heats: HeatRef[], roundIdx: number, advance: number): string[] {
  return roundRanking(rules, f, idx, heats, roundIdx).filter(r => r.hasScores).slice(0, advance).map(r => r.athleteId);
}

/** Valida una nota introducida por un juez (admite coma decimal, 1 decimal). */
export function parseScore(input: string, maxScore: number): number | null {
  const v = Number(String(input).trim().replace(',', '.'));
  if (!Number.isFinite(v) || v < 0 || v > maxScore) return null;
  return Math.round(v * 10) / 10;
}
