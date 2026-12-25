'use client';
import Link from 'next/link';
import { useState } from 'react';
import { fmt2, type EventView } from '@/lib/derive';
import type { CategoryRow } from '@/lib/types';
import type { Ranking } from '@/lib/official';
import { Icon } from './icons';
import { RankingSwitch } from './official';
import { Tie, Total } from './ui';

/** Resultado de una categoría. links enlaza cada rider con su ficha. */
export function Result({ v, c, links = true }: { v: EventView; c: CategoryRow; links?: boolean }) {
  const [want, setWant] = useState<Ranking>('competicion');
  const which = v.rankings.includes(want) ? want : 'competicion';
  const res = v.ranking(which, c.id);
  if (!v.standing(c.id).length) return <div className="empty card"><Icon n="trophy" />Los resultados aparecen en cuanto haya notas.</div>;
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
      {v.rankings.length > 1 && <RankingSwitch value={which} onChange={setWant} />}
      <p className="sub">{v.imported ? `Resultado publicado, trasladado de otra aplicación. ${v.imported}` : <>{fin ? v.b.event.results_at ? 'Resultado publicado.' : 'Resultado final.' : 'Resultado provisional: la competición sigue en curso.'} Se ordena por la ronda más avanzada que alcanzó cada rider y después por nota.</>}</p>
      {divs.length ? <>
        {divs.filter(d => v.ranking(which, c.id, d).length).map(d => <section key={d ?? ''}><div className="sec"><h3>{d ?? 'Sin subcategoría'}</h3></div>{list(v.ranking(which, c.id, d))}</section>)}
        <div className="sec"><h3>Todos juntos</h3></div>
      </> : null}
      {res.length ? list(res) : <div className="empty card"><Icon n="trophy" />Todavía no hay riders de esta categoría en el ranking oficial.</div>}
    </>
  );
}
