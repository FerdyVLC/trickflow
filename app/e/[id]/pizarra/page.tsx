'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useEvent } from '@/lib/hooks';
import { hm, type EventView } from '@/lib/derive';
import { rideLabels } from '@/lib/scoring';
import { ClockFace, armSound } from '@/components/clock';
import { Qr, usePublicUrl } from '@/components/share';
import { Loading, Tie, Timer, Total } from '@/components/ui';

type Item = ReturnType<EventView['schedule']>[number];

/** Pantalla para proyectar: serie en directo, rider en pista y la siguiente. ?pista=1 limita a una pista; ?crono=1 deja solo el cronómetro. */
function Board() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const { view: v, error } = useEvent(id);
  const [full, setFull] = useState(false);
  const url = usePublicUrl(id);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    // Que la pantalla no se apague mientras se proyecta
    let lock: WakeLockSentinel | undefined;
    const keep = async () => { try { if (document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen'); } catch { /* no disponible */ } };
    keep();
    document.addEventListener('visibilitychange', keep);
    return () => { document.removeEventListener('fullscreenchange', on); document.removeEventListener('visibilitychange', keep); lock?.release().catch(() => undefined); };
  }, []);
  if (!v) return <Loading error={error} />;
  const track = params.get('pista') ? Number(params.get('pista')) - 1 : null, only = params.get('crono') === '1';
  const sch = v.schedule().filter(x => track === null || x.track === track);
  const live = sch.filter(x => x.heat.status === 'live');
  const next = sch.filter(x => x.heat.status === 'scheduled');
  const qr = !only && v.b.event.published && url && <><span>Síguelo en<br /> tu móvil</span><Qr text={url} label="Código QR para seguir la competición en el móvil" /></>;
  // Con una serie en directo va en la esquina, solo si no pisa la clasificación
  const small = live.length === 1 && v.heatAthletes(live[0].heat.id).length <= 8;
  const link = (q: Record<string, string | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, x] of Object.entries(q)) if (x === null) p.delete(k); else p.set(k, x);
    return `/e/${id}/pizarra${p.size ? `?${p}` : ''}`;
  };
  return (
    <main className={`board${only ? ' solo' : ''}`}>
      <header><b>{v.b.event.name}</b>{track !== null && <span>{v.trackName(track)}</span>}{qr && live.length > 0 && small && <div className="bq">{qr}</div>}</header>
      <div className="bx">{live.length ? live.map(x => <Live key={x.heat.id} v={v} item={x} only={only} showTrack={track === null && v.tracks.length > 1} />)
        : next[0] ? <section><p className="bk">A continuación, {hm(next[0].start)}</p><h1>{next[0].category.name}</h1><p className="bs">{v.heatName(next[0].heat)}</p>
          {!only && <ol className="bl">{v.heatAthletes(next[0].heat.id).map((a, i) => <li key={a}><span className="p">{i + 1}</span><span>{v.athleteName(a)}</span><span className="c">{v.athlete(a)?.club}</span></li>)}</ol>}</section>
          : <section><h1>{sch.length ? 'No quedan series por jugar' : 'Todavía no hay series'}</h1></section>}
        {!live.length && qr && <div className="bq idle">{qr}</div>}</div>
      {!only && live.length > 0 && next[0] && <footer><span>A continuación</span><b>{next[0].category.name}</b><span>{v.heatName(next[0].heat)} · {hm(next[0].start)}</span></footer>}
      {!full && <nav className="bt" aria-label="Opciones de la pizarra">
        <Link href={`/e/${id}`}>Salir</Link>
        <Link href={link({ crono: only ? null : '1' })} replace>{only ? 'Ver clasificación' : 'Solo cronómetro'}</Link>
        {v.tracks.length > 1 && <><Link href={link({ pista: null })} replace aria-current={track === null || undefined}>Todas las pistas</Link>
          {v.tracks.map((t, i) => <Link key={i} href={link({ pista: String(i + 1) })} replace aria-current={track === i || undefined}>{t}</Link>)}</>}
        <button onClick={() => { armSound(); document.documentElement.requestFullscreen?.().catch(() => undefined); }}>Pantalla completa</button>
      </nav>}
    </main>
  );
}

function Live({ v, item: { heat: h, category: c, track }, only, showTrack }: { v: EventView; item: Item; only: boolean; showTrack: boolean }) {
  const k = h.clock;
  return (
    <section className={only ? '' : 'two'}>
      <div><p className="bk"><i className="dot" />En vivo{showTrack && ` · ${v.trackName(track)}`} <Timer v={v} heat={h} /></p>
      <h1>{c.name}</h1><p className="bs">{v.heatName(h)}</p>
      {k && <div className="bn"><div><small>En pista</small><b>{v.athleteName(k.a)}</b><span>{rideLabels(v.heatFormat(h)).find(l => l.i === k.r)?.label}</span></div><ClockFace c={k} sound /></div>}</div>
      {!only && <ol className="bl">{v.heatRanking(h).map(r => (
        <li key={r.athleteId} className={`${r.position === 1 && r.hasScores ? 'lead' : ''}${k?.a === r.athleteId ? ' on' : ''}`}>
          <span className="p">{r.hasScores && !r.out ? r.position : '–'}</span><span>{v.athleteName(r.athleteId)}{r.tied && <Tie />}</span><span className="t"><Total r={r} /></span></li>
      ))}</ol>}
    </section>
  );
}

export default function Page() { return <Suspense><Board /></Suspense>; }
