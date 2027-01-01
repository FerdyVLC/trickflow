'use client';
// Qué se guarda para abrir la app sin conexión. El trabajo lo hace public/sw.js.
import { loadBundle } from './load';
import { saveCopy } from './device';
import { supabase } from './supabase';

// Por orden de importancia: con mala cobertura puede no dar tiempo a todas
const HOME = '/', REST = ['/eventos', '/cuenta', '/recursos', '/recursos/juez'];
const eventPages = (id: string) => ['', '/juez', '/categorias', '/cronograma'].map(p => `/e/${id}${p}`);
// Una vez por cada vez que se abre la app basta, también para ponerse al día tras publicar una versión nueva
const asked = new Map<string, number>(), RETRY = 30000;
/** Hay que pedirla: aún no se ha hecho, o se pidió y no llegó a guardarse. */
const missing = async (p: string) => { const t = asked.get(p); return !t || (Date.now() - t > RETRY && !(await caches.match(p, { ignoreVary: true }))); };

async function savePages(paths: string[]) {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator) || !navigator.onLine) return;
  const todo: string[] = [];
  try {
    for (const p of paths) if (await missing(p)) { asked.set(p, Date.now()); todo.push(p); }
    if (!todo.length) return;
    await navigator.serviceWorker.register('/sw.js');
    (await navigator.serviceWorker.ready).active?.postMessage({ save: todo });
  } catch { todo.forEach(p => asked.delete(p)); }
}
/** Pantallas del menú y, dentro de un evento, las suyas. */
export const saveFor = (path: string) => { const id = /^\/e\/([^/]+)/.exec(path)?.[1]; return savePages([HOME, ...(id ? eventPages(id) : []), ...REST]); };

const kept = new Set<string>();
/** Guarda un evento entero sin haberlo abierto, por si al llegar al parque no hay cobertura. */
export async function keepEvent(id: string) {
  if (kept.has(id) || !navigator.onLine) return;
  kept.add(id);
  savePages(eventPages(id));
  try { const b = await loadBundle(supabase(), id); if (b) await saveCopy(`e/${id}`, b); } catch { kept.delete(id); }
}
