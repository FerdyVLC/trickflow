'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { fmt1, fmt2, needText } from '@/lib/derive';
import { formatCode } from '@/lib/scoring';
import { Badge, EventTabs, Header, HeatControl, Loading, Tie, Timer, Total } from '@/components/ui';
import { OnTrack } from '@/components/clock';
import { HeatEditor } from '@/components/heat-editor';
import { Icon } from '@/components/icons';

export default function HeatSheet() {
  const { id, hid } = useParams<{ id: string; hid: string }>();
  const { user } = useSession();
  const { view: v, error } = useEvent(id);
  const [edit, setEdit] = useState(false);
  if (!v) return <Loading error={error} />;
  const h = v.b.heats.find(x => x.id === hid);
  if (!h) return <Loading error="Serie no encontrada" />;
  const c = v.category(h.category_id)!;
  const rows = v.heatRanking(h), f = v.heatFormat(h);
  const role = v.roleOf(user?.id);
  const canRun = role === 'director' || role === 'head_judge';
  const labels = rows[0]?.rides ?? [];
  const hidden = v.b.event.hide_names ? (a: string) => `Rider ${v.heatAthletes(h.id).indexOf(a) + 1}` : undefined;
  return (
    <>
      <Header title={c.name} sub={v.heatName(h)} bar={v.b.event.name} back={`/e/${id}/c/${c.id}`} meta={<><Badge status={h.status} heat /><Timer v={v} heat={h} /></>} />
      <main className="wrap">
        {canRun && <div className="bar"><HeatControl h={h} /><Link className="btn ghost" href={`/e/${id}/juez?serie=${h.id}`}><Icon n="judge" />Panel del juez principal</Link>
          {role === 'director' && !edit && <button className="btn ghost" onClick={() => setEdit(true)}>Cambiar riders</button>}</div>}
        {edit && role === 'director' && <HeatEditor v={v} h={h} onClose={() => setEdit(false)} />}
        <OnTrack v={v} h={h} name={role === 'judge' ? hidden : undefined} />
        <p className="sub">Cada casilla es la media del panel y debajo va la nota de cada juez. En amarillo, lo que cuenta para el total{v.rules.requireApproval && role ? '; en cursiva, notas pendientes de aprobar' : ''}. Formato: {formatCode(f)}.</p>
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
      </main>
      <EventTabs id={id} active="" />
    </>
  );
}

