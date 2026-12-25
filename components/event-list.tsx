'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { loadTeamEvents } from '@/lib/actions';
import { isLive, type PanelEvent } from '@/lib/panel';
import type { EventRow } from '@/lib/types';
import { EventItem } from './event-item';
import { Icon } from './icons';
import { Header, MainTabs } from './ui';

let last: { user?: string; mine: PanelEvent[]; others: EventRow[] } | null = null;

/** Todos los eventos por fecha. Con cuenta, los propios y, aparte, los públicos de otras organizaciones. */
export function EventList() {
  const { user, ready } = useSession();
  const [data, setData] = useState(last);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'mine' | 'others'>('mine');
  useEffect(() => {
    if (!ready) return;
    let on = true;
    (async () => {
      const [mine, pub] = await Promise.all([user ? loadTeamEvents(user.id) : [], supabase().from('events').select('*').eq('published', true).order('starts_on', { ascending: false }).limit(100)]);
      if (pub.error) throw pub.error;
      const ids = new Set(mine.map(e => e.id));
      last = { user: user?.id, mine, others: ((pub.data ?? []) as EventRow[]).filter(e => !ids.has(e.id)) };
      if (on) { setData(last); setError(null); }
    })().catch(e => { if (on) setError((e as Error).message); });
    return () => { on = false; };
  }, [ready, user?.id]);

  // Lo guardado de otra sesión no se enseña
  const d = ready && data && data.user === user?.id ? data : null;
  const others = !user || (tab === 'others' && !!d?.others.length);
  const events: (EventRow | PanelEvent)[] = d ? (others ? d.others : d.mine) : [];
  const today = new Date().toLocaleDateString('sv');
  const groups: [string, (EventRow | PanelEvent)[]][] = [
    ['Hoy', events.filter(e => e.starts_on === today)],
    ['Próximos', events.filter(e => !e.starts_on || e.starts_on > today).reverse()],
    ['Anteriores', events.filter(e => e.starts_on && e.starts_on < today)],
  ];
  return (
    <>
      <Header title="Eventos" right={ready && (user ? <Link className="btn y sm" href="/nuevo"><Icon n="plus" />Nuevo evento</Link> : <Link className="btn sm" href="/login">Entrar</Link>)} />
      <main className="wrap">
        {error && <p className="err" role="alert">{error}</p>}
        {user && !!d?.others.length && <div className="seg">{([['mine', 'Mis eventos'], ['others', 'De otras organizaciones']] as const).map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>}
        {!d ? !error && <div className="list" role="status" aria-label="Cargando">{[0, 1, 2, 3].map(i => <div key={i} className="sk" style={{ height: 78 }} />)}</div> : events.length === 0 ? (
          <div className="empty card"><Icon n="trophy" /><h3>Aún no hay eventos</h3>Crea el primero, invita a los jueces y publica los resultados en vivo.<br />
            <Link className="btn y" href={user ? '/nuevo' : '/login?next=/nuevo'}><Icon n="plus" />Crear evento</Link></div>
        ) : groups.filter(([, l]) => l.length).map(([name, l]) => (
          <section key={name}>
            <div className="sec"><h2>{name}</h2></div>
            <div className="group">{l.map(e => <EventItem key={e.id} e={e} pub={!user} now={name === 'Hoy'} live={'heats' in e && isLive(e)} />)}</div>
          </section>
        ))}
      </main>
      <MainTabs active="eventos" />
    </>
  );
}
