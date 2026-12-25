'use client';
import Link from 'next/link';
import type { EventView } from '@/lib/derive';
import { rankSubset } from '@/lib/scoring';
import type { CategoryRow } from '@/lib/types';
import { Icon } from './icons';
import { Tie, Total } from './ui';

/** Resultado de una categoría. links enlaza cada rider con su ficha. */
export function Result({ v, c, links = true }: { v: EventView; c: CategoryRow; links?: boolean }) {
  const res = v.result(c.id);
  if (!res.length) return <div className="empty card"><Icon n="trophy" />Los resultados aparecen en cuanto haya notas.</div>;
  const rounds = v.rounds(c.id);
  const fin = v.finished(c.id);
  const divs = v.divisions(c.id);
  const list = (rows: typeof res) => (
    <div className="group">{rows.map(r => {
      const a = v.athlete(r.athleteId);
      return (
        <div key={r.athleteId} className={`rk${r.hasScores ? ` p${r.finalPosition}` : ''}`}><div className="pos">{(r.hasScores && r.finalPosition) || '–'}</div>
          <div>{links && a?.rider_id ? <Link className="rl" href={`/r/${a.rider_id}`}><b>{a.name}</b></Link> : <b>{a?.name}</b>}{r.tied && <Tie />}<div className="sub">{[a?.club, rounds[r.roundIdx]?.name].filter(Boolean).join(' · ')}</div></div>
          <div className="tot"><Total r={r} /></div></div>
      );
    })}</div>
  );
  return (
    <>
      <p className="sub">{fin ? v.b.event.results_at ? 'Resultado oficial publicado.' : 'Resultado final.' : 'Resultado provisional: la competición sigue en curso.'} Se ordena por la ronda más avanzada que alcanzó cada rider y después por nota.</p>
      {divs.length ? <>
        {divs.map(d => <section key={d ?? ''}><div className="sec"><h3>{d ?? 'Sin subcategoría'}</h3></div>{list(rankSubset(res.filter(r => v.division(r.athleteId) === d)))}</section>)}
        <div className="sec"><h3>Todos juntos</h3></div>
      </> : null}
      {list(res)}
    </>
  );
}
