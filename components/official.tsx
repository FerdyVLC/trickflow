'use client';
import { useCallback, useEffect, useState } from 'react';
import { loadSpanishIds, setSpanishId } from '@/lib/actions';
import { RANKING_LABEL, type Ranking } from '@/lib/official';
import { Confirm, run, toast } from './ui';

/** Elige entre el ranking de la competición y el oficial. */
export function RankingSwitch({ value, onChange }: { value: Ranking; onChange: (r: Ranking) => void }) {
  return <>
    <div className="seg" role="group" aria-label="Ranking" style={{ marginBottom: 10 }}>{(['competicion', 'oficial'] as Ranking[]).map(k => <button key={k} className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onChange(k)}>{RANKING_LABEL[k]}</button>)}</div>
    <p className="sub" style={{ marginBottom: 12 }}>{value === 'oficial' ? 'Solo puntúan los riders con DNI español. Los demás no ocupan puesto.' : 'Todos los que han competido.'}</p>
  </>;
}

type Row = Awaited<ReturnType<typeof loadSpanishIds>>[number];
/** Activa los dos rankings y marca quién tiene DNI español. mine: solo quien tiene las fichas puede marcarlo. */
export function OfficialSetup({ what, on, setOn, eventIds, mine, onChange }: { what: 'competición' | 'liga'; on: boolean; setOn: (on: boolean) => Promise<void>; eventIds: string[]; mine: boolean; onChange: () => Promise<void> }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [all, setAll] = useState(false);
  const [ask, setAsk] = useState(false);
  const ids = eventIds.join(), show = on && mine;
  const load = useCallback(() => loadSpanishIds(ids ? ids.split(',') : []).then(setRows, e => { setRows(r => r ?? []); toast((e as Error).message, true); }), [ids]);
  useEffect(() => { if (show) load(); }, [show, load]);
  const left = (rows ?? []).filter(r => r.spanish == null), shown = all ? rows ?? [] : left;
  const mark = async (l: Row[], v: boolean, msg?: string) => { if (await run(() => setSpanishId(l.map(r => r.id), v), msg)) await Promise.all([load(), onChange()]); };
  return <>
    <div className="sec"><h2>Ranking oficial</h2></div>
    <div className="card">
      <label className="toggle">Campeonato oficial con dos rankings<input type="checkbox" checked={on} onChange={e => { const x = e.target.checked; run(async () => { await setOn(x); await onChange(); }, x ? 'Ahora hay dos rankings' : 'Queda un solo ranking'); }} /></label>
      <p className="hint" style={{ margin: '6px 0 0' }}>Para un Campeonato Autonómico o de España. {what === 'liga' ? 'La liga' : 'La competición'} tendrá el ranking de la competición, con todos, y el oficial, solo con riders con DNI español.</p>
    </div>
    {on && !mine && <p className="sub" style={{ marginTop: 10 }}>Quién tiene DNI español lo marca quien creó la competición.</p>}
    {show && (!rows ? <div className="sk" style={{ height: 120, marginTop: 12 }} /> : rows.length > 0 && <>
      <div className="sec"><h3>¿Quién tiene DNI español?</h3><span className="sub">{rows.filter(r => r.spanish).length} sí · {rows.filter(r => r.spanish === false).length} no</span></div>
      {left.length > 0 && <div className="note" style={{ marginTop: 0 }}>{left.length === 1 ? 'Falta 1 rider por marcar y no sale' : `Faltan ${left.length} riders por marcar y no salen`} en el ranking oficial.</div>}
      <div className="bar">
        <button className="btn ghost sm" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Ver solo los que faltan' : `Ver los ${rows.length} riders`}</button>
        {left.length > 1 && <button className="btn ghost sm" onClick={() => setAsk(true)}>Marcar que sí a los que faltan</button>}
      </div>
      {shown.length > 0 && <div className="group">{shown.map(r => <div key={r.id} className="item"><span className="tx"><b>{r.name}</b>{r.club && <span className="sub">{r.club}</span>}</span>
        <span className="seg yn" role="group" aria-label={`DNI español de ${r.name}`}>{[true, false].map(v => <button key={String(v)} className={r.spanish === v ? 'on' : ''} aria-pressed={r.spanish === v} onClick={() => r.spanish !== v && mark([r], v)}>{v ? 'Sí' : 'No'}</button>)}</span></div>)}</div>}
      <p className="hint" style={{ marginTop: 8 }}>Quien se apunta con la inscripción online responde y llega ya marcado. Solo se guarda sí o no, sin el número. Vale para todas tus competiciones y también se cambia en la ficha del rider.</p>
    </>)}
    {ask && <Confirm title={`¿Marcar a ${left.length} riders con DNI español?`} text="Después puedes cambiar a «No» a quien no lo tenga." ok="Marcar" onNo={() => setAsk(false)} onYes={() => { setAsk(false); mark(left, true, 'Riders marcados'); }} />}
  </>;
}
