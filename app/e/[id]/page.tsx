'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEvent } from '@/lib/hooks';
import { fmt2 } from '@/lib/derive';
import { CronoRow } from '@/components/crono';
import { formatCode } from '@/lib/scoring';
import { fmtOf } from '@/lib/derive';
import { Badge, EventHeader, EventTabs, HeatRows, Loading, Timer } from '@/components/ui';

export default function Live() {
  const { id } = useParams<{ id: string }>();
  const { view: v, error } = useEvent(id);
  if (!v) return <Loading error={error} />;
  const sch = v.schedule();
  const live = sch.filter(x => x.heat.status === 'live');
  const next = sch.filter(x => x.heat.status === 'scheduled').slice(0, 4);
  const cats = v.categories();
  return (
    <>
      <EventHeader v={v} />
      <main className="wrap">
        {!cats.length ? (
          <div className="empty card"><h3>El evento está vacío</h3>El director crea las categorías, apunta riders y genera el sorteo en Gestión.</div>
        ) : <>
          {live.length ? live.map(({ heat: h, category: c }) => (
            <Link key={h.id} className="livecard" href={`/e/${id}/s/${h.id}`}>
              <div className="hh"><Badge status="live" /><Timer v={v} heat={h} /></div>
              <h2 style={{ margin: '10px 0 2px', color: 'var(--y)' }}>{c.name}</h2>
              <div className="sub">{v.heatName(h)} · {formatCode(fmtOf(c))}</div>
              <div style={{ marginTop: 10 }}><HeatRows v={v} heat={h} /></div>
            </Link>
          )) : <div className="card"><b>No hay ninguna serie en marcha.</b><div className="sub">El juez principal la inicia desde su panel.</div></div>}
          <div className="sec"><h2>Próximas series</h2><Link className="sub" href={`/e/${id}/cronograma`}>Cronograma completo ›</Link></div>
          {next.length ? <div className="list">{next.map(x => <CronoRow key={x.heat.id} v={v} item={x} />)}</div> : <div className="sub">No quedan series programadas.</div>}
          <div className="sec"><h2>Categorías</h2></div>
          <div className="grid2">{cats.map(c => {
            const res = v.result(c.id).slice(0, 3);
            const hs = v.heats(c.id);
            const done = hs.length > 0 && hs.every(h => h.status === 'done') && hs.some(h => v.roundIdx(h) === v.rounds(c.id).length - 1);
            return (
              <Link key={c.id} className="heat" href={`/e/${id}/c/${c.id}`}>
                <div className="hh"><b>{c.name}</b><Badge status={done ? 'done' : hs.some(h => h.status === 'live') ? 'live' : 'scheduled'} text={done ? 'Resultados' : undefined} /></div>
                {res.length && res[0].hasScores ? res.map(r => (
                  <div key={r.athleteId} className="hr"><span className="p">{r.finalPosition}</span><span>{v.athleteName(r.athleteId)}</span><span className="t">{fmt2(r.total)}</span></div>
                )) : <div className="sub">{v.athletes(c.id).length} riders · {v.rounds(c.id).map(r => r.name).join(' → ')}</div>}
              </Link>
            );
          })}</div>
        </>}
      </main>
      <EventTabs id={id} active="" />
    </>
  );
}
