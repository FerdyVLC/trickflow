import type { OutStatus, PresetKey } from './scoring';
import type { PlanItem } from './schedule';

export type HeatStatus = 'scheduled' | 'live' | 'done';
export type Role = 'director' | 'head_judge' | 'judge';

export interface EventRow {
  id: string; owner_id: string; name: string; discipline: string; starts_on: string | null; start_time: string | null;
  place: string | null; max_score: number; drop_high_low: boolean; require_approval: boolean; hide_names: boolean;
  changeover_min: number; panel_size: number | null; published: boolean; created_at: string;
  schedule: PlanItem[]; tracks: string[];
  reg_open: boolean; reg_opens_at: string | null; reg_closes_at: string | null; reg_approval: boolean;
  reg_max_categories: number | null; reg_age_year: boolean; reg_info: string | null; reg_fields: RegField[];
  /** Cuándo se publicaron los resultados oficiales; null = sin publicar. */
  results_at: string | null;
  /** Viene de otra aplicación, sin series: cómo se puntuó allí. null = creado aquí. */
  imported: string | null;
  /** Campeonato oficial: además del ranking de la competición hay otro solo con riders con DNI español. */
  two_rankings: boolean;
}
/** Pregunta propia del formulario de inscripción. */
export interface RegField { id: string; label: string; required: boolean }
export interface MemberRow { event_id: string; user_id: string; role: Role; display_name: string }
export interface InviteRow { id: string; event_id: string; email: string; role: Role; display_name: string }
/** Email automático a alguien del evento. Sin fecha de envío ni de fallo, sigue en la cola. */
export interface EmailRow { to_email: string; registration_id: string | null; created_at: string; sent_at: string | null; failed_at: string | null }
export interface CategoryRow {
  id: string; event_id: string; name: string; position: number; preset: PresetKey; runs: number; tricks: number;
  count_runs: number; count_tricks: number; heat_minutes: number;
  max_run: number | null; max_trick: number | null;
  /** Segundos de una run para el cronómetro; null = sin cuenta atrás. */
  run_seconds: number | null;
  min_age: number | null; max_age: number | null; capacity: number | null;
}
export interface RoundRow {
  id: string; event_id: string; category_id: string; idx: number; name: string; heat_size: number; advance: number;
  /** Formato propio de la ronda; null = el de la categoría. */
  runs: number | null; tricks: number | null; count_runs: number | null; count_tricks: number | null;
}
export interface AthleteRow { id: string; event_id: string; category_id: string; name: string; club: string | null; seed: number;
  /** Subcategoría: compite en el mismo sorteo y tiene su propio resultado. */
  division: string | null;
  /** Ronda en la que entra; 0 = la primera. */
  entry_round: number;
  /** Ficha única del rider, la misma en todos los eventos del organizador. */
  rider_id: string | null }
/** Rider en pista. start: hora del servidor en ms, o null si está en pausa; left: ms que quedaban entonces; sec 0 = sin cuenta atrás. */
export interface Clock { a: string; r: number; sec: number; start: number | null; left: number }
export interface HeatRow { id: string; event_id: string; category_id: string; round_id: string; number: number; status: HeatStatus; started_at: string | null; ended_at: string | null; clock: Clock | null }
export interface HeatAthleteRow { heat_id: string; athlete_id: string; event_id: string; start_order: number; status: OutStatus | null }
export interface ScoreDbRow { heat_id: string; athlete_id: string; ride: number; judge_id: string; event_id: string; value: number }
export interface RideStatusDbRow { heat_id: string; athlete_id: string; ride: number; event_id: string; approved: boolean; dns: boolean }

/** Datos personales de una ficha: solo los lee quien la tiene. */
export interface RiderPrivate { birth: string | null; license: string | null; federation: string | null;
  /** DNI español: sí, no o sin indicar. No se guarda el número. */
  spanish_id: boolean | null }
export interface RiderRow { id: string; owner_id: string; name: string; club: string | null }
/** Nota de una ronda o truco en un resultado trasladado. j: la de cada juez, si se sabe. */
export interface Attempt { l: string; v: number | null; j?: number[] }
/** Resultado oficial publicado. */
export interface ResultDbRow {
  event_id: string; category_id: string; athlete_id: string; label: string; position: number | null; total: number | null; out: OutStatus | null; tied: boolean;
  /** Calculado con la competición en marcha: aún no es oficial. */
  provisional?: boolean;
  detail?: Attempt[] | null;
  athlete: { rider_id: string | null; name: string; club: string | null } | null;
}
export interface CircuitRow {
  id: string; owner_id: string; name: string; points: number[]; best_of: number | null; club_best: number | null; published: boolean; created_at: string;
  /** Clave de la categoría del evento: nombre con el que cuenta en el ranking, o null si no cuenta. */
  category_map: Record<string, string | null>;
  /** Puntos cuando compiten pocos, según cuántos son; con otro número se usa points. */
  points_small: Record<string, number[]>;
  /** Liga oficial: además del ranking de la competición hay otro solo con riders con DNI español. */
  two_rankings: boolean;
}
export interface CircuitEventRow { circuit_id: string; event_id: string; weight: number; event: Pick<EventRow, 'id' | 'name' | 'starts_on' | 'start_time' | 'schedule' | 'results_at' | 'imported' | 'published'> | null }

export type EntryStatus = 'pending' | 'confirmed' | 'waitlist' | 'cancelled';
/** Datos privados: solo los lee el director. */
export interface RegistrationRow {
  id: string; event_id: string; name: string; club: string | null; birth: string; email: string; phone: string | null; guardian: string | null;
  answers: Record<string, string>; paid: boolean; created_at: string;
  /** Lo que respondió sobre su DNI español; null = no se preguntó. */
  spanish_id: boolean | null;
  entries: { category_id: string; status: EntryStatus; athlete_id: string | null; n: number }[];
}
/** Lo que ve quien tiene el enlace privado de su inscripción. */
export interface RegistrationStatus {
  event_id: string; name: string; paid: boolean;
  entries: { category_id: string; category: string; status: EntryStatus; drawn: boolean; place: number | null }[];
}

export interface EventBundle {
  event: EventRow;
  members: MemberRow[];
  categories: CategoryRow[];
  rounds: RoundRow[];
  athletes: AthleteRow[];
  heats: HeatRow[];
  heatAthletes: HeatAthleteRow[];
  scores: ScoreDbRow[];
  rideStatus: RideStatusDbRow[];
  /** Resultado publicado de un evento trasladado; en los demás sale de las series. */
  imported?: Omit<ResultDbRow, 'athlete'>[];
  /** Riders que puntúan en el ranking oficial, si el evento lo tiene. */
  official?: string[];
}
