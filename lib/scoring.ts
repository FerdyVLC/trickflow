// Lógica de puntuación de TrickFlow. Pura (sin red ni React) para poder probarla
// y reutilizarla en el cliente, en el servidor o en una función de base de datos.

export type RideType = 'R' | 'T';

export interface Format {
  runs: number;        // nº de runs por rider y serie
  tricks: number;      // nº de trucos sueltos por rider y serie
  countRuns: number;   // cuántas runs suman al total (las mejores)
  countTricks: number; // cuántos trucos suman al total (los mejores)
  maxRun?: number | null;   // nota máxima de una run; sin valor, la del evento
  maxTrick?: number | null; // nota máxima de un truco; sin valor, la del evento
}

export interface Rules {
  judgeIds: string[];        // panel de la serie
  dropHighLow: boolean;      // excluir la más alta y la más baja (con 4+ jueces)
  requireApproval: boolean;  // el juez principal aprueba cada ride
  maxScore: number;          // 10 o 100 normalmente
  panelSize?: number | null; // jueces necesarios para que una nota cuente; sin valor, todo el panel
}

export interface ScoreRow { heat_id: string; athlete_id: string; ride: number; judge_id: string; value: number }
export interface RideStatusRow { heat_id: string; athlete_id: string; ride: number; approved: boolean; dns: boolean }

/** Rider fuera del resultado: no salió, no terminó o descalificado. */
export type OutStatus = 'dns' | 'dnf' | 'dsq';
export type Outs = Record<string, OutStatus | null | undefined>;
export const OUT_LABEL: Record<OutStatus, string> = { dns: 'DNS', dnf: 'DNF', dsq: 'DSQ' };

export const maxFor = (rules: Rules, f: Format, t: RideType) => (t === 'R' ? f.maxRun : f.maxTrick) ?? rules.maxScore;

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
  complete: boolean;           // han puntuado los jueces necesarios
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
  const complete = got.length >= (rules.panelSize || rules.judgeIds.length);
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
  out: OutStatus | null;   // con valor, no tiene puesto
}

export function athleteTotal(rules: Rules, f: Format, idx: ScoreIndex, heat: string, ath: string, out?: OutStatus | null): AthleteTotal {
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
    // Si no salió en ningún ride, es un DNS aunque nadie lo haya marcado
    out: out ?? (rides.length > 0 && rides.every(x => x.v?.dns) ? 'dns' : null),
  };
}

export type Need = { kind: 'win'; by: number } | { kind: 'need'; value: number; ride: RideType } | { kind: 'comb'; target: number } | null;

/** position 0 = fuera del resultado; tied = comparte puesto con otro rider con nota. */
export interface RankedRow extends AthleteTotal { position: number; tied: boolean; need: Need }

/** Numera filas ya ordenadas (los riders fuera del resultado, al final) y marca los empates. */
function place<T extends AthleteTotal>(rows: T[], group: (r: T) => string = () => ''): { pos: number; tied: boolean }[] {
  const key = (r: T) => `${group(r)}|${r.total}`;
  const count = new Map<string, number>();
  for (const r of rows) if (!r.out && r.hasScores) count.set(key(r), (count.get(key(r)) ?? 0) + 1);
  let n = 0, pos = 0, prev: string | null = null;
  return rows.map(r => {
    if (r.out) return { pos: 0, tied: false };
    n++;
    if (key(r) !== prev) { pos = n; prev = key(r); }
    return { pos, tied: r.hasScores && count.get(key(r))! > 1 };
  });
}

const byTotal = (x: AthleteTotal, y: AthleteTotal) =>
  Number(!!x.out) - Number(!!y.out) || y.total - x.total || Number(y.hasScores) - Number(x.hasScores);

/**
 * Clasificación de una serie. Para cada rider por detrás del líder calcula la nota
 * que necesitaría en UN ride más para superarle (sustituyendo su peor nota que cuenta
 * del tipo correspondiente). Solo valen las opciones que caben en la nota máxima de
 * su tipo; si no cabe ninguna, necesita combinación.
 */
