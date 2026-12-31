'use client';
import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { EventView, fmt1, fmt2, hm } from '@/lib/derive';
import { OUT_LABEL, formatCode, maxFor, parseScore, rideLabels, rideValue, rideWarning, type OutStatus } from '@/lib/scoring';
import { noteId, withPending } from '@/lib/outbox';
import { flush, submitNote, usePending } from '@/lib/sync';
import { deleteScore, setRideStatus, setRiderStatus, submitScore } from '@/lib/actions';
import { EventHeader, EventTabs, Header, HeatControl, Loading, Out, Timer, initials, run, toast } from '@/components/ui';
import { ClockControl, OnTrack } from '@/components/clock';
import { Icon } from '@/components/icons';
import type { HeatRow } from '@/lib/types';

const EnterToJudge = ({ id }: { id: string }) => <div className="empty card"><Icon n="judge" /><h3>Entra para puntuar</h3>Usa el email con el que el director te invitó.<br /><Link className="btn y" href={`/login?next=/e/${id}/juez`}>Entrar</Link></div>;

function JudgePage() {
  const { id } = useParams<{ id: string }>();
  const { user, ready } = useSession();
  const { view: v, error } = useEvent(id);
  // Un evento privado no se puede leer sin entrar: se pide la cuenta en vez de decir que no existe
  if (!v && ready && !user && error) return <><Header title="Juez" /><main className="wrap"><EnterToJudge id={id} /></main></>;
  if (!v || !ready) return <Loading error={error} />;
  const role = v.roleOf(user?.id);
  let body: React.ReactNode;
  if (!user) body = <EnterToJudge id={id} />;
  else if (role === 'judge') body = <Judge v={v} judgeId={user.id} />;
  else if (role === 'head_judge' || role === 'director') body = <HeadJudge v={v} />;
  else body = <div className="empty card"><Icon n="user" /><h3>No estás en el panel de este evento</h3>Pide al director que te invite con el email {user.email}.</div>;
  return <><EventHeader v={v} error={error} title={role === 'judge' ? 'Puntuar' : role ? 'Juez principal' : 'Juez'} /><main className="wrap">{body}</main><EventTabs v={v} active="juez" /></>;
}

function Judge({ v: server, judgeId }: { v: EventView; judgeId: string }) {
  // Lo que el juez ha apuntado se ve siempre, haya llegado o no al servidor
  const pending = usePending(judgeId, server.b.event.id);
  const v = useMemo(() => (pending.length ? new EventView(withPending(server.b, pending)) : server), [server, pending]);
  const waits = useMemo(() => new Set(pending.filter(x => x.state !== 'refused').map(noteId)), [pending]);
  const sch = v.schedule();
  const live = sch.filter(x => x.heat.status === 'live');
  const [sel, setSel] = useState<string | null>(null);
  const cur = live.find(x => x.heat.id === sel) ?? live[0];
  // Al reabrir una serie, las notas que llegaron tarde salen sin esperar al siguiente intento
  const open = live.map(x => x.heat.id).join();
  useEffect(() => { flush(); }, [open]);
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
  const mine = aths.filter(a => !outs[a]).flatMap(a => labels.filter(l => !v.idx.rideStatus(h.id, a, l.i)?.dns).map(l => ({ s: v.idx.score(h.id, a, l.i, judgeId), wait: waits.has(noteId({ heat_id: h.id, athlete_id: a, ride: l.i, judge_id: judgeId })) })));
  const todo = mine.length, sent = mine.filter(x => x.s != null && !x.wait).length, kept = mine.filter(x => x.s != null && x.wait).length;
  return (
    <>
      <div className="who"><span className="av">{initials(me?.display_name ?? '')}</span>{me?.display_name || 'Juez'}</div>
      {live.length > 1 && <div className="chips" style={{ marginBottom: 12 }}>{live.map(x => <button key={x.heat.id} className={`chip${x.heat.id === cur.heat.id ? ' on' : ''}`} onClick={() => setSel(x.heat.id)}>{x.category.name} · {v.heatName(x.heat)}</button>)}</div>}
      <div className="cur">
        <div><h2>{c.name}</h2><div className="sub">{v.heatName(h)} · {formatCode(f)}</div></div><Timer v={v} heat={h} />
      </div>
      <OnTrack v={v} h={h} name={v.b.event.hide_names ? a => `Rider ${aths.indexOf(a) + 1}` : undefined} />
      <div className="meter"><i style={{ width: `${todo ? sent / todo * 100 : 0}%` }} /></div>
      <p className="mini">{sent} de {todo} notas enviadas{kept > 0 && ` · ${kept} por enviar`}</p>
      {aths.map((a, i) => (
        <div key={a} className={`ath${h.clock?.a === a ? ' on' : ''}`}>
          <div className="nm"><b>{v.b.event.hide_names ? `Rider ${i + 1}` : v.athleteName(a)}</b><span className="mini">{outs[a] ? <Out s={outs[a]!} /> : `Salida ${i + 1}`}</span></div>
          <div className="rides">{labels.map(l => {
            const s = v.idx.score(h.id, a, l.i, judgeId);
            const st = v.idx.rideStatus(h.id, a, l.i), dns = st?.dns;
            const locked = v.rules.requireApproval && !!st?.approved;
            const wait = waits.has(noteId({ heat_id: h.id, athlete_id: a, ride: l.i, judge_id: judgeId }));
            return <button key={l.i} className={`ride${dns ? ' dns' : wait ? ' wait' : s != null ? ' ok' : ''}`} disabled={!!dns || !!outs[a] || locked} aria-label={`${l.label}: ${dns ? 'DNS' : s != null ? fmt1(s) : 'sin nota'}${locked ? ', aprobada' : wait ? ', por enviar' : ''}`}
              onClick={() => setPad({ heat: h, athlete: a, ride: l.i, val: s != null ? String(s).replace('.', ',') : '' })}>
              <small>{l.short}{locked ? ' ✓' : wait && ' …'}</small>{dns ? 'DNS' : s != null ? fmt1(s) : '—'}</button>;
          })}</div>
        </div>
      ))}
      {pad && <Keypad v={v} server={server} judgeId={judgeId} pad={pad} setPad={setPad} />}
    </>
  );
}

