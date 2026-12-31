// Reglas de la inscripción en el cliente, para avisar antes de enviar. Quien decide es la base de datos (register_rider).
import type { CategoryRow, EmailRow, EntryStatus, EventRow } from './types';

export const ENTRY_LABEL: Record<EntryStatus, string> = { confirmed: 'Confirmada', pending: 'Pendiente', waitlist: 'En espera', cancelled: 'Cancelada' };

export type RegState = 'off' | 'soon' | 'open' | 'closed';
export function regState(e: Pick<EventRow, 'reg_open' | 'reg_opens_at' | 'reg_closes_at'>, now = Date.now()): RegState {
  if (!e.reg_open) return 'off';
  if (e.reg_opens_at && now < Date.parse(e.reg_opens_at)) return 'soon';
  if (e.reg_closes_at && now >= Date.parse(e.reg_closes_at)) return 'closed';
  return 'open';
}

/** Edad el día del evento o, con year, la que cumple ese año. Fechas en formato AAAA-MM-DD. */
export function ageOn(birth: string, ref: string, year = false): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  const n = Number(ref.slice(0, 4)) - Number(birth.slice(0, 4));
  return !year && ref.slice(5) < birth.slice(5) ? n - 1 : n;
}
export const refDate = (e: Pick<EventRow, 'starts_on'>) => e.starts_on ?? new Date().toLocaleDateString('sv');

export function ageText(c: Pick<CategoryRow, 'min_age' | 'max_age'>): string {
  if (c.min_age != null && c.max_age != null) return c.min_age === c.max_age ? `${c.min_age} años` : `De ${c.min_age} a ${c.max_age} años`;
  if (c.min_age != null) return `Desde ${c.min_age} años`;
  return c.max_age != null ? `Hasta ${c.max_age} años` : '';
}
export const fitsAge = (c: Pick<CategoryRow, 'min_age' | 'max_age'>, age: number | null) =>
  age === null || ((c.min_age == null || age >= c.min_age) && (c.max_age == null || age <= c.max_age));

/** ISO de la base de datos ↔ valor de un campo datetime-local. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString('sv')}T${d.toLocaleTimeString('sv').slice(0, 5)}`;
}
export const fromLocalInput = (s: string) => (s ? new Date(s).toISOString() : null);
export const when = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Cómo va un email automático. */
export function emailState(m: Pick<EmailRow, 'sent_at' | 'failed_at'> | undefined): string {
  if (!m) return '';
  return m.sent_at ? `Email enviado el ${when(m.sent_at)}` : m.failed_at ? 'No se pudo enviar el email' : 'Email en cola, saldrá en unos minutos';
}
