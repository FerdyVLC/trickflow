'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { Header, MainTabs } from '@/components/ui';
import { Icon } from '@/components/icons';
import { paths } from '@/lib/paths';
import { regState } from '@/lib/registration';
import type { EventRow } from '@/lib/types';

let lastEvents: EventRow[] | null = null;

function EventItem({ e, now, pub }: { e: EventRow; now?: boolean; pub: boolean }) {
  const d = e.starts_on ? new Date(e.starts_on + 'T12:00') : null;
  return (
    <Link className="item" href={paths(e.id, pub).home}>
      <span className={`date${now ? ' now' : ''}`}>{d ? <><b>{d.getDate()}</b><small>{d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}</small></> : <Icon n="calendar" />}</span>
      <span className="tx"><b>{e.name}</b><span className="sub">{[e.discipline, e.place, d && d.getFullYear() !== new Date().getFullYear() && d.getFullYear()].filter(Boolean).join(' · ')}</span></span>
      {e.results_at ? <span className="st done">Resultados</span> : regState(e) === 'open' && <span className="st">Inscripción</span>}
      <Icon n="next" />
    </Link>
  );
}

export default function Home() {
  const { user, ready } = useSession();
  const [events, setEvents] = useState<EventRow[] | null>(lastEvents);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    supabase().from('events').select('*').order('starts_on', { ascending: false }).limit(100)
      .then(({ data, error }) => { if (error) setError(error.message); else { lastEvents = (data ?? []) as EventRow[]; setEvents(lastEvents); setError(null); } });
  }, [user?.id]);

  const today = new Date().toLocaleDateString('sv');
  const groups: [string, EventRow[]][] = events ? [
    ['Hoy', events.filter(e => e.starts_on === today)],
    ['Próximos', events.filter(e => !e.starts_on || e.starts_on > today).reverse()],
    ['Anteriores', events.filter(e => e.starts_on && e.starts_on < today)],
  ] : [];

  return (
    <>
      <Header title="Eventos" right={ready && !user && <Link className="btn sm" href="/login">Entrar</Link>} />
      <main className="wrap">
        {error && <p className="err" role="alert">{error}</p>}
        {!events ? !error && <div className="list" role="status" aria-label="Cargando">{[0, 1, 2, 3].map(i => <div key={i} className="sk" style={{ height: 78 }} />)}</div> : events.length === 0 ? (
          <div className="empty card"><Icon n="trophy" /><h3>Aún no hay eventos</h3>Crea el primero, invita a los jueces y publica los resultados en vivo.<br />
            <Link className="btn y" href={user ? '/nuevo' : '/login?next=/nuevo'}><Icon n="plus" />Crear evento</Link></div>
        ) : groups.filter(([, l]) => l.length).map(([name, l]) => (
          <section key={name}>
            <div className="sec"><h2>{name}</h2></div>
            <div className="group">{l.map(e => <EventItem key={e.id} e={e} pub={ready && !user} now={name === 'Hoy'} />)}</div>
          </section>
        ))}
      </main>
      <MainTabs active="eventos" />
    </>
  );
}
