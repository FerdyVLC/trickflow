'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { Header } from '@/components/ui';
import type { EventRow } from '@/lib/types';

export default function Home() {
  const { user, ready } = useSession();
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    supabase().from('events').select('*').order('starts_on', { ascending: false }).limit(100)
      .then(({ data, error }) => { if (error) setError(error.message); else setEvents((data ?? []) as EventRow[]); });
  }, [user?.id]);

  return (
    <>
      <Header title="Juzga, puntúa y publica en vivo"
        sub="Eventos de roller freestyle, scooter y skate: categorías, rondas, series, jueces desde el móvil y resultados al momento."
        right={ready && (user ? <button className="btn ghost sm" onClick={() => supabase().auth.signOut()}>Salir</button> : <Link href="/login">Entrar</Link>)} />
      <main className="wrap">
        <div className="bar"><Link className="btn y" href={user ? '/nuevo' : '/login?next=/nuevo'}>+ Nuevo evento</Link></div>
        <div className="sec"><h2>Eventos</h2></div>
        {error && <p className="err">{error}</p>}
        {!events ? <p className="sub">Cargando…</p> : events.length === 0 ? (
          <div className="empty card"><h3>Aún no hay eventos</h3>Crea el primero para empezar.</div>
        ) : (
          <div className="list">{events.map(e => (
            <Link key={e.id} className="item" href={`/e/${e.id}`}>
              <span><b>{e.name}</b><span className="sub">{[e.discipline, e.starts_on && new Date(e.starts_on + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }), e.place].filter(Boolean).join(' · ')}</span></span>
              <span aria-hidden="true">›</span>
            </Link>
          ))}</div>
        )}
      </main>
    </>
  );
}
