'use client';
import Link from 'next/link';
import { fmt2, type EventView } from '@/lib/derive';
import type { CategoryRow } from '@/lib/types';
import { Icon } from './icons';
import { Tie, Total } from './ui';

/** Resultado de una categoría. links enlaza cada rider con su ficha. */
export function Result({ v, c, links = true }: { v: EventView; c: CategoryRow; links?: boolean }) {
  const res = v.standing(c.id);
  if (!res.length) return <div className="empty card"><Icon n="trophy" />Los resultados aparecen en cuanto haya notas.</div>;
  const rounds = v.rounds(c.id);
  const fin = v.finished(c.id);
  const divs = v.divisions(c.id);
  const list = (rows: typeof res) => (
    <div className="group">{rows.map(r => {
      const a = v.athlete(r.athleteId), notes = v.attempts(r.athleteId);
      const row = (
        <div key={r.athleteId} className={`rk${r.finalPosition ? ` p${r.finalPosition}` : ''}`}><div className="pos">{r.finalPosition || '–'}</div>
          <div>{links && a?.rider_id ? <Link className="rl" href={`/r/${a.rider_id}`}><b>{a.name}</b></Link> : <b>{a?.name}</b>}{r.tied && <Tie />}<div className="sub">{[a?.club, rounds[r.roundIdx]?.name].filter(Boolean).join(' · ')}</div></div>
          <div className="tot"><Total r={r} /></div></div>
      );
      return !notes.length ? row : <div key={r.athleteId} className="sr">{row}
        <details><summary className="lnk">Ver notas</summary><div className="ev">{notes.map((n, i) => [
          <span key={i}>{n.l}{!!n.j?.length && <span className="sub"> ({n.j.map(x => fmt2(x)).join(' · ')})</span>}</span>, <span key={`${i}v`}>{fmt2(n.v)}</span>])}</div></details></div>;
    })}</div>
  );
  return (
    <>
      <p className="sub">{v.imported ? `Resultado oficial, trasladado de otra aplicación. ${v.imported}` : <>{fin ? v.b.event.results_at ? 'Resultado oficial publicado.' : 'Resultado final.' : 'Resultado provisional: la competición sigue en curso.'} Se ordena por la ronda más avanzada que alcanzó cada rider y después por nota.</>}</p>
      {divs.length ? <>
        {divs.map(d => <section key={d ?? ''}><div className="sec"><h3>{d ?? 'Sin subcategoría'}</h3></div>{list(v.standing(c.id, d))}</section>)}
        <div className="sec"><h3>Todos juntos</h3></div>
      </> : null}
      {list(res)}
    </>
  );
}
