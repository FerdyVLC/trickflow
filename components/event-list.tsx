'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSession } from '@/lib/hooks';
import { loadPhases, loadPublicEvents, loadTeamEvents } from '@/lib/actions';
import { loadError, readWithCopy, saveCopy } from '@/lib/device';
import type { Phase } from '@/lib/phase';
import { isLive, panelNotices, type PanelEvent } from '@/lib/panel';
import type { EventRow } from '@/lib/types';
import { EventItem } from './event-item';
import { Icon } from './icons';
import { copyNotice, problem } from './notices';
import { Header, MainTabs } from './ui';

type Mine = PanelEvent & { phase: Phase };
type Other = EventRow & { phase: Phase };
interface Data { user?: string; mine: Mine[]; others: Other[] }
let last: Data | null = null;

/** Todos los eventos, según estén en curso, por llegar o finalizados. Con cuenta, los propios y, aparte, los públicos de otras organizaciones. */
export function EventList() {
  const { user, ready } = useSession();
  const [data, setData] = useState(last);
  const [error, setError] = useState<string | null>(null);
  const [copyAt, setCopyAt] = useState<number | null>(null);
  const [tab, setTab] = useState<'mine' | 'others'>('mine');
  useEffect(() => {
    if (!ready) return;
    let on = true;
    (async () => {
      last = await readWithCopy<Data>('eventos', async () => {
        const [mine, pub] = await Promise.all([user ? loadTeamEvents(user.id) : [], loadPublicEvents()]);
        const phases = await loadPhases(mine);
        const ids = new Set(mine.map(e => e.id));
        return { user: user?.id, mine: mine.map(e => ({ ...e, phase: phases.get(e.id)! })), others: pub.filter(e => !ids.has(e.id)) };
      }, c => { if (on && last?.user !== user?.id && c.data.user === user?.id) { setData(c.data); setCopyAt(c.at); } });
      if (user) saveCopy('eventos', last, user.id);
      if (on) { setData(last); setError(null); setCopyAt(null); }
    })().catch(e => { if (on) setError(loadError(e)); });
    return () => { on = false; };
  }, [ready, user?.id]);

  // Lo guardado de otra sesión no se enseña
  const d = ready && data && data.user === user?.id ? data : null;
  const others = !user || (tab === 'others' && !!d?.others.length);
  const events: (Mine | Other)[] = d ? (others ? d.others : d.mine) : [];
  const today = new Date().toLocaleDateString('sv');
  const groups: [string, (Mine | Other)[]][] = [
    ['En curso', events.filter(e => e.phase === 'now')],
    ['Próximos', events.filter(e => e.phase === 'next').reverse()],
    ['Finalizados', events.filter(e => e.phase === 'done')],
  ];
  return (
    <>
      <Header title="Eventos" notices={copyAt && d ? [copyNotice(copyAt)] : error ? [problem(`no se ha podido cargar. ${error}`)] : user && d ? panelNotices(d.mine, [], today) : undefined} right={ready && (user ? <Link className="btn y sm" href="/nuevo"><Icon n="plus" />Nuevo evento</Link> : <Link className="btn sm" href="/login">Entrar</Link>)} />
      <main className="wrap">
        {user && !!d?.others.length && <div className="seg">{([['mine', 'Mis eventos'], ['others', 'De otras organizaciones']] as const).map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>}
        {!d ? !error && <div className="list" role="status" aria-label="Cargando">{[0, 1, 2, 3].map(i => <div key={i} className="sk" style={{ height: 78 }} />)}</div> : events.length === 0 ? (
          <div className="empty card"><Icon n="trophy" /><h3>Aún no hay eventos</h3>Crea el primero, invita a los jueces y publica los resultados en vivo.<br />
            <Link className="btn y" href={user ? '/nuevo' : '/login?next=/nuevo'}><Icon n="plus" />Crear evento</Link></div>
        ) : groups.filter(([, l]) => l.length).map(([name, l]) => (
          <section key={name}>
            <div className="sec"><h2>{name}</h2></div>
            <div className="group">{l.map(e => <EventItem key={e.id} e={e} pub={!user} phase={e.phase} now={e.starts_on === today} live={'heats' in e && isLive(e)} />)}</div>
          </section>
        ))}
      </main>
      <MainTabs active="eventos" />
    </>
  );
}
