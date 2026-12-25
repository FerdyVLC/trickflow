'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { loadCircuit, loadMyCircuits, loadRiderStats, loadTeamEvents, type RiderStats } from '@/lib/actions';
import { daysTo, featured, isLive, todos, type Moment, type PanelEvent, type Todo } from '@/lib/panel';
import { nameKey, season } from '@/lib/season';
import type { CircuitRow } from '@/lib/types';
import { EventItem } from './event-item';
import { Icon, type IconName } from './icons';
import { Search } from './search';
import { Header, Loading, MainTabs, Speed } from './ui';

interface League { circuit: CircuitRow; done: number; total: number; leaders: { key: string; label: string; name: string; tied: boolean; points: number }[] }
interface Data { userId: string; events: PanelEvent[]; riders: RiderStats[]; leagues: CircuitRow[]; league: League | null }
let last: Data | null = null;

/** Quién va primero en cada categoría de una liga, con los resultados oficiales. */
async function loadLeague(c: CircuitRow): Promise<League> {
  const d = await loadCircuit(c.id), events = d.events.filter(e => e.event);
  const s = season(c, events.map(e => ({ id: e.event_id, weight: e.weight })), d.results, c.members_only ? new Set(d.roster.map(r => r.rider_id)) : null);
  return { circuit: c, total: events.length, done: events.filter(e => e.event!.results_at).length,
    leaders: s.categories.filter(x => x.rows.length).map(x => ({ key: x.key, label: x.label, name: x.rows[0].name, tied: x.rows[0].tied, points: x.rows[0].total })) };
}

export function Panel({ userId }: { userId: string }) {
  const [d, setD] = useState<Data | null>(last?.userId === userId ? last : null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [events, riders, leagues] = await Promise.all([loadTeamEvents(userId), loadRiderStats(userId), loadMyCircuits(userId)]);
      last = { userId, events, riders, leagues, league: leagues[0] ? await loadLeague(leagues[0]) : null };
      setD(last); setError(null);
    } catch (e) { setError((e as Error).message); }
  }, [userId]);
  useEffect(() => { load(); }, [load]);
  // Al volver a la app se pone al día; con algo en marcha, también cada medio minuto
  const live = !!d?.events.some(isLive);
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', again);
    const t = live ? setInterval(again, 30000) : undefined;
    return () => { document.removeEventListener('visibilitychange', again); clearInterval(t); };
  }, [live, load]);
  if (!d) return <Loading home error={error} />;

  const today = new Date().toLocaleDateString('sv');
  const top = featured(d.events, today), jobs = todos(d.events, d.riders, today);
  const rest = d.events.filter(e => e.id !== top?.event.id);
  const next = rest.filter(e => !e.starts_on || e.starts_on >= today).reverse(), past = rest.filter(e => e.starts_on && e.starts_on < today);
  const clubs = new Set(d.riders.map(r => nameKey(r.club ?? '')).filter(Boolean)).size;
  const runs = d.events.some(e => e.role === 'director') || d.leagues.length > 0;
  const kpis: [number, string, string, string][] = [[d.events.length, 'evento', 'eventos', '/eventos'], [d.riders.length, 'rider', 'riders', '/riders'], [clubs, 'club', 'clubes', '/riders'], [d.leagues.length, 'liga', 'ligas', '/rankings']];
  const list = (title: string, l: PanelEvent[], n: number) => l.length > 0 && <section>
    <div className="sec"><h2>{title}</h2>{l.length > n && <Link className="lnk" href="/eventos">Ver todos</Link>}</div>
    <div className="group">{l.slice(0, n).map(e => <EventItem key={e.id} e={e} now={e.starts_on === today} live={isLive(e)} extra={e.riders ? `${e.riders} riders` : undefined} />)}</div>
  </section>;
  return (
    <>
      <Header />
      <main className="wrap dash">
        <div className="dashtop"><div><h1>Panel</h1><p>{new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
          <Link className="btn y" href="/nuevo"><Icon n="plus" />Nuevo evento</Link></div>
        {error && <p className="err" role="alert">No se ha podido actualizar: {error}</p>}
        {runs && <Search riders={d.riders} events={d.events} leagues={d.leagues} />}
        {top ? <Featured e={top.event} moment={top.moment} today={today} /> : <div className="empty card" style={{ marginBottom: 14 }}><Icon n="calendar" /><h3>Aún no hay eventos</h3>Crea el primero, añade las categorías e invita a los jueces. Aquí verás cómo va todo.</div>}
        {runs && <nav className="kpis" aria-label="Resumen">{kpis.map(([n, one, many, href]) => <Link key={many} href={href}><b>{n}</b><span>{n === 1 ? one : many}</span></Link>)}</nav>}
        <div className="cols2">
          {jobs.length > 0 && <div className="side"><Jobs jobs={jobs} /></div>}
          <div className="evs">
            {list('Próximos eventos', next, 4)}
            {list('Eventos anteriores', past, 5)}
          </div>
          {d.league && <div className="side"><Leaders l={d.league} more={d.leagues.length > 1} /></div>}
        </div>
      </main>
      <MainTabs active="panel" />
    </>
  );
}

