'use client';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { EventView } from './derive';
import type { EventBundle } from './types';

interface Live { view: EventView | null; error: string | null; /** Desde cuándo no llegan datos nuevos; null = al día. */ lostAt: number | null }
const Ctx = createContext<Live>({ view: null, error: null, lostAt: null });
export const useLive = () => useContext(Ctx);

const LIVE = 5000, IDLE = 20000, OVER = 60000;
/** Cada cuánto se pregunta: a menudo con una serie en marcha y casi nada cuando ya hay resultados oficiales. */
export const pace = (b: EventBundle | null) =>
  !b || b.heats.some(h => h.status === 'live') ? LIVE : b.event.results_at ? OVER : IDLE;

/**
 * Evento al día para el público. No abre conexiones de tiempo real, que son limitadas y las necesitan los jueces:
 * pide cada pocos segundos una copia que comparte todo el público. Con la pantalla apagada no pide nada.
 */
export function LiveProvider({ id, children }: { id: string; children: React.ReactNode }) {
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lostAt, setLostAt] = useState<number | null>(null);

  useEffect(() => {
    let on = true, busy = false, timer: ReturnType<typeof setTimeout> | undefined;
    let text = '', last: EventBundle | null = null, okAt = 0, fails = 0;
    const next = () => {
      clearTimeout(timer);
      if (on && document.visibilityState === 'visible') timer = setTimeout(tick, (fails ? LIVE * Math.min(fails, 6) : pace(last)) * (0.9 + Math.random() * 0.2));
    };
    async function tick() {
      if (busy) return;
      busy = true;
      try {
        const res = await fetch(`/api/directo/${id}`, { signal: AbortSignal.timeout(10000) });
        if (!on) return;
        if (res.status === 404) { fails = 0; text = ''; last = null; setBundle(null); setLostAt(null); setError('Este evento no existe o la organización no lo ha hecho público.'); return; }
        if (!res.ok) throw new Error(String(res.status));
        const t = await res.text();
        if (!on) return;
        // Si nada ha cambiado no se vuelve a pintar
        if (t !== text) { last = JSON.parse(t) as EventBundle; text = t; setBundle(last); }
        fails = 0; okAt = Date.now(); setError(null); setLostAt(null);
      } catch {
        if (!on) return;
        fails++;
        if (!last) setError('No hay conexión. Se vuelve a intentar solo.');
        else if (fails > 1) setLostAt(okAt);
      } finally { busy = false; next(); }
    }
    const onShow = () => { if (document.visibilityState === 'visible') { clearTimeout(timer); tick(); } else clearTimeout(timer); };
    tick();
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('online', onShow);
    return () => { on = false; clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('online', onShow); };
  }, [id]);

  const view = useMemo(() => (bundle ? new EventView(bundle) : null), [bundle]);
  return <Ctx.Provider value={{ view, error, lostAt }}>{children}</Ctx.Provider>;
}
