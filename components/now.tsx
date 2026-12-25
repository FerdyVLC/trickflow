'use client';
import Link from 'next/link';
import type { EventView } from '@/lib/derive';
import { paths } from '@/lib/paths';
import { regState, when } from '@/lib/registration';
import { formatCode } from '@/lib/scoring';
import { OnTrack } from './clock';
import { CronoRow } from './crono';
import { Icon } from './icons';
import { Badge, EventHero, HeatRows, Timer, Total } from './ui';

/** Cómo va el evento ahora: series en directo, las siguientes y los primeros de cada categoría. pub es la versión del público. */
export function Now({ v, pub }: { v: EventView; pub?: boolean }) {
  const id = v.b.event.id, to = paths(id, pub);
  const sch = v.schedule();
  const live = sch.filter(x => x.heat.status === 'live');
  const next = sch.filter(x => x.heat.status === 'scheduled').slice(0, 4);
  const cats = v.categories();
  const tops = cats.map(c => ({ c, top: v.podium(c.id) })), over = v.status() === 'done';
  // Lo que ocupa el nombre más largo, con sitio para la nota resaltada de los empates
  const longest = Math.max(12, ...tops.flatMap(x => x.top.map(r => v.athleteName(r.athleteId).length + (r.tied ? 3 : 0))));
  const ev = v.b.event, reg = regState(ev);
  return (
    <>
      <EventHero v={v} />
      {(reg === 'open' || reg === 'soon') && <div className="card regcta">
        <div><b>{reg === 'open' ? 'Inscripción abierta' : 'Inscripción próximamente'}</b><div className="sub">{reg === 'open' ? ev.reg_closes_at && `Hasta el ${when(ev.reg_closes_at)}` : `Desde el ${when(ev.reg_opens_at!)}`}</div></div>
        {reg === 'open' && <Link className="btn y" href={`/e/${id}/inscripcion`}>Apuntarme</Link>}
      </div>}
      {!cats.length ? (
        <div className="empty card"><Icon n="list" /><h3>El evento está vacío</h3>{pub ? 'Las categorías y los riders aparecerán aquí.' : 'El director crea las categorías, apunta riders y genera el sorteo en Gestión.'}</div>
      ) : <>
        {v.imported ? <div className="card"><b>Competición trasladada de otra aplicación.</b><div className="sub">Conserva los resultados que se publicaron. No tiene series ni cronograma.</div></div> : <>{live.length ? live.map(({ heat: h, category: c }) => (
          <Link key={h.id} className="heat live livecard" href={to.heat(h.id)}>
            <div className="hh"><Badge status="live" /><Timer v={v} heat={h} /></div>
            <h2>{c.name}</h2>
            <div className="sub">{v.heatName(h)} · {formatCode(v.heatFormat(h))}</div>
            {h.clock && <div style={{ marginTop: 10 }}><OnTrack v={v} h={h} /></div>}
            <div style={{ marginTop: 10 }}><HeatRows v={v} heat={h} /></div>
            <div className="more">Ver hoja de la serie<Icon n="next" /></div>
          </Link>
        )) : <div className="card"><b>No hay ninguna serie en marcha.</b><div className="sub">{pub ? 'Cuando empiece una, aparecerá aquí sola.' : 'El juez principal la inicia desde su panel.'}</div></div>}
        <div className="sec"><h2>Próximas series</h2><Link className="lnk" href={to.schedule}>{pub ? 'Ver horario' : 'Ver cronograma'}</Link></div>
        {next.length ? <div className="group">{next.map(x => <CronoRow key={x.heat.id} v={v} pub={pub} item={x} />)}</div> : <div className="sub">No quedan series programadas.</div>}</>}
        <div className="sec"><h2>Categorías</h2></div>
        <div className="pods" style={{ '--n': longest } as React.CSSProperties}>{tops.map(({ c, top }) => {
          const hs = v.heats(c.id), n = v.athletes(c.id).length;
          const done = !!v.imported || hs.length > 0 && hs.every(h => h.status === 'done') && hs.some(h => v.roundIdx(h) === v.rounds(c.id).length - 1);
          const riders = `${n} ${n === 1 ? 'rider' : 'riders'}`;
          return (
            <Link key={c.id} className="heat pod" href={to.category(c.id)}>
              <div className="hh"><b>{c.name}</b>{over ? <span className="sub">{riders}<Icon n="next" /></span> : <Badge status={done ? 'done' : hs.some(h => h.status === 'live') ? 'live' : 'scheduled'} text={done ? 'Resultados' : undefined} />}</div>
              {top.length ? top.map(r => (
                <div key={r.athleteId} className={`pr p${r.finalPosition}`}><span className="p">{r.finalPosition}</span><span className="nm">{v.athleteName(r.athleteId)}</span><span className="t"><Total r={r} /></span></div>
              )) : <div className="sub">{v.imported ? 'Nadie obtuvo puesto.' : `${riders} · ${v.rounds(c.id).map(r => r.name).join(' → ')}`}</div>}
            </Link>
          );
        })}</div>
      </>}
    </>
  );
}
