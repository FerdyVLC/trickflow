'use client';
import { fmt1, fmt2, needText, type EventView } from '@/lib/derive';
import { formatCode } from '@/lib/scoring';
import type { HeatRow } from '@/lib/types';
import { Tie, Total } from './ui';

/** Hoja de una serie: cada rider con todos sus rides. pending explica las notas sin aprobar, que solo ve el equipo. */
export function HeatSheet({ v, h, pending }: { v: EventView; h: HeatRow; pending?: boolean }) {
  const rows = v.heatRanking(h), f = v.heatFormat(h);
  const labels = rows[0]?.rides ?? [];
  return (
    <>
      <p className="sub">Cada casilla es la media del panel y debajo va la nota de cada juez. En amarillo, lo que cuenta para el total{v.rules.requireApproval && pending ? '; en cursiva, notas pendientes de aprobar' : ''}. Formato: {formatCode(f)}.</p>
      <div className="scroll"><table className="sheet">
        <thead><tr><th className="rd">Rider</th><th>Total</th>{labels.map(l => <th key={l.i} style={{ textAlign: 'center' }}>{l.short}</th>)}</tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.athleteId}>
            <td className="rd"><b><i>{r.hasScores && !r.out ? r.position : '–'}</i>{v.athleteName(r.athleteId)}</b>{r.tied && <Tie />}<div className="mini">{[v.athlete(r.athleteId)?.club, v.division(r.athleteId)].filter(Boolean).join(' · ')}</div></td>
            <td className="tt"><Total r={r} />
              {r.hasScores && r.need && <small>{needText(r.need, f)}</small>}</td>
            {r.rides.map(x => {
              const val = x.v;
              const cls = val?.dns ? 'dns' : r.counted.has(x.i) ? 'cnt' : val && !val.final ? 'pend' : '';
              return (
                <td key={x.i} className={`rc ${cls}`}>
                  {!val ? <b style={{ color: 'var(--mute)' }}>·</b> : val.dns ? <b>DNS</b> : <>
                    <b>{fmt2(val.value)}<span className="tag">{x.t}</span></b>
                    <div className="js">{val.judgeScores.map((z, k) => <div key={k}>{z == null ? '·' : fmt1(z)}</div>)}</div>
                  </>}
                </td>
              );
            })}
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
