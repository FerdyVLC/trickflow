'use client';
// Copias en el dispositivo de lo último que se ha leído, para poder abrir la app sin conexión.
// Van aparte de las notas pendientes (lib/sync.ts) para no quitarles sitio, y se borran al salir de la cuenta.
import { storedSession } from './supabase';

const CACHE = 'trickflow-datos', SLOW = 1500, KEEP = 30 * 86400000;
export interface Copy<T> { /** Cuándo se leyó del servidor. */ at: number; data: T }
const url = (user: string, key: string) => `/_copia/${user}/${encodeURIComponent(key)}`;

export async function saveCopy(key: string, data: unknown, user = storedSession()?.user.id) {
  if (!user) return;
  try {
    const c = await caches.open(CACHE);
    // Si ha salido de la cuenta mientras tanto, no se deja nada
    if (storedSession()?.user.id !== user) return;
    await c.put(url(user, key), new Response(JSON.stringify({ at: Date.now(), data })));
  } catch { /* sin espacio o navegación privada: la app funciona igual con conexión */ }
}
export async function readCopy<T>(key: string, user = storedSession()?.user.id): Promise<Copy<T> | null> {
  if (!user) return null;
  try { return await (await (await caches.open(CACHE)).match(url(user, key)))?.json() ?? null; } catch { return null; }
}
export async function dropCopy(key: string) {
  const user = storedSession()?.user.id;
  try { if (user) await (await caches.open(CACHE)).delete(url(user, key)); } catch { /* nada que borrar */ }
}
export async function clearCopies() { try { await caches.delete(CACHE); } catch { /* nada que borrar */ } }
/** Borra las copias de hace más de un mes: llevan nombres de riders. */
export async function pruneCopies() {
  try {
    const c = await caches.open(CACHE);
    for (const k of await c.keys()) { const x = await (await c.match(k))?.json() as Copy<unknown> | undefined; if (!x || Date.now() - x.at > KEEP) await c.delete(k); }
  } catch { /* se intentará otro día */ }
}

/** Lee del servidor. Si no hay conexión, falla o tarda, entrega mientras tanto la copia guardada. */
export async function readWithCopy<T>(key: string, load: () => Promise<T>, onCopy: (c: Copy<T>) => void): Promise<T> {
  let done = false;
  const old = async () => { const c = await readCopy<T>(key); if (c && !done) onCopy(c); return !!c; };
  // Sin red y sin copia se dice ya, en vez de esperar a que fallen los reintentos
  if (!navigator.onLine && !(await old())) throw new TypeError('Failed to fetch');
  const t = navigator.onLine ? setTimeout(old, SLOW) : undefined;
  try { return await load(); } catch (e) { await old(); throw e; } finally { done = true; clearTimeout(t); }
}

/** Lo que dice cada navegador cuando no hay red. */
export const NO_NET = /failed to fetch|load failed|networkerror|timed? ?out/i;
export const loadError = (e: unknown) => { const m = (e as Error).message; return NO_NET.test(m) ? 'No hay conexión y esto no está guardado en el móvil. Ábrelo una vez con conexión.' : m; };
