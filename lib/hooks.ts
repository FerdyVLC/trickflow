'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { EventView } from './derive';
import type { EventBundle } from './types';

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, user: session?.user ?? null, ready };
}

const TABLES = {
  members: 'event_members', categories: 'categories', rounds: 'rounds', athletes: 'athletes', heats: 'heats',
  heatAthletes: 'heat_athletes', scores: 'scores', rideStatus: 'ride_status',
} as const;
type Key = keyof typeof TABLES;

/**
 * Carga todo un evento y lo mantiene al día en tiempo real.
 * Cada cambio en una tabla recarga solo esa tabla (simple y suficiente para eventos de cientos de notas).
 */
export function useEvent(eventId: string) {
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTable = useCallback(async (k: Key) => {
    const { data, error } = await supabase().from(TABLES[k]).select('*').eq('event_id', eventId);
    if (error) throw error;
    return data ?? [];
  }, [eventId]);

  const reload = useCallback(async () => {
    try {
      const { data: event, error } = await supabase().from('events').select('*').eq('id', eventId).maybeSingle();
      if (error) throw error;
      if (!event) { setError('Evento no encontrado'); return; }
      const keys = Object.keys(TABLES) as Key[];
      const vals = await Promise.all(keys.map(loadTable));
      const b = { event } as EventBundle;
      keys.forEach((k, i) => { (b as unknown as Record<string, unknown>)[k] = vals[i]; });
      setBundle(b);
    } catch (e) { setError((e as Error).message); }
  }, [eventId, loadTable]);

  useEffect(() => {
    reload();
    const sb = supabase();
    const ch = sb.channel(`event-${eventId}`);
    (Object.keys(TABLES) as Key[]).forEach(k => {
      ch.on('postgres_changes', { event: '*', schema: 'public', table: TABLES[k], filter: `event_id=eq.${eventId}` }, async () => {
        try { const rows = await loadTable(k); setBundle(b => (b ? { ...b, [k]: rows } : b)); } catch { /* reintenta en el próximo cambio */ }
      });
    });
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `id=eq.${eventId}` }, () => reload());
    ch.subscribe();
    return () => { sb.removeChannel(ch); };
  }, [eventId, reload, loadTable]);

  const view = useMemo(() => (bundle ? new EventView(bundle) : null), [bundle]);
  return { view, error, reload };
}

/** Reloj que avanza cada segundo (para cronómetros de serie). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
