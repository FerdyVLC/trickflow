'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { fmt1, fmt2, hm, type EventView } from '@/lib/derive';
import { OUT_LABEL, formatCode, maxFor, parseScore, rideLabels, rideValue, rideWarning, type OutStatus } from '@/lib/scoring';
import { deleteScore, setRideStatus, setRiderStatus, submitScore } from '@/lib/actions';
import { EventHeader, EventTabs, HeatControl, Loading, Out, Timer, initials, run, toast } from '@/components/ui';
import { ClockControl, OnTrack } from '@/components/clock';
import { Icon } from '@/components/icons';
import type { HeatRow } from '@/lib/types';

function JudgePage() {
  const { id } = useParams<{ id: string }>();
  const { user, ready } = useSession();
  const { view: v, error } = useEvent(id);
  if (!v || !ready) return <Loading error={error} />;
  const role = v.roleOf(user?.id);
  let body: React.ReactNode;
  if (!user) body = <div className="empty card"><Icon n="judge" /><h3>Entra para puntuar</h3>Usa el email con el que el director te invitó.<br /><Link className="btn y" href={`/login?next=/e/${id}/juez`}>Entrar</Link></div>;
  else if (role === 'judge') body = <Judge v={v} judgeId={user.id} />;
  else if (role === 'head_judge' || role === 'director') body = <HeadJudge v={v} />;
  else body = <div className="empty card"><Icon n="user" /><h3>No estás en el panel de este evento</h3>Pide al director que te invite con el email {user.email}.</div>;
  return <><EventHeader v={v} title={role === 'judge' ? 'Puntuar' : role ? 'Juez principal' : 'Juez'} /><main className="wrap">{body}</main><EventTabs id={id} active="juez" /></>;
}

function Judge({ v, judgeId }: { v: EventView; judgeId: string }) {
  const sch = v.schedule();
  const live = sch.filter(x => x.heat.status === 'live');
  const [sel, setSel] = useState<string | null>(null);
  const cur = live.find(x => x.heat.id === sel) ?? live[0];
  const [pad, setPad] = useState<Pad | null>(null);
  const me = v.b.members.find(m => m.user_id === judgeId);
  if (!cur) {
    const nx = sch.find(x => x.heat.status === 'scheduled');
    return <>
      <div className="who"><span className="av">{initials(me?.display_name ?? '')}</span>{me?.display_name || 'Juez'}</div>
      <div className="empty card"><Icon n="clock" /><h3>Esperando a que empiece una serie</h3>{nx ? `Siguiente: ${nx.category.name} · ${v.heatName(nx.heat)}, prevista a las ${hm(nx.start)}.` : 'No hay series programadas.'}<br />Esta pantalla se actualiza sola.</div>
    </>;
  }
  const { heat: h, category: c } = cur;
  const f = v.heatFormat(h), labels = rideLabels(f);
  const aths = v.heatAthletes(h.id), outs = v.outs(h.id);
  const mine = aths.filter(a => !outs[a]).flatMap(a => labels.filter(l => !v.idx.rideStatus(h.id, a, l.i)?.dns).map(l => v.idx.score(h.id, a, l.i, judgeId)));
  const todo = mine.length, sent = mine.filter(s => s != null).length;
  return (
    <>
      <div className="who"><span className="av">{initials(me?.display_name ?? '')}</span>{me?.display_name || 'Juez'}</div>
      {live.length > 1 && <div className="chips" style={{ marginBottom: 12 }}>{live.map(x => <button key={x.heat.id} className={`chip${x.heat.id === cur.heat.id ? ' on' : ''}`} onClick={() => setSel(x.heat.id)}>{x.category.name} · {v.heatName(x.heat)}</button>)}</div>}
      <div className="cur">
        <div><h2>{c.name}</h2><div className="sub">{v.heatName(h)} · {formatCode(f)}</div></div><Timer v={v} heat={h} />
      </div>
      <OnTrack v={v} h={h} name={v.b.event.hide_names ? a => `Rider ${aths.indexOf(a) + 1}` : undefined} />
      <div className="meter"><i style={{ width: `${todo ? sent / todo * 100 : 0}%` }} /></div>
      <p className="mini">{sent} de {todo} notas enviadas</p>
      {aths.map((a, i) => (
        <div key={a} className={`ath${h.clock?.a === a ? ' on' : ''}`}>
          <div className="nm"><b>{v.b.event.hide_names ? `Rider ${i + 1}` : v.athleteName(a)}</b><span className="mini">{outs[a] ? <Out s={outs[a]!} /> : `Salida ${i + 1}`}</span></div>
          <div className="rides">{labels.map(l => {
            const s = v.idx.score(h.id, a, l.i, judgeId);
            const st = v.idx.rideStatus(h.id, a, l.i), dns = st?.dns;
            const locked = v.rules.requireApproval && !!st?.approved;
            return <button key={l.i} className={`ride${dns ? ' dns' : s != null ? ' ok' : ''}`} disabled={!!dns || !!outs[a] || locked} aria-label={`${l.label}: ${dns ? 'DNS' : s != null ? fmt1(s) : 'sin nota'}${locked ? ', aprobada' : ''}`}
              onClick={() => setPad({ heat: h, athlete: a, ride: l.i, val: s != null ? String(s).replace('.', ',') : '' })}>
              <small>{l.short}{locked && ' ✓'}</small>{dns ? 'DNS' : s != null ? fmt1(s) : '—'}</button>;
          })}</div>
        </div>
      ))}
      {pad && <Keypad v={v} judgeId={judgeId} pad={pad} setPad={setPad} />}
    </>
  );
}

