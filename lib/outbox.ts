// Notas del juez guardadas en su móvil hasta que el servidor las confirma. Sin red ni pantalla, para poder probarlo.
import type { Notice } from './notices';
import type { EventBundle, ScoreDbRow } from './types';

/** waiting: se envía sola. closed: la serie ya está cerrada, se reintenta por si la reabren. refused: no se va a guardar. */
export type PendingState = 'waiting' | 'closed' | 'refused';
export interface NoteKey { heat_id: string; athlete_id: string; ride: number; judge_id: string }
export interface Pending extends NoteKey {
  event_id: string;
  /** null = borrar la nota. */
  value: number | null;
  /** Cuándo la escribió el juez; distingue una nota de su corrección. */
  at: number;
  /** Lo que podía haber en el servidor antes de esta nota. Si hay otra cosa, la ha puesto el juez principal. */
  known: (number | null)[];
  tries: number;
  state: PendingState;
  why?: string;
  /** Para nombrarla en los avisos: «Leo, R1» y «Open, Semifinal». */
  label: string; heat: string;
}
export type Draft = Omit<Pending, 'at' | 'known' | 'tries' | 'state' | 'why'>;

export const noteId = (n: NoteKey) => `${n.heat_id}|${n.athlete_id}|${n.ride}|${n.judge_id}`;
export const fmtNote = (x: number | null) => (x == null ? 'sin nota' : x.toFixed(1).replace('.', ','));

/** server: la nota que el juez tenía delante. Una corrección sustituye a la anterior y recuerda lo que esa pudo dejar en el servidor. */
export function addNote(list: Pending[], d: Draft, server: number | null, at: number): Pending[] {
  const prev = list.find(x => noteId(x) === noteId(d));
  const known = prev && prev.state !== 'refused' ? [...prev.known, prev.value] : [server];
  return [...list.filter(x => x !== prev), { ...d, at, known: [...new Set(known)], tries: 0, state: 'waiting' }];
}

/** El evento como lo ve el juez: con sus notas pendientes encima de las del servidor. */
export function withPending(b: EventBundle, list: Pending[]): EventBundle {
  const mine = list.filter(x => x.event_id === b.event.id && x.state !== 'refused');
  return mine.length ? { ...b, scores: mine.reduce(putNote, b.scores) } : b;
}
export function putNote(scores: ScoreDbRow[], n: NoteKey & { event_id: string; value: number | null }): ScoreDbRow[] {
  const rest = scores.filter(s => noteId(s) !== noteId(n));
  return n.value == null ? rest : [...rest, { heat_id: n.heat_id, athlete_id: n.athlete_id, ride: n.ride, judge_id: n.judge_id, event_id: n.event_id, value: n.value }];
}

export interface DbError { message: string; code?: string; status: number }
/** Sin respuesta, servidor caído o sesión por renovar: hay que volver a intentarlo. Lo demás lo ha rechazado la base de datos. */
export const retryable = (e: DbError) => !e.status || e.status === 401 || e.status === 408 || e.status === 429 || e.status >= 500;
const again = (e: DbError): Outcome => ({ kind: 'retry', all: !e.status || e.status === 401 });
const CLOSED = 'La serie no está en marcha';

export interface Server {
  read(n: NoteKey): Promise<{ value: number | null; error: DbError | null }>;
  write(n: Pending): Promise<DbError | null>;
}
export type Outcome = { kind: 'sent' } | { kind: 'retry'; /** Falla la conexión o la sesión, no esta nota. */ all: boolean } | { kind: 'keep'; state: 'closed' | 'refused'; why: string };

/** Envía una nota. Si no es el primer intento, mira antes que nadie haya puesto otra mientras tanto. */
export async function sendNote(n: Pending, server: Server, now = Date.now()): Promise<Outcome> {
  if (n.tries > 0 || now - n.at > 5000) {
    const { value, error } = await server.read(n);
    if (error) return retryable(error) ? again(error) : { kind: 'keep', state: 'refused', why: error.message };
    if (value === n.value) return { kind: 'sent' };
    if (!n.known.includes(value)) return { kind: 'keep', state: 'refused', why: value == null ? 'el juez principal ha borrado la que había' : `el juez principal ya ha puesto un ${fmtNote(value)}` };
  }
  const error = await server.write(n);
  if (!error) return { kind: 'sent' };
  if (retryable(error)) return again(error);
  if (error.message.includes(CLOSED)) return { kind: 'keep', state: 'closed', why: 'la serie está cerrada' };
  const why = error.code === '42501' ? 'ya no estás en el panel de jueces' : error.message;
  return { kind: 'keep', state: 'refused', why: why[0].toLowerCase() + why.slice(1) };
}

const say = (n: Pending) => `${n.label} ${n.value == null ? '(borrar)' : fmtNote(n.value)}`;
/** Avisos de las notas que siguen en el móvil. ask: qué hacer al tocar uno que el juez puede quitar. */
export function pendingNotices(list: Pending[], ask: (l: Pending[]) => void): Notice[] {
  const out: Notice[] = [];
  const closed = list.filter(x => x.state === 'closed'), waiting = list.filter(x => x.state === 'waiting' && x.tries > 0);
  if (waiting.length) out.push({ key: 'waiting', kind: 'problem', text: waiting.length === 1 ? '1 nota está guardada en este móvil y aún no se ha enviado. Se envía sola al volver la conexión.' : `${waiting.length} notas están guardadas en este móvil y aún no se han enviado. Se envían solas al volver la conexión.`, sub: 'No borres los datos del navegador ni cierres tu sesión.' });
  for (const h of new Set(closed.map(x => x.heat_id))) {
    const l = closed.filter(x => x.heat_id === h), one = l.length === 1;
    out.push({ key: `closed${h}`, kind: 'problem', text: `${l[0].heat} se cerró antes de que ${one ? 'llegara tu nota' : `llegaran ${l.length} notas tuyas`}: ${l.map(say).join(' · ')}.`,
      sub: `Díselo al juez principal. Si reabre la serie, ${one ? 'se envía sola' : 'se envían solas'}.`, onClick: () => ask(l) });
  }
  for (const x of list.filter(y => y.state === 'refused')) out.push({ key: `refused${noteId(x)}`, kind: 'problem', text: `tu nota no se ha guardado: ${say(x)}. Motivo: ${x.why}.`, sub: 'Toca para quitar este aviso.', onClick: () => ask([x]) });
  return out;
}