export function heatRanking(rules: Rules, f: Format, idx: ScoreIndex, heat: string, athleteIds: string[], outs: Outs = {}): RankedRow[] {
  const rows = athleteIds.map(a => athleteTotal(rules, f, idx, heat, a, outs[a])).sort(byTotal);
  const places = place(rows);
  const leader = rows[0]?.total ?? 0;
  return rows.map((r, i) => {
    let need: Need = null;
    // Con empate en cabeza no gana nadie todavía: basta con la marca de empate
    if (r.out || (places[i].tied && places[i].pos === 1)) need = null;
    else if (i === 0) need = rows[1] && !rows[1].out ? { kind: 'win', by: round2(leader - rows[1].total) } : null;
    else {
      const opts: { value: number; ride: RideType; fits: boolean }[] = [];
      for (const [cnt, cs, ride] of [[f.countRuns, r.countedRuns, 'R'], [f.countTricks, r.countedTricks, 'T']] as const) {
        if (!cnt) continue;
        const base = cs.length < cnt ? r.total : r.total - cs[cs.length - 1];
        const value = Math.max(0, round2(leader - base + 0.01));
        opts.push({ value, ride, fits: value <= maxFor(rules, f, ride) });
      }
      const best = opts.filter(o => o.fits).sort((x, y) => x.value - y.value)[0];
      if (best) need = { kind: 'need', value: best.value, ride: best.ride };
      else if (opts.length) need = { kind: 'comb', target: round2(leader + 0.01) };
    }
    return { ...r, position: places[i].pos, tied: places[i].tied, need };
  });
}

/** format: el de la ronda si es distinto al de la categoría. outs: riders fuera del resultado en esa serie. */
export interface HeatRef { id: string; roundIdx: number; number: number; athleteIds: string[]; format?: Format; outs?: Outs }

export interface RoundRow extends RankedRow { heatId: string; roundPosition: number }

/** Tabla de la ronda: todas sus series juntas, ordenadas por total. */
export function roundRanking(rules: Rules, f: Format, idx: ScoreIndex, heats: HeatRef[], roundIdx: number): RoundRow[] {
  const rows = heats.filter(h => h.roundIdx === roundIdx)
    .flatMap(h => heatRanking(rules, h.format ?? f, idx, h.id, h.athleteIds, h.outs).map(r => ({ ...r, heatId: h.id, roundPosition: 0 })))
    .sort(byTotal);
  const places = place(rows);
  return rows.map((r, i) => ({ ...r, roundPosition: places[i].pos, tied: places[i].tied }));
}

export interface ResultRow extends RoundRow { roundIdx: number; finalPosition: number }

/**
 * Resultado de la categoría: primero la ronda más avanzada alcanzada, luego la nota.
 * Los riders fuera del resultado van al final de su ronda, sin puesto y sin ocupar uno.
 */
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
  return rankSubset(out);
}

/** Vuelve a numerar una parte del resultado, por ejemplo los riders de una subcategoría. */
export function rankSubset(rows: ResultRow[]): ResultRow[] {
  const places = place(rows, r => String(r.roundIdx));
  return rows.map((r, i) => ({ ...r, finalPosition: places[i].pos, tied: places[i].tied }));
}

/**
 * Clasificación en cualquier momento de la competición. finalPosition 0 = aún sin puesto.
 * Quien ya está en una ronda pero todavía no tiene nota va detrás de los que sí la tienen y delante de los
 * eliminados, en el orden en que quedó en las rondas anteriores.
 * only: para clasificar solo una parte, por ejemplo una subcategoría.
 */
