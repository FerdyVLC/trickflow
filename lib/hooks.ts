'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { EventView } from './derive';
import type { EventBundle } from './types';

// Se recuerdan entre pantallas para que cambiar de pestaña sea instantáneo; al abrir cada una se vuelve a leer todo.
let lastSession: Session | null | undefined;
const bundles = new Map<string, EventBundle>();

export function useSession() {
  const [session, setSession] = useState<Session | null>(lastSession ?? null);
  const [ready, setReady] = useState(lastSession !== undefined);
  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => { lastSession = data.session; setSession(data.session); setReady(true); });
    const { data } = sb.auth.onAuthStateChange((_e, s) => {
      if (lastSession !== undefined && lastSession?.user.id !== s?.user.id) bundles.clear();
      lastSession = s; setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, user: session?.user ?? null, ready };
}

const TABLES = {
  members: 'event_members', categories: 'categories', rounds: 'rounds', athletes: 'athletes', heats: 'heats',
  heatAthletes: 'heat_athletes', scores: 'scores', rideStatus: 'ride_status',
} as const;
type Key = keyof typeof TABLES;
// Orden estable para leer por páginas (clave primaria de cada tabla)
const ORDER: Record<Key, string[]> = {
  members: ['user_id'], categories: ['id'], rounds: ['id'], athletes: ['id'], heats: ['id'],
  heatAthletes: ['heat_id', 'athlete_id'], scores: ['heat_id', 'athlete_id', 'ride', 'judge_id'], rideStatus: ['heat_id', 'athlete_id', 'ride'],
};

/**
 * Carga todo un evento y lo mantiene al día en tiempo real.
 * Cada cambio en una tabla recarga solo esa tabla (simple y suficiente para eventos de cientos de notas).
 */
export function useEvent(eventId: string) {
  const [bundle, setBundle] = useState<EventBundle | null>(() => bundles.get(eventId) ?? null);
  const [error, setError] = useState<string | null>(null);

  const loadTable = useCallback(async (k: Key) => {
    // Supabase limita las filas por petición (1000 por defecto): se piden páginas hasta tenerlas todas
    const all: unknown[] = [];
    for (;;) {
      let q = supabase().from(TABLES[k]).select('*', { count: 'exact' }).eq('event_id', eventId);
      for (const col of ORDER[k]) q = q.order(col);
      const { data, error, count } = await q.range(all.length, all.length + 999);
      if (error) throw error;
      all.push(...(data ?? []));
      if (!data?.length || all.length >= (count ?? 0)) return all;
    }
  }, [eventId]);

  const reload = useCallback(async () => {
    try {
      const { data: event, error } = await supabase().from('events').select('*').eq('id', eventId).maybeSingle();
      if (error) throw error;
      if (!event) { bundles.delete(eventId); setBundle(null); setError('Evento no encontrado'); return; }
      const keys = Object.keys(TABLES) as Key[];
      const vals = await Promise.all(keys.map(loadTable));
      const b = { event } as EventBundle;
      keys.forEach((k, i) => { (b as unknown as Record<string, unknown>)[k] = vals[i]; });
      setBundle(b); setError(null);
    } catch (e) { setError((e as Error).message); }
  }, [eventId, loadTable]);

  useEffect(() => {
    reload();
    const sb = supabase();
    const ch = sb.channel(`event-${eventId}`);
    (Object.keys(TABLES) as Key[]).forEach(k => {
      ch.on('postgres_changes', { event: '*', schema: 'public', table: TABLES[k], filter: `event_id=eq.${eventId}` }, async () => {
        // Al aprobar una nota, el público pasa a poder leerla: cambia ride_status y hay que releer también las notas
        const keys: Key[] = k === 'rideStatus' ? ['scores', 'rideStatus'] : [k];
        try { const vals = await Promise.all(keys.map(loadTable)); setBundle(b => (b ? { ...b, ...Object.fromEntries(keys.map((x, i) => [x, vals[i]])) } : b)); } catch { /* reintenta en el próximo cambio */ }
      });
    });
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `id=eq.${eventId}` }, () => reload());
    ch.subscribe();
    // Con el móvil bloqueado se pueden perder avisos: al volver a la app se recarga
    const onShow = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { document.removeEventListener('visibilitychange', onShow); sb.removeChannel(ch); };
  }, [eventId, reload, loadTable]);

  useEffect(() => { if (bundle) bundles.set(bundle.event.id, bundle); }, [bundle]);
  const view = useMemo(() => (bundle ? new EventView(bundle) : null), [bundle]);
  return { view, error, reload };
}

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
