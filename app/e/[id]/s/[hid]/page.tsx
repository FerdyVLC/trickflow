'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { fmt1, fmt2, fmtOf } from '@/lib/derive';
import { formatCode } from '@/lib/scoring';
import { Badge, EventTabs, Header, HeatControl, Loading, Timer } from '@/components/ui';
import { Icon } from '@/components/icons';

export default function HeatSheet() {
  const { id, hid } = useParams<{ id: string; hid: string }>();
  const { user } = useSession();
  const { view: v, error } = useEvent(id);
  if (!v) return <Loading error={error} />;
  const h = v.b.heats.find(x => x.id === hid);
  if (!h) return <Loading error="Serie no encontrada" />;
  const c = v.category(h.category_id)!;
  const rows = v.heatRanking(h);
  const role = v.roleOf(user?.id);
  const canRun = role === 'director' || role === 'head_judge';
  const labels = rows[0]?.rides ?? [];
  return (
    <>
      <Header title={c.name} sub={v.heatName(h)} bar={v.b.event.name} back={`/e/${id}/c/${c.id}`} meta={<><Badge status={h.status} heat /><Timer v={v} heat={h} /></>} />
      <main className="wrap">
        {canRun && <div className="bar"><HeatControl h={h} /><Link className="btn ghost" href={`/e/${id}/juez?serie=${h.id}`}><Icon n="judge" />Panel del juez principal</Link></div>}
        <p className="sub">Cada casilla es la media del panel y debajo va la nota de cada juez. En amarillo, lo que cuenta para el total{v.rules.requireApproval ? '; en cursiva, notas pendientes de aprobar' : ''}. Formato: {formatCode(fmtOf(c))}.</p>
        <div className="scroll"><table className="sheet">
          <thead><tr><th className="rd">Rider</th><th>Total</th>{labels.map(l => <th key={l.i} style={{ textAlign: 'center' }}>{l.short}</th>)}</tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.athleteId}>
              <td className="rd"><b><i>{r.hasScores ? r.position : '–'}</i>{v.athleteName(r.athleteId)}</b><div className="mini">{v.athlete(r.athleteId)?.club}</div></td>
              <td className="tt">{r.hasScores ? fmt2(r.total) : '–'}
                {r.hasScores && r.need && <small>{r.need.kind === 'win' ? `Gana por ${fmt2(r.need.by)}` : r.need.kind === 'need' ? `Necesita ${fmt2(r.need.value)}` : `Comb. ${fmt2(r.need.target)}`}</small>}</td>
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
      </main>
      <EventTabs id={id} active="" />
    </>
  );
}