function Featured({ e, moment, today }: { e: PanelEvent; moment: Moment; today: string }) {
  const director = e.role === 'director', running = e.heats.filter(h => h.status === 'live'), n = e.starts_on ? daysTo(e.starts_on, today) : null;
  const label = { live: 'En vivo', today: 'Hoy', next: n == null ? 'Sin fecha' : n === 1 ? 'Mañana' : `Faltan ${n} días`, last: 'Último evento' }[moment];
  const done = e.heats.filter(h => h.status === 'done').length;
  const acts: [string, string, IconName][] = moment === 'live' || moment === 'today'
    ? [[`/e/${e.id}/juez`, e.role === 'judge' ? 'Puntuar' : 'Panel del juez', 'judge'], [`/e/${e.id}`, 'Ver en vivo', 'live'], [`/e/${e.id}/pizarra`, 'Pizarra', 'screen']]
    : moment === 'next' ? [director ? [`/e/${e.id}/gestion`, 'Preparar evento', 'settings'] : [`/e/${e.id}`, 'Abrir evento', 'next'], [`/e/${e.id}/categorias`, 'Categorías', 'list'], [`/e/${e.id}/cronograma`, 'Cronograma', 'clock']]
      : [[`/e/${e.id}/categorias`, 'Ver resultados', 'trophy'], ...(director ? [[`/e/${e.id}/gestion`, 'Gestión', 'settings'] as [string, string, IconName]] : [])];
  return (
    <section className="hero feat" aria-label="Evento destacado">
      <Speed />
      <span className={`st${moment === 'live' ? ' live' : ''}`}>{moment === 'live' && <span className="dot" />}{label}</span>
      <h1><Link href={`/e/${e.id}`}>{e.name}</Link></h1>
      {running.length > 0 && <p className="now">{running.map(h => [h.category?.name, h.round?.name, `serie ${h.number}`].filter(Boolean).join(', ')).join(' · ')}</p>}
      <div className="facts">
        <span><Icon n="wheel" />{e.discipline}</span>
        {e.starts_on && <span><Icon n="calendar" />{new Date(`${e.starts_on}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}</span>}
        {e.place && <span><Icon n="pin" />{e.place}</span>}
      </div>
      <div className="stats">
        <div><b>{e.categories}</b><span>Categorías</span></div>
        <div><b>{e.riders}</b><span>Riders</span></div>
        {e.heats.length > 0 ? <div><b>{done}/{e.heats.length}</b><span>Series hechas</span></div> : !e.imported && <div><b>{e.judges}</b><span>Jueces</span></div>}
      </div>
      <div className="acts">{acts.map(([href, name, icon], i) => <Link key={href} className={`btn sm ${i ? 'ghost' : 'y'}`} href={href}><Icon n={icon} />{name}</Link>)}</div>
    </section>
  );
}

const JOB: Record<Todo['kind'], IconName> = { entries: 'user', results: 'trophy', setup: 'settings', riders: 'riders' };
function Jobs({ jobs }: { jobs: Todo[] }) {
  const [all, setAll] = useState(false);
  return <section>
    <div className="sec"><h2>Por hacer</h2></div>
    <div className="group todo">{jobs.slice(0, all ? undefined : 4).map(j => <Link key={j.key} className="item" href={j.href}><span className="av"><Icon n={JOB[j.kind]} /></span><span className="tx"><b>{j.title}</b><span className="sub">{j.sub}</span></span><Icon n="next" /></Link>)}</div>
    {jobs.length > 4 && !all && <button className="lnk" onClick={() => setAll(true)}>Ver {jobs.length - 4} más</button>}
  </section>;
}

function Leaders({ l, more }: { l: League; more: boolean }) {
  return <section>
    <div className="sec"><h2>Líderes de la liga</h2>{more && <Link className="lnk" href="/rankings">Ver ligas</Link>}</div>
    <div className="group">
      <Link className="item" href={`/t/${l.circuit.id}`}><span className="av"><Icon n="trophy" /></span><span className="tx"><b>{l.circuit.name}</b><span className="sub">{l.total ? `${l.done} de ${l.total} eventos con resultado oficial` : 'Aún no tiene eventos'}</span></span><Icon n="next" /></Link>
      {l.leaders.map(x => <Link key={x.key} className="lead" href={`/t/${l.circuit.id}?cat=${encodeURIComponent(x.key)}`}><span><small>{x.label}</small><b>{x.name}</b>{x.tied && <span className="tie">Empate</span>}</span><span className="tot">{x.points.toLocaleString('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' })}</span></Link>)}
    </div>
  </section>;
}
