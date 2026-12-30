'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { loadLeagues, loadPublicEvents, type LeagueRow, type PublicEvent } from '@/lib/actions';
import { EVENT_PHASE } from '@/lib/phase';
import { paths } from '@/lib/paths';
import { regState } from '@/lib/registration';
import { EventItem } from './event-item';
import { problem } from './notices';
import { Icon } from './icons';
import { LeagueItem } from './league-item';
import { Header, Loading, MainTabs, Speed } from './ui';

let last: { events: PublicEvent[]; leagues: LeagueRow[] } | null = null;

/** Portada de quien entra sin cuenta: eventos y ligas públicos, según estén en curso, por llegar o finalizados. Solo para mirar. */
export function Landing() {
  const [d, setD] = useState(last);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [events, leagues] = await Promise.all([loadPublicEvents(), loadLeagues()]);
      setD(last = { events, leagues }); setError(null);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    load();
    // El estado cambia con la hora y con las series: se pone al día al volver y cada minuto
    const again = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', again);
    const t = setInterval(again, 60000);
    return () => { document.removeEventListener('visibilitychange', again); clearInterval(t); };
  }, [load]);
  if (!d) return <Loading home error={error} />;

  const today = new Date().toLocaleDateString('sv');
  const now = d.events.filter(e => e.phase === 'now'), next = d.events.filter(e => e.phase === 'next').reverse(), done = d.events.filter(e => e.phase === 'done');
  const top = now[0] ?? next.find(e => e.starts_on) ?? next[0] ?? done[0];
  const list = (title: string, l: PublicEvent[], n: number) => l.length > 0 && <section>
    <div className="sec"><h2>{title}</h2>{l.length > n && <Link className="lnk" href="/eventos">Ver todos</Link>}</div>
    <div className="group">{l.slice(0, n).map(e => <EventItem key={e.id} e={e} pub phase={e.phase} now={e.starts_on === today} />)}</div>
  </section>;
  return (
    <>
      <Header notices={error ? [problem('no se ha podido actualizar. Lo que ves puede no estar al día.')] : undefined} />
      <main className="wrap dash">
        <div className="dashtop"><div><h1>Eventos y ligas</h1><p>Resultados y clasificaciones</p></div><Link className="btn" href="/login">Entrar</Link></div>
        {top && <Top e={top} />}
        {!d.events.length && !d.leagues.length && <div className="empty card"><Icon n="calendar" /><h3>Aún no hay eventos</h3>Aparecerán aquí cuando una organización publique los suyos.</div>}
        <div className="cols2">
          {d.leagues.length > 0 && <div className="side"><section>
            <div className="sec"><h2>Ligas</h2>{d.leagues.length > 4 && <Link className="lnk" href="/rankings">Ver todas</Link>}</div>
            <div className="group">{d.leagues.slice(0, 4).map(c => <LeagueItem key={c.id} c={c} />)}</div>
          </section></div>}
          <div className="evs">
            {list('En curso', now, 6)}
            {list('Próximos eventos', next, 6)}
            {done.length > 0 && !now.length && !next.length && <section><div className="sec"><h2>Próximos eventos</h2></div><p className="card sub" style={{ margin: 0 }}>Todavía no hay ninguno anunciado.</p></section>}
            {list('Eventos finalizados', done, 6)}
          </div>
        </div>
      </main>
      <MainTabs active="panel" />
    </>
  );
}

function Top({ e }: { e: PublicEvent }) {
  const to = paths(e.id, true), open = e.phase !== 'done' && regState(e) === 'open';
  return (
    <section className="hero feat" aria-label="Evento destacado">
      <Speed />
      <span className="st">{e.phase === 'done' ? 'Último evento' : EVENT_PHASE[e.phase]}</span>
      <h1><Link href={to.home}>{e.name}</Link></h1>
      <div className="facts">
        <span><Icon n="wheel" />{e.discipline}</span>
        {e.starts_on && <span><Icon n="calendar" />{new Date(`${e.starts_on}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}</span>}
        {e.place && <span><Icon n="pin" />{e.place}</span>}
      </div>
      <div className="acts">
        {e.phase === 'now' && <Link className="btn sm y" href={to.home}><Icon n="live" />Ver en directo</Link>}
        {open && <Link className={`btn sm ${e.phase === 'now' ? 'ghost' : 'y'}`} href={`/e/${e.id}/inscripcion`}><Icon n="user" />Inscribirse</Link>}
        {e.phase === 'next' ? <Link className="btn sm ghost" href={to.home}><Icon n="next" />Ver evento</Link>
          : <Link className={`btn sm ${e.phase === 'done' ? 'y' : 'ghost'}`} href={`${to.home}/resultados`}><Icon n="trophy" />Ver resultados</Link>}
      </div>
    </section>
  );
}