export function currentStandings(rules: Rules, f: Format, idx: ScoreIndex, heats: HeatRef[], only: (athleteId: string) => boolean = () => true): ResultRow[] {
  const rows = rankSubset(categoryResult(rules, f, idx, heats).filter(r => only(r.athleteId)));
  const out: ResultRow[] = [];
  let placed = 0;
  for (const round of [...new Set(rows.map(r => r.roundIdx))]) {
    const own = rows.filter(r => r.roundIdx === round), scored = own.filter(r => r.hasScores && !r.out), waiting = own.filter(r => !r.hasScores && !r.out);
    out.push(...scored);
    placed += scored.length;
    if (round > 0 && waiting.length) {
      const before = new Map(currentStandings(rules, f, idx, heats.filter(h => h.roundIdx < round), only).map(r => [r.athleteId, r.finalPosition || Infinity]));
      const prev = (r: ResultRow) => before.get(r.athleteId) ?? Infinity; // sin puesto previo: entró directo en esta ronda
      waiting.sort((a, b) => (prev(a) === prev(b) ? 0 : prev(a) - prev(b)));
      let pos = 0;
      waiting.forEach((r, i) => { if (!i || prev(r) !== prev(waiting[i - 1])) pos = placed + i + 1; out.push({ ...r, finalPosition: pos }); });
      placed += waiting.length;
    } else out.push(...waiting.map(r => ({ ...r, finalPosition: 0 })));
    out.push(...own.filter(r => r.out));
  }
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

/**
 * Riders que pasan a la siguiente ronda según la tabla de la ronda.
 * Si hay un empate justo en el corte, sure son los que pasan seguro y tied los empatados
 * que se disputan las places plazas que quedan: lo decide el director, nunca el orden de la lista.
 */
export function cutLine(rules: Rules, f: Format, idx: ScoreIndex, heats: HeatRef[], roundIdx: number, advance: number): { sure: string[]; tied: string[]; places: number } {
  const rows = roundRanking(rules, f, idx, heats, roundIdx).filter(r => r.hasScores && !r.out);
  const last = rows[advance - 1], first = rows[advance];
  if (!last || !first || last.total !== first.total) return { sure: rows.slice(0, advance).map(r => r.athleteId), tied: [], places: 0 };
  const sure = rows.filter(r => r.total > last.total).map(r => r.athleteId);
  return { sure, tied: rows.filter(r => r.total === last.total).map(r => r.athleteId), places: advance - sure.length };
}

/** Elegidos válidos para deshacer un empate en el corte: tantos como plazas quedan o todos los empatados. */
export const tieSolved = (cut: { tied: string[]; places: number }, picked: string[]) =>
  !cut.tied.length || picked.length === cut.places || picked.length === cut.tied.length;

/**
 * Tamaño de serie para la ronda siguiente. Si pasan más riders de los previstos porque se clasifica
 * a todos los empatados, las series crecen: una final no se parte en dos por un empate.
 */
export function heatSizeFor(size: number, planned: number, riders: number): number {
  if (riders <= planned) return size;
  return Math.max(size, Math.ceil(riders / Math.max(1, Math.ceil(planned / size))));
}

export interface RideWarning { missing: string[]; spread: number | null }

/** Avisos para el juez principal: jueces que faltan por puntuar y diferencias de más del 15 % de la escala. */
export function rideWarning(rules: Rules, f: Format, t: RideType, v: RideValue | null): RideWarning | null {
  if (!v || v.dns) return null;
  const got = v.judgeScores.filter((x): x is number => x !== null);
  const missing = v.complete ? [] : rules.judgeIds.filter((_, i) => v.judgeScores[i] === null);
  const diff = round2(Math.max(...got) - Math.min(...got));
  const spread = diff > maxFor(rules, f, t) * 0.15 ? diff : null;
  return missing.length || spread !== null ? { missing, spread } : null;
}

/** Valida una nota introducida por un juez (admite coma decimal, 1 decimal). */
export function parseScore(input: string, maxScore: number): number | null {
  const v = Number(String(input).trim().replace(',', '.'));
  if (!Number.isFinite(v) || v < 0 || v > maxScore) return null;
  return Math.round(v * 10) / 10;
}
