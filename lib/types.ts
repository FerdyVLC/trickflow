import type { OutStatus, PresetKey } from './scoring';

export type HeatStatus = 'scheduled' | 'live' | 'done';
export type Role = 'director' | 'head_judge' | 'judge';

export interface EventRow {
  id: string; owner_id: string; name: string; discipline: string; starts_on: string | null; start_time: string | null;
  place: string | null; max_score: number; drop_high_low: boolean; require_approval: boolean; hide_names: boolean;
  changeover_min: number; panel_size: number | null; published: boolean; created_at: string;
}
export interface MemberRow { event_id: string; user_id: string; role: Role; display_name: string }
export interface InviteRow { id: string; event_id: string; email: string; role: Role; display_name: string }
export interface CategoryRow {
  id: string; event_id: string; name: string; position: number; preset: PresetKey; runs: number; tricks: number;
  count_runs: number; count_tricks: number; heat_minutes: number;
  max_run: number | null; max_trick: number | null;
}
export interface RoundRow {
  id: string; event_id: string; category_id: string; idx: number; name: string; heat_size: number; advance: number;
  /** Formato propio de la ronda; null = el de la categoría. */
  runs: number | null; tricks: number | null; count_runs: number | null; count_tricks: number | null;
}
export interface AthleteRow { id: string; event_id: string; category_id: string; name: string; club: string | null; seed: number }
export interface HeatRow { id: string; event_id: string; category_id: string; round_id: string; number: number; status: HeatStatus; started_at: string | null; ended_at: string | null }
export interface HeatAthleteRow { heat_id: string; athlete_id: string; event_id: string; start_order: number; status: OutStatus | null }
export interface ScoreDbRow { heat_id: string; athlete_id: string; ride: number; judge_id: string; event_id: string; value: number }
export interface RideStatusDbRow { heat_id: string; athlete_id: string; ride: number; event_id: string; approved: boolean; dns: boolean }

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
}
