'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEvent } from '@/lib/hooks';
import { regState, when } from '@/lib/registration';
import { CronoRow } from '@/components/crono';
import { OnTrack } from '@/components/clock';
import { formatCode } from '@/lib/scoring';
import { Badge, EventHeader, EventHero, EventTabs, HeatRows, Loading, Tie, Timer, Total } from '@/components/ui';
import { Icon } from '@/components/icons';

export default function Live() {
  const { id } = useParams<{ id: string }>();
  const { view: v, error } = useEvent(id);
  if (!v) return <Loading error={error} />;
  const sch = v.schedule();
  const live = sch.filter(x => x.heat.status === 'live');
  const next = sch.filter(x => x.heat.status === 'scheduled').slice(0, 4);
  const cats = v.categories();
  const ev = v.b.event, reg = regState(ev);
  return (
    <>
      <EventHeader v={v} />
      <main className="wrap">
        <EventHero v={v} />
        {(reg === 'open' || reg === 'soon') && <div className="card regcta">
          <div><b>{reg === 'open' ? 'Inscripción abierta' : 'Inscripción próximamente'}</b><div className="sub">{reg === 'open' ? ev.reg_closes_at && `Hasta el ${when(ev.reg_closes_at)}` : `Desde el ${when(ev.reg_opens_at!)}`}</div></div>
          {reg === 'open' && <Link className="btn y" href={`/e/${id}/inscripcion`}>Apuntarme</Link>}
        </div>}
        {!cats.length ? (
          <div className="empty card"><Icon n="list" /><h3>El evento está vacío</h3>El director crea las categorías, apunta riders y genera el sorteo en Gestión.</div>
        ) : <>
          {live.length ? live.map(({ heat: h, category: c }) => (
            <Link key={h.id} className="heat live livecard" href={`/e/${id}/s/${h.id}`}>
              <div className="hh"><Badge status="live" /><Timer v={v} heat={h} /></div>
              <h2>{c.name}</h2>
              <div className="sub">{v.heatName(h)} · {formatCode(v.heatFormat(h))}</div>
              {h.clock && <div style={{ marginTop: 10 }}><OnTrack v={v} h={h} /></div>}
              <div style={{ marginTop: 10 }}><HeatRows v={v} heat={h} /></div>
              <div className="more">Ver hoja de la serie<Icon n="next" /></div>
            </Link>
          )) : <div className="card"><b>No hay ninguna serie en marcha.</b><div className="sub">El juez principal la inicia desde su panel.</div></div>}
          <div className="sec"><h2>Próximas series</h2><Link className="lnk" href={`/e/${id}/cronograma`}>Ver cronograma</Link></div>
          {next.length ? <div className="group">{next.map(x => <CronoRow key={x.heat.id} v={v} item={x} />)}</div> : <div className="sub">No quedan series programadas.</div>}
          <div className="sec"><h2>Categorías</h2></div>
          <div className="grid2">{cats.map(c => {
            const res = v.result(c.id).slice(0, 3);
            const hs = v.heats(c.id);
            const done = hs.length > 0 && hs.every(h => h.status === 'done') && hs.some(h => v.roundIdx(h) === v.rounds(c.id).length - 1);
            return (
              <Link key={c.id} className="heat" href={`/e/${id}/c/${c.id}`}>
                <div className="hh"><b>{c.name}</b><Badge status={done ? 'done' : hs.some(h => h.status === 'live') ? 'live' : 'scheduled'} text={done ? 'Resultados' : undefined} /></div>
                {res.length && res[0].hasScores ? res.map(r => (
                  <div key={r.athleteId} className={`hr${r.finalPosition === 1 ? ' lead' : ''}`}><span className="p">{r.finalPosition || '–'}</span><span>{v.athleteName(r.athleteId)}{r.tied && <Tie />}</span><span className="t"><Total r={r} /></span></div>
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