type Pad = { heat: HeatRow; athlete: string; ride: number; val: string };
/** Teclado de notas. Con asJudge, el juez principal escribe la nota de ese juez. */
function Keypad({ v, judgeId, pad, setPad, asJudge }: {
  v: EventView; judgeId: string; asJudge?: string;
  pad: Pad;
  setPad: (p: Pad | null) => void;
}) {
  const c = v.category(pad.heat.category_id)!;
  const f = v.heatFormat(pad.heat), label = rideLabels(f).find(l => l.i === pad.ride);
  const max = maxFor(v.rules, f, label?.t ?? 'R');
  const hide = v.b.event.hide_names && !asJudge;
  const idx = v.heatAthletes(pad.heat.id).indexOf(pad.athlete);
  const existing = v.idx.score(pad.heat.id, pad.athlete, pad.ride, judgeId);
  function key(k: string) {
    let t = pad.val;
    if (k === '⌫') t = t.slice(0, -1);
    else if (k === ',') { if (!t.includes(',')) t = (t || '0') + ','; }
    else {
      if (t === '0') t = '';
      const nt = t + k;
      if ((nt.split(',')[1] ?? '').length > 1) return;
      if (Number(nt.replace(',', '.')) > max) { toast(`El máximo es ${max}`); return; }
      t = nt;
    }
    setPad({ ...pad, val: t });
  }
  async function send() {
    const val = parseScore(pad.val, max);
    if (val == null) { toast('Escribe una nota válida.'); return; }
    const p = pad; setPad(null);
    await run(() => submitScore(v.b.event.id, p.heat.id, p.athlete, p.ride, val, judgeId), `Nota enviada: ${fmt1(val)}`);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) key(e.key); else if (e.key === ',' || e.key === '.') key(','); else if (e.key === 'Backspace') key('⌫');
      else if (e.key === 'Enter') send(); else if (e.key === 'Escape') setPad(null); else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="ov" onClick={e => { if (e.target === e.currentTarget) setPad(null); }}>
      <div className="panel" role="dialog" aria-modal="true" aria-label="Puntuar">
        <div className="hd"><div><h3>{hide ? `Rider ${idx + 1}` : v.athleteName(pad.athlete)}</h3><div className="sub">{label?.label} · {asJudge ? `Nota de ${asJudge}` : c.name}</div></div>
          <button className="x" aria-label="Cerrar" onClick={() => setPad(null)}><Icon n="close" /></button></div>
        <div className={`disp${pad.val ? '' : ' zero'}`}>{pad.val || '0'}<small> / {max}</small></div>
        <div className="keys">{['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'].map(k => <button key={k} aria-label={k === '⌫' ? 'Borrar' : k} onClick={() => key(k)}>{k === '⌫' ? <Icon n="erase" /> : k}</button>)}</div>
        <button className="btn y full" onClick={send}>{asJudge ? 'Guardar nota' : 'Enviar nota'}</button>
        {existing != null && <button className="btn ghost full" style={{ marginTop: 8 }} onClick={() => { const p = pad; setPad(null); run(() => deleteScore(p.heat.id, p.athlete, p.ride, judgeId)); }}>{asJudge ? 'Borrar esta nota' : 'Borrar mi nota'}</button>}
      </div>
    </div>
  );
}

