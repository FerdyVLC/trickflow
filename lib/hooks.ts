'use client';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import { storedSession, supabase } from './supabase';
import { clearCopies, dropCopy, loadError, readWithCopy, saveCopy } from './device';
import { TABLES, loadBundle, loadRows, type Key } from './load';
import { EventView } from './derive';
import { loadEventExtras } from './actions';
import { SENT, STALE, type SentDetail } from './sync';
import { putNote } from './outbox';
import type { EventExtras } from './notices';
import type { EventBundle } from './types';

// Se recuerdan entre pantallas para que cambiar de pestaña sea instantáneo; al abrir cada una se vuelve a leer todo.
let lastSession: Session | null | undefined;
const bundles = new Map<string, EventBundle>();
/** Eventos que se ven desde la copia del dispositivo, y de cuándo es. */
const copied = new Map<string, number>();
let toSave: string | null = null, saving: ReturnType<typeof setTimeout> | undefined;
function saveNow() {
  clearTimeout(saving);
  const id = toSave, b = id ? bundles.get(id) : undefined;
  toSave = null;
  if (id && b && !copied.has(id)) saveCopy(`e/${id}`, b);
}
/** Guarda la copia del evento. Con cambios seguidos solo se guarda el último, y al dejar la app no se espera. */
function keepCopy(id: string) {
  if (toSave !== id) saveNow();
  toSave = id;
  clearTimeout(saving);
  saving = setTimeout(saveNow, 300);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
export const copyDate = (eventId: string) => copied.get(eventId) ?? null;

export function useSession() {
  const [session, setSession] = useState<Session | null>(lastSession ?? null);
  const [ready, setReady] = useState(lastSession !== undefined);
  useEffect(() => {
    const sb = supabase();
    // Sin conexión no se puede renovar una sesión caducada y Supabase dice que no hay ninguna: vale la guardada
    let told = false;
    const put = (x: Session | null) => {
      told = true;
      const s = x ?? storedSession();
      if (lastSession !== undefined && lastSession?.user.id !== s?.user.id) { bundles.clear(); copied.clear(); }
      lastSession = s; setSession(s); setReady(true);
    };
    sb.auth.getSession().then(({ data }) => put(data.session));
    const { data } = sb.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_OUT') clearCopies(); put(s); });
    // Renovarla puede tardar medio minuto en fallar. Al entrar se espera, porque puede llegar otra cuenta en el enlace
    const t = lastSession === undefined && window.location.pathname !== '/login'
      ? setTimeout(() => { if (!told && storedSession()) put(null); }, navigator.onLine ? 1000 : 0) : undefined;
    return () => { clearTimeout(t); data.subscription.unsubscribe(); };
  }, []);
  return { session, user: session?.user ?? null, ready };
}

/**
 * Carga todo un evento y lo mantiene al día en tiempo real.
 * Cada cambio en una tabla recarga solo esa tabla (simple y suficiente para eventos de cientos de notas).
 */
export function useEvent(eventId: string) {
  const [bundle, setBundle] = useState<EventBundle | null>(() => bundles.get(eventId) ?? null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const b = await readWithCopy(`e/${eventId}`, () => loadBundle(supabase(), eventId), c => {
        if (!c.data || bundles.has(eventId)) return;
        copied.set(eventId, c.at); bundles.set(eventId, c.data); setBundle(c.data);
      });
      copied.delete(eventId);
      if (!b) { bundles.delete(eventId); dropCopy(`e/${eventId}`); setBundle(null); setError('Evento no encontrado'); return; }
      setBundle(b); setError(null);
    } catch (e) { setError(loadError(e)); }
  }, [eventId]);

  useEffect(() => {
    reload();
    const sb = supabase();
    const ch = sb.channel(`event-${eventId}`);
    (Object.keys(TABLES) as Key[]).forEach(k => {
      ch.on('postgres_changes', { event: '*', schema: 'public', table: TABLES[k], filter: `event_id=eq.${eventId}` }, async () => {
        // Al aprobar una nota, el público pasa a poder leerla: cambia ride_status y hay que releer también las notas
        // Quién puntúa en el ranking oficial no llega con el aviso: se vuelve a leer todo
        if (k === 'athletes' && bundles.get(eventId)?.event.two_rankings) { reload(); return; }
        const keys: Key[] = k === 'rideStatus' ? ['scores', 'rideStatus'] : [k];
        try { const vals = await Promise.all(keys.map(x => loadRows(supabase(), x, eventId))); setBundle(b => (b ? { ...b, ...Object.fromEntries(keys.map((x, i) => [x, vals[i]])) } : b)); } catch { /* reintenta en el próximo cambio */ }
      });
    });
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `id=eq.${eventId}` }, () => reload());
    ch.subscribe();
    // Con el móvil bloqueado se pueden perder avisos: al volver a la app se recarga
    const onShow = () => { if (document.visibilityState === 'visible') reload(); };
    // La nota que acaba de llegar al servidor se pinta ya, sin esperar al aviso. Si llegó tarde, puede faltar algo más
    const onSent = (e: Event) => {
      const { note, late } = (e as CustomEvent<SentDetail>).detail;
      if (note.event_id !== eventId) return;
      setBundle(b => (b ? { ...b, scores: putNote(b.scores, note) } : b));
      if (late) reload();
    };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('online', onShow);
    window.addEventListener(SENT, onSent);
    window.addEventListener(STALE, reload);
    // Mientras se ve la copia, se sigue intentando: el móvil puede decir que hay conexión sin que llegue nada
    const retry = setInterval(() => { if (copied.has(eventId)) onShow(); }, 15000);
    return () => { clearInterval(retry); window.removeEventListener(SENT, onSent); window.removeEventListener(STALE, reload); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('online', onShow); sb.removeChannel(ch); };
  }, [eventId, reload]);

  useEffect(() => {
    if (!bundle) return;
    const id = bundle.event.id;
    bundles.set(id, bundle);
    if (copied.has(id)) return;
    keepCopy(id);
  }, [bundle]);
  const view = useMemo(() => (bundle ? new EventView(bundle) : null), [bundle]);
  return { view, error, reload };
}

