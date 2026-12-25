// Exportación a CSV. Punto y coma, coma decimal y BOM para que Excel en español lo abra bien.
import type { EventView } from './derive';
import { ENTRY_LABEL } from './registration';
import type { season } from './season';
import type { RegistrationRow } from './types';
import { OUT_LABEL, rideLabels, rideValue } from './scoring';

type Cell = string | number | null | undefined;
const num = (x: number) => String(x).replace('.', ',');

export function toCsv(rows: Cell[][]): string {
  const cell = (x: Cell) => {
    if (x == null) return '';
    if (typeof x === 'number') return num(x);
    // Un texto que empieza como una fórmula se ejecutaría al abrir el archivo
    const s = /^[=+\-@\t\r]/.test(x) ? `'${x}` : x;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

export function resultsCsv(v: EventView): string {
  const two = v.rankings.includes('oficial');
  const rows: Cell[][] = [['Categoría', 'Puesto', 'Rider', 'Club', 'Subcategoría', 'Puesto en su subcategoría', 'Última ronda', 'Total', 'Estado', 'Situación', ...(two ? ['Puesto en el ranking oficial'] : [])]];
  for (const c of v.categories()) {
    const res = v.standing(c.id), rounds = v.rounds(c.id);
    const own = new Map(v.divisions(c.id).flatMap(d => v.standing(c.id, d)).map(r => [r.athleteId, r.finalPosition]));
    const divs = v.divisions(c.id), official = new Map(two ? (divs.length ? divs : [undefined]).flatMap(d => v.ranking('oficial', c.id, d)).map(r => [r.athleteId, r.finalPosition]) : []);
    for (const r of res) {
      const a = v.athlete(r.athleteId);
      const scored = r.hasScores && !r.out;
      rows.push([c.name, r.finalPosition || null, a?.name, a?.club, a?.division, own.get(r.athleteId) || null, rounds[r.roundIdx]?.name, scored ? r.total : null, r.out ? OUT_LABEL[r.out] : r.tied ? 'Empate' : null, v.finished(c.id) ? 'Final' : 'Provisional', ...(two ? [official.get(r.athleteId) || null] : [])]);
    }
  }
  return toCsv(rows);
}

export function ridersCsv(v: EventView): string {
  return toCsv([['Categoría', 'Rider', 'Club', 'Subcategoría'],
    ...v.categories().flatMap(c => v.athletes(c.id).map(a => [c.name, a.name, a.club, a.division]))]);
}

/** Inscripciones con datos personales: solo para el director. */
export function registrationsCsv(v: EventView, regs: RegistrationRow[]): string {
  const fields = v.b.event.reg_fields ?? [], dni = regs.some(r => r.spanish_id != null);
  return toCsv([['Rider', 'Club', 'Fecha de nacimiento', 'Email', 'Teléfono', 'Madre, padre o tutor', 'Categoría', 'Estado', 'Pagado', ...(dni ? ['DNI español'] : []), ...fields.map(f => f.label), 'Fecha de inscripción'],
    ...regs.flatMap(r => r.entries.map(x => [r.name, r.club, r.birth, r.email, r.phone, r.guardian, v.category(x.category_id)?.name, ENTRY_LABEL[x.status], r.paid ? 'Sí' : 'No', ...(dni ? [r.spanish_id == null ? null : r.spanish_id ? 'Sí' : 'No'] : []),
      ...fields.map(f => r.answers[f.id]), new Date(r.created_at).toLocaleString('es-ES')]))]);
}

/** Con resultados provisionales, lo dice en la cabecera de cada evento sin terminar. */
export function seasonCsv(s: ReturnType<typeof season>, events: { id: string; name: string; provisional: boolean }[]): string {
  return toCsv([['Categoría', 'Puesto', 'Rider', 'Club', 'Puntos', ...events.map(e => (e.provisional ? `${e.name} (provisional)` : e.name))],
    ...s.categories.flatMap(c => c.rows.map(r => [c.label, r.position, r.name, r.club, r.total, ...events.map(e => r.results.find(x => x.eventId === e.id)?.points)]))]);
}

export const clubsCsv = (s: ReturnType<typeof season>) => toCsv([['Puesto', 'Club', 'Puntos', 'Riders'], ...s.clubs.map(c => [c.position, c.name, c.total, c.riders])]);

/** Una fila por rider y ride, con la nota de cada juez del panel. */
export function scoresCsv(v: EventView): string {
  const rows: Cell[][] = [['Categoría', 'Serie', 'Rider', 'Ride', ...v.panel.map(j => j.display_name || 'Juez'), 'Media', 'Cuenta']];
  for (const c of v.categories()) for (const h of v.heats(c.id)) for (const a of v.heatAthletes(h.id)) {
    const total = v.total(h, a);
    for (const l of rideLabels(v.heatFormat(h))) {
      const rv = rideValue(v.rules, v.idx, h.id, a, l.i);
      if (!rv) continue;
      rows.push([c.name, v.heatName(h), v.athleteName(a), l.label, ...v.panel.map(j => v.idx.score(h.id, a, l.i, j.user_id)), rv.dns ? 'DNS' : rv.value, total.counted.has(l.i) && !total.out ? 'Sí' : 'No']);
    }
  }
  return toCsv(rows);
}

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const fileName = (event: string, what: string) => `${event} ${what}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() + '.csv';