function HeadJudge({ v }: { v: EventView }) {
  const params = useSearchParams();
  const sch = v.schedule();
  const def = (sch.find(x => x.heat.status === 'live') ?? sch.find(x => x.heat.status === 'scheduled') ?? sch[sch.length - 1])?.heat.id;
  const [hid, setHid] = useState<string | undefined>(params.get('serie') ?? undefined);
  const [edit, setEdit] = useState<(Pad & { judge: string }) | null>(null);
  const cur = sch.find(x => x.heat.id === (hid ?? def));
  if (!sch.length) return <div className="empty card"><Icon n="list" />Aún no hay series. Genera el sorteo en Categorías.</div>;
  const ev = v.b.event;
  return (
    <>
      
      <div className="cur" style={{ alignItems: 'center', minHeight: 30, marginBottom: 6 }}><label className="f" htmlFor="jh" style={{ margin: 0 }}>Serie</label>{cur && <Timer v={v} heat={cur.heat} />}</div>
      <select id="jh" value={cur?.heat.id} onChange={e => setHid(e.target.value)}>
        {sch.map(x => <option key={x.heat.id} value={x.heat.id}>{hm(x.start)} · {x.category.name} · {v.heatName(x.heat)}</option>)}
      </select>
      {cur && (() => {
        const h = cur.heat;
        const f = v.heatFormat(h), labels = rideLabels(f), outs = v.outs(h.id);
        const pending = !ev.require_approval ? 0 : v.heatAthletes(h.id).filter(a => !outs[a]).flatMap(a => labels.map(l => [a, l.i] as const))
          .filter(([a, r]) => { const st = v.idx.rideStatus(h.id, a, r); return !st?.approved && !st?.dns && v.panel.some(j => v.idx.score(h.id, a, r, j.user_id) != null); }).length;
        const approveAll = async () => {
          const todo: [string, number][] = [];
          for (const a of v.heatAthletes(h.id)) for (const l of labels) {
            const rv = rideValue(v.rules, v.idx, h.id, a, l.i); const st = v.idx.rideStatus(h.id, a, l.i);
            if (rv?.complete && !st?.approved && !st?.dns) todo.push([a, l.i]);
          }
          if (!todo.length) { toast('No hay notas completas pendientes.'); return; }
          await run(() => Promise.all(todo.map(([a, r]) => setRideStatus(ev.id, h.id, a, r, { approved: true }))), `${todo.length} notas aprobadas`);
        };
        return <>
          <div className="bar"><HeatControl h={h} />{ev.require_approval && <button className="btn g" onClick={approveAll}>Aprobar todas las completas</button>}
            <Link className="btn ghost" href={`/e/${ev.id}/s/${h.id}`}>Hoja de la serie</Link></div>
          <ClockControl v={v} h={h} />
          {pending > 0 && <div className="note">{pending === 1 ? 'Queda 1 nota' : `Quedan ${pending} notas`} por aprobar. Hasta que las apruebes no cuentan ni las ve el público.</div>}
          {!ev.require_approval && <p className="sub">Las notas cuentan en cuanto todo el panel ha puntuado. Puedes exigir tu aprobación en Gestión.</p>}
          {v.panel.length === 0 && <div className="note">No hay jueces en el panel. Invítalos en Gestión.</div>}
          {v.heatAthletes(h.id).map((a, i) => (
            <div key={a} className="ath">
              <div className="nm"><b>{i + 1}. {v.athleteName(a)}</b><span className="rst"><span className="mini">Total {fmt2(v.total(h, a).total)}</span>
                <select aria-label={`Estado de ${v.athleteName(a)}`} value={outs[a] ?? ''} onChange={e => run(() => setRiderStatus(h.id, a, (e.target.value || null) as OutStatus | null))}>
                  <option value="">Compite</option>{(Object.keys(OUT_LABEL) as OutStatus[]).map(s => <option key={s} value={s}>{OUT_LABEL[s]}</option>)}
                </select></span></div>
              {labels.map(l => {
                const rv = rideValue(v.rules, v.idx, h.id, a, l.i);
                const st = v.idx.rideStatus(h.id, a, l.i);
                const warn = outs[a] ? null : rideWarning(v.rules, f, l.t, rv);
                return (
                  <div key={l.i} className="jrow">
                    <span className="lb">{l.short}</span>
                    <span className="jns">{v.panel.map(j => {
                      const s = v.idx.score(h.id, a, l.i, j.user_id);
                      return <button key={j.user_id} className={`jn${s == null ? ' miss' : ''}`} disabled={!!st?.dns} aria-label={`${l.label}, nota de ${j.display_name}: ${s == null ? 'sin nota' : fmt1(s)}. Cambiar`}
                        onClick={() => setEdit({ heat: h, athlete: a, ride: l.i, judge: j.user_id, val: s != null ? String(s).replace('.', ',') : '' })}><small>{j.display_name.split(' ')[0]}</small>{fmt1(s)}</button>;
                    })}</span>
                    <span className="row">
                      {st?.dns ? <b style={{ color: 'var(--r)' }}>DNS</b> : rv && <b>{fmt2(rv.value)}</b>}
                      {ev.require_approval && rv && !st?.dns && (st?.approved
                        ? <button className="btn ghost sm" onClick={() => run(() => setRideStatus(ev.id, h.id, a, l.i, { approved: false }))}><Icon n="check" />Aprobada</button>
                        : <button className="btn g sm" onClick={() => run(() => setRideStatus(ev.id, h.id, a, l.i, { approved: true }))}>Aprobar</button>)}
                      <button className="btn ghost sm" onClick={() => run(() => setRideStatus(ev.id, h.id, a, l.i, { dns: !st?.dns }))}>{st?.dns ? 'Quitar DNS' : 'DNS'}</button>
                    </span>
                    {warn && <span className="warn" role="status">{[
                      warn.missing.length > 0 && `Falta la nota de ${warn.missing.map(j => v.judgeName(j)).join(', ')}`,
                      warn.spread !== null && `Diferencia de ${fmt1(warn.spread)} puntos entre jueces`,
                    ].filter(Boolean).join(' · ')}</span>}
                  </div>
                );
              })}
            </div>
          ))}
          {edit && <Keypad v={v} judgeId={edit.judge} asJudge={v.judgeName(edit.judge)} pad={edit} setPad={p => setEdit(p && { ...p, judge: edit.judge })} />}
        </>;
      })()}
    </>
  );
}

export default function Page() { return <Suspense><JudgePage /></Suspense>; }