/** Al guardar algo con éxito se avisa por si hay datos que no llegan en tiempo real. */
export const SAVED = 'trickflow:saved';
const extrasOf = new Map<string, EventExtras>();
/** Lo que el director tiene pendiente y no viene con el evento. Si falla, los demás avisos siguen saliendo. */
export function useEventExtras(v: EventView, userId: string | undefined): EventExtras | null {
  const ev = v.b.event, on = v.roleOf(userId) === 'director' && !v.imported, key = `${userId}|${ev.id}`;
  const [extras, setExtras] = useState<EventExtras | null>(null);
  const owner = ev.owner_id === userId;
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const load = () => { if (document.visibilityState === 'visible') loadEventExtras(ev, owner).then(x => { extrasOf.set(key, x); if (alive) setExtras(x); }, () => undefined); };
    load();
    const t = setInterval(load, 60000);
    window.addEventListener(SAVED, load);
    document.addEventListener('visibilitychange', load);
    return () => { alive = false; clearInterval(t); window.removeEventListener(SAVED, load); document.removeEventListener('visibilitychange', load); };
  }, [on, key, owner, ev.results_at, ev.two_rankings, v.b.athletes.length, v.b.members.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return on ? extras ?? extrasOf.get(key) ?? null : null;
}

const watchNet = (f: () => void) => { window.addEventListener('online', f); window.addEventListener('offline', f); return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); }; };
export const useOnline = () => useSyncExternalStore(watchNet, () => navigator.onLine, () => true);

let offset: Promise<number> | null = null;
/** Diferencia entre el reloj del servidor y el de este dispositivo, para que todos vean la misma cuenta atrás. */
export function useServerOffset() {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    let on = true;
    offset ??= (async () => {
      const t0 = Date.now();
      const { data, error } = await supabase().rpc('server_now');
      if (error || data == null) { offset = null; return 0; }
      return Number(data) - (t0 + Date.now()) / 2;
    })();
    offset.then(x => { if (on) setMs(x); });
    return () => { on = false; };
  }, []);
  return ms;
}

/** Reloj que avanza cada segundo (para cronómetros de serie). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
