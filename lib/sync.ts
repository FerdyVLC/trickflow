'use client';
// Bandeja de salida de las notas: las guarda en el dispositivo y las envía cuando hay conexión.
import { useMemo, useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { addNote, noteId, sendNote, type DbError, type Draft, type NoteKey, type Pending, type Server } from './outbox';

const KEY = 'trickflow:notas', TIMEOUT = 12000, FIRST = 3000, SLOWEST = 30000, NONE: Pending[] = [];
/** Una nota ha llegado al servidor. late: estuvo esperando, así que esta pantalla puede haberse perdido más cambios. */
export const SENT = 'trickflow:sent';
export interface SentDetail { note: Pending; late: boolean }
/** El servidor no ha querido una nota: lo que se ve en pantalla está anticuado. */
export const STALE = 'trickflow:stale';

// Se guarda como texto para saber si otra pestaña lo ha cambiado. Sin almacenamiento, al menos vive en memoria.
let raw: string | null = null, cache: Pending[] = NONE, memory: string | null = null;
function list(): Pending[] {
  let t = memory;
  if (t === null) try { t = localStorage.getItem(KEY); } catch { /* navegación privada */ }
  if (t !== raw) { raw = t; try { cache = t ? JSON.parse(t) as Pending[] : NONE; } catch { cache = NONE; } }
  return cache;
}
const listeners = new Set<() => void>();
function save(l: Pending[]) {
  const t = JSON.stringify(l);
  try { localStorage.setItem(KEY, t); memory = null; } catch { memory = t; }
  listeners.forEach(f => f());
}
const subscribe = (f: () => void) => { listeners.add(f); window.addEventListener('storage', f); return () => { listeners.delete(f); window.removeEventListener('storage', f); }; };

/** Notas de un juez que siguen en este dispositivo. */
export function usePending(judgeId: string | undefined, eventId: string): Pending[] {
  const all = useSyncExternalStore(subscribe, list, () => NONE);
  return useMemo(() => all.filter(x => x.judge_id === judgeId && x.event_id === eventId), [all, judgeId, eventId]);
}

const fail = (error: { message: string; code?: string } | null, status: number): DbError | null => (error ? { message: error.message, code: error.code, status } : null);
const match = (n: NoteKey) => ({ heat_id: n.heat_id, athlete_id: n.athlete_id, ride: n.ride, judge_id: n.judge_id });
const server: Server = {
  async read(n) {
    const { data, error, status } = await supabase().from('scores').select('value').match(match(n)).abortSignal(AbortSignal.timeout(TIMEOUT)).retry(false).maybeSingle();
    return { value: data ? Number(data.value) : null, error: fail(error, status) };
  },
  async write(n) {
    const t = supabase().from('scores'), signal = AbortSignal.timeout(TIMEOUT);
    const { error, status } = n.value == null ? await t.delete().match(match(n)).abortSignal(signal) : await t.upsert({ ...match(n), event_id: n.event_id, value: n.value }).abortSignal(signal);
    return fail(error, status);
  },
};
/** Quién tiene la sesión abierta. Con mala cobertura renovarla puede quedarse colgado. */
const sessionUser = () => Promise.race([
  supabase().auth.getSession().then(({ data }) => data.session?.user.id ?? null, () => null),
  new Promise<null>(r => { setTimeout(() => r(null), TIMEOUT); }),
]);

let running: Promise<void> | null = null, again = false, fails = 0, timer: ReturnType<typeof setTimeout> | undefined;
/** Envía todo lo pendiente, en orden. Se llama al apuntar una nota, al volver la conexión o la pantalla, y cada pocos segundos si queda algo. */
export function flush(): Promise<void> {
  if (running) { again = true; return running; }
  if (!list().some(x => x.state !== 'refused')) return Promise.resolve();
  clearTimeout(timer);
  running = pass().finally(() => { running = null; });
  return running;
}
async function pass() {
  let cut = false;
  do {
    again = false; cut = false;
    const user = await sessionUser();
    const todo = list().filter(x => x.state !== 'refused' && (!user || x.judge_id === user)).sort((a, b) => a.at - b.at);
    for (const n of todo) {
      const r = user ? await sendNote(n, server) : { kind: 'retry' as const, all: true };
      // Mientras viajaba, el juez puede haberla corregido: la corrección se queda y se envía después
      const same = (x: Pending) => noteId(x) === noteId(n) && x.at === n.at;
      if (r.kind === 'sent') {
        save(list().filter(x => !same(x)));
        window.dispatchEvent(new CustomEvent<SentDetail>(SENT, { detail: { note: n, late: n.tries > 0 } }));
      } else if (r.kind === 'retry') {
        // Sin conexión no tiene sentido probar con las demás: todas quedan esperando
        save(list().map(x => (r.all || same(x) ? { ...x, tries: x.tries + 1 } : x)));
        cut = true;
        if (r.all) break;
      } else if (r.state !== n.state) {
        save(list().map(x => (same(x) ? { ...x, tries: x.tries + 1, state: r.state, why: r.why } : x)));
        window.dispatchEvent(new Event(STALE));
      }
    }
  } while (again && !cut);
  fails = cut ? fails + 1 : 0;
  if (list().some(x => x.state !== 'refused')) timer = setTimeout(flush, cut ? Math.min(FIRST * fails, SLOWEST) : SLOWEST);
}

/** Apunta la nota en el dispositivo y la envía. Devuelve cómo ha quedado; null = ya está en el servidor. */
export async function submitNote(d: Draft, onServer: number | null): Promise<Pending | null> {
  const at = Date.now();
  save(addNote(list(), d, onServer, at));
  await flush();
  return list().find(x => noteId(x) === noteId(d) && x.at === at) ?? null;
}
export function dropNotes(l: Pending[]) { save(list().filter(x => !l.some(y => noteId(y) === noteId(x) && y.at === x.at))); }