type Pad = { heat: HeatRow; athlete: string; ride: number; val: string };
/** Teclado de notas. Con asJudge, el juez principal escribe la nota de ese juez. */
function Keypad({ v, server = v, judgeId, pad, setPad, asJudge }: {
  /** server: el evento sin las notas que siguen en el móvil. */
  v: EventView; server?: EventView; judgeId: string; asJudge?: string;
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
      if (Number(nt.replace(',', '.')) > max) { toast(`El máximo es ${max}`, true); return; }
      t = nt;
    }
    setPad({ ...pad, val: t });
  }
  async function send() {
    const val = parseScore(pad.val, max);
    if (val == null) { toast('Escribe una nota válida.', true); return; }
    const p = pad; setPad(null);
    if (!asJudge) { await keep(p, val); return; }
    await run(() => submitScore(v.b.event.id, p.heat.id, p.athlete, p.ride, val, judgeId), `Nota guardada: ${fmt1(val)}`);
  }
  /** La nota propia se guarda primero en el móvil: si no hay cobertura, se envía sola después. */
  async function keep(p: Pad, value: number | null) {
    const left = await submitNote({
      event_id: v.b.event.id, heat_id: p.heat.id, athlete_id: p.athlete, ride: p.ride, judge_id: judgeId, value,
      label: `${hide ? `Rider ${idx + 1}` : v.athleteName(p.athlete)}, ${label?.short}`, heat: `${c.name}, ${v.heatName(p.heat)}`,
    }, server.idx.score(p.heat.id, p.athlete, p.ride, judgeId) ?? null);
    const what = value == null ? 'Nota borrada' : `Nota enviada: ${fmt1(value)}`;
    if (!left) toast(what);
    else if (left.state === 'waiting') toast('Guardado en el móvil. Se envía solo al volver la conexión.');
    else if (left.state === 'closed') toast('La serie está cerrada. Tu nota sigue guardada en el móvil.', true);
    else toast(`No se ha guardado: ${left.why}.`, true);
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
        {existing != null && <button className="btn ghost full" style={{ marginTop: 8 }} onClick={() => { const p = pad; setPad(null); if (asJudge) run(() => deleteScore(p.heat.id, p.athlete, p.ride, judgeId)); else keep(p, null); }}>{asJudge ? 'Borrar esta nota' : 'Borrar mi nota'}</button>}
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
  // Un aviso de arriba puede llevar a otra serie de esta misma pantalla
  useEffect(() => { const x = params.get('serie'); if (x) setHid(x); }, [params]);
  const cur = sch.find(x => x.heat.id === (hid ?? def));
  if (!sch.length) return <div className="empty card"><Icon n="list" />Aún no hay series. Genera el sorteo en Categorías.</div>;
  const ev = v.b.event;
  return (
    <>
      <div className="cur" style={{ alignItems: 'center', minHeight: 30, marginBottom: 6 }}><label className="f" htmlFor="jh" style={{ margin: 0 }}>Serie</label>{cur && <Timer v={v} heat={cur.heat} />}</div>
      <select id="jh" value={cur?.heat.id} onChange={e => { setHid(e.target.value); window.history.replaceState(null, '', `?serie=${e.target.value}`); }}>
        {sch.map(x => <option key={x.heat.id} value={x.heat.id}>{hm(x.start)} · {x.category.name} · {v.heatName(x.heat)}</option>)}
      </select>
      {cur && (() => {
        const h = cur.heat;
        const f = v.heatFormat(h), labels = rideLabels(f), outs = v.outs(h.id);
        const approveAll = async () => {
          const todo: [string, number][] = [];
          for (const a of v.heatAthletes(h.id)) for (const l of labels) {
            const rv = rideValue(v.rules, v.idx, h.id, a, l.i); const st = v.idx.rideStatus(h.id, a, l.i);
            if (rv?.complete && !st?.approved && !st?.dns) todo.push([a, l.i]);
          }
          if (!todo.length) { toast('No hay notas completas pendientes.', true); return; }
          await run(() => Promise.all(todo.map(([a, r]) => setRideStatus(ev.id, h.id, a, r, { approved: true }))), todo.length === 1 ? '1 nota aprobada' : `${todo.length} notas aprobadas`);
        };
        return <>
          <div className="bar"><HeatControl h={h} />{ev.require_approval && <button className="btn g" onClick={approveAll}>Aprobar todas las completas</button>}
            <Link className="btn ghost" href={`/e/${ev.id}/s/${h.id}`}>Hoja de la serie</Link></div>
          <ClockControl v={v} h={h} />
          {!ev.require_approval && <p className="sub">Las notas cuentan en cuanto todo el panel ha puntuado. Puedes exigir tu aprobación en Gestión.</p>}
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
