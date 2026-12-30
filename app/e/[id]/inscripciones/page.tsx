'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import type { EventView } from '@/lib/derive';
import { ENTRY_LABEL, ageOn, emailState, fromLocalInput, refDate, regState, toLocalInput } from '@/lib/registration';
import { deleteRegistration, deleteRegistrations, loadEmails, loadRegistrations, saveRegistrationRules, setPaid, setRegistration } from '@/lib/actions';
import { download, fileName, registrationsCsv } from '@/lib/export';
import { Confirm, EventHeader, EventTabs, Loading, run, toast } from '@/components/ui';
import { Icon } from '@/components/icons';
import type { EmailRow, EntryStatus, RegField, RegistrationRow } from '@/lib/types';

export default function Registrations() {
  const { id } = useParams<{ id: string }>();
  const { user, ready } = useSession();
  const { view: v, error, reload } = useEvent(id);
  const [tab, setTab] = useState<'lista' | 'ajustes'>('lista');
  if (!v || !ready) return <Loading error={error} />;
  const isDir = v.roleOf(user?.id) === 'director';
  return (
    <>
      <EventHeader v={v} error={error} title="Inscripciones" back={`/e/${id}/gestion`} />
      <main className="wrap">
        {!isDir ? <div className="note">Solo el director del evento ve las inscripciones.{!user && <> <Link href={`/login?next=/e/${id}/inscripciones`}>Entrar</Link></>}</div> : <>
          <div className="seg">{([['lista', 'Lista'], ['ajustes', 'Ajustes']] as const).map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>
          {tab === 'lista' ? <List v={v} onChange={reload} goSettings={() => setTab('ajustes')} /> : <Rules v={v} />}
        </>}
      </main>
      <EventTabs v={v} active="gestion" />
    </>
  );
}

const FILTERS: [EntryStatus | '', string][] = [['', 'Todas'], ['pending', 'Pendientes'], ['confirmed', 'Confirmadas'], ['waitlist', 'En espera'], ['cancelled', 'Canceladas']];

function List({ v, onChange, goSettings }: { v: EventView; onChange: () => void; goSettings: () => void }) {
  const ev = v.b.event;
  const [regs, setRegs] = useState<RegistrationRow[] | null>(null);
  const [mails, setMails] = useState<EmailRow[]>([]);
  const [st, setSt] = useState<EntryStatus | ''>(''), [cat, setCat] = useState('');
  const [del, setDel] = useState<string | null>(null);
  const load = useCallback(async () => { await run(async () => setRegs(await loadRegistrations(ev.id))); loadEmails(ev.id, ['registration', 'place']).then(setMails, () => undefined); }, [ev.id]);
  // Con cada alta confirmada cambia la lista de riders: se vuelve a leer también la de inscripciones
  const riders = v.b.athletes.length;
  useEffect(() => { load(); }, [load, riders]);
  if (!regs) return <div className="sk" style={{ height: 190 }} />;
  // Un confirmado que el director quitó de Riders ya no compite
  const status = (x: RegistrationRow['entries'][number]): EntryStatus => (x.status === 'confirmed' && !x.athlete_id ? 'cancelled' : x.status);
  const match = (x: RegistrationRow['entries'][number]) => (!st || status(x) === st) && (!cat || x.category_id === cat);
  const shown = regs.filter(r => r.entries.some(match));
  const count = (s: EntryStatus) => regs.flatMap(r => r.entries).filter(x => status(x) === s && (!cat || x.category_id === cat)).length;
  const act = async (fn: () => Promise<unknown>, msg?: string) => { await run(fn, msg); await load(); onChange(); };
  const state = regState(ev);
  async function share() {
    const url = `${window.location.origin}/e/${ev.id}/inscripcion`;
    try { if (navigator.share) await navigator.share({ title: `Inscripción · ${ev.name}`, url }); else { await navigator.clipboard.writeText(url); toast('Enlace de inscripción copiado'); } }
    catch (e) { if ((e as Error).name !== 'AbortError') toast('No se pudo copiar el enlace', true); }
  }
  return (
    <>
      {state === 'open' ? <div className="bar" style={{ marginTop: 0 }}><button className="btn y" onClick={share}><Icon n="share" />Compartir enlace de inscripción</button></div>
        : <div className="note" style={{ marginTop: 0 }}>{state === 'soon' ? 'La inscripción se abrirá sola en la fecha que has puesto.' : 'La inscripción no está abierta.'} <button className="lnk" onClick={goSettings}>Ir a Ajustes</button></div>}
      {!regs.length ? <div className="empty card"><Icon n="user" /><h3>Aún no hay inscripciones</h3>Aparecerán aquí. Los riders que apuntas a mano no pasan por esta lista.</div> : <>
        <label className="f" htmlFor="fc" style={{ marginTop: 0 }}>Categoría</label>
        <select id="fc" value={cat} onChange={e => setCat(e.target.value)}><option value="">Todas</option>{v.categories().map(c => <option key={c.id} value={c.id}>{c.name}{c.capacity != null && ` (${v.athletes(c.id).length} de ${c.capacity} plazas)`}</option>)}</select>
        <div className="chips" style={{ margin: '12px 0' }}>{FILTERS.map(([k, n]) => <button key={k} className={`chip${st === k ? ' on' : ''}`} aria-pressed={st === k} onClick={() => setSt(k)}>{n}{k && ` ${count(k)}`}</button>)}</div>
        <div className="group">{shown.map(r => (
          <details key={r.id} className="regrow">
            <summary><span><b>{r.name}</b><span className="sub">{r.entries.filter(match).map(x => `${v.category(x.category_id)?.name}: ${ENTRY_LABEL[status(x)].toLowerCase()}`).join(' · ')}</span></span>{r.paid && <span className="st">Pagado</span>}<Icon n="down" /></summary>
            <div className="pe">
              {r.entries.map(x => { const s = status(x), name = v.category(x.category_id)?.name; const go = (to: EntryStatus, msg: string) => act(() => setRegistration(r.id, x.category_id, to), msg); return (
                <div key={x.category_id} className="en"><span><b>{name}</b> <span className="st">{ENTRY_LABEL[s]}</span></span><span className="row">
                  {s !== 'confirmed' && <button className="btn g sm" onClick={() => go('confirmed', `${r.name} tiene plaza en ${name}`)}>Confirmar</button>}
                  {(s === 'confirmed' || s === 'pending') && <button className="btn ghost sm" onClick={() => go('waitlist', 'Pasa a la lista de espera')}>A espera</button>}
                  {s !== 'cancelled' && <button className="btn ghost sm" onClick={() => go('cancelled', 'Inscripción cancelada')}>Cancelar</button>}
                </span></div>); })}
              <dl><dt>Nacimiento</dt><dd>{new Date(`${r.birth}T12:00`).toLocaleDateString('es-ES')} ({ageOn(r.birth, refDate(ev))} años el día del evento)</dd>
                {r.club && <><dt>Club</dt><dd>{r.club}</dd></>}
                {r.spanish_id != null && <><dt>DNI español</dt><dd>{r.spanish_id ? 'Sí' : 'No'}</dd></>}
                {r.guardian && <><dt>Tutor</dt><dd>{r.guardian}</dd></>}
                <dt>Email</dt><dd><a href={`mailto:${r.email}`}>{r.email}</a>{(m => m && <span className="sub"><br />{emailState(m)}</span>)(mails.find(x => x.registration_id === r.id))}</dd>
                {r.phone && <><dt>Teléfono</dt><dd>{r.phone}</dd></>}
                {(ev.reg_fields ?? []).filter(f => r.answers[f.id]).map(f => <FieldRow key={f.id} label={f.label} value={r.answers[f.id]} />)}</dl>
              <label className="toggle">Pagado<input type="checkbox" checked={r.paid} onChange={e => act(() => setPaid(r.id, e.target.checked))} /></label>
              <button className="btn danger" onClick={() => setDel(r.id)}>Borrar sus datos</button>
            </div>
          </details>
        ))}</div>
        {!shown.length && <p className="sub">Ninguna con este filtro.</p>}
        <div className="bar" style={{ marginTop: 20 }}><button className="btn ghost" onClick={() => { download(fileName(ev.name, 'inscripciones'), registrationsCsv(v, regs)); toast('Archivo descargado'); }}><Icon n="download" />Descargar para Excel</button></div>
        <button className="btn danger full" onClick={() => setDel('all')}>Borrar los datos de todas las inscripciones</button>
        <p className="hint" style={{ marginTop: 8 }}>Hazlo cuando acabe el evento y ya no los necesites. Los riders, las notas y los resultados se conservan.</p>
      </>}
      {del && <Confirm title={del === 'all' ? `¿Borrar los datos de ${regs.length} inscripciones?` : `¿Borrar los datos de ${regs.find(r => r.id === del)?.name}?`} ok="Borrar"
        text="Se eliminan fecha de nacimiento, contacto y respuestas, y el enlace privado deja de funcionar. Quien ya es rider sigue en su categoría. No se puede deshacer."
        onNo={() => setDel(null)} onYes={() => { const x = del; setDel(null); act(() => (x === 'all' ? deleteRegistrations(ev.id) : deleteRegistration(x)), 'Datos borrados'); }} />}
    </>
  );
}
const FieldRow = ({ label, value }: { label: string; value: string }) => <><dt>{label}</dt><dd>{value}</dd></>;

function Rules({ v }: { v: EventView }) {
  const ev = v.b.event;
  const [f, setF] = useState(() => ({
    reg_open: ev.reg_open, reg_opens_at: toLocalInput(ev.reg_opens_at), reg_closes_at: toLocalInput(ev.reg_closes_at), reg_approval: ev.reg_approval,
    reg_max_categories: ev.reg_max_categories, reg_age_year: ev.reg_age_year, reg_info: ev.reg_info ?? '', reg_fields: (ev.reg_fields ?? []) as RegField[],
  }));
  const [cats, setCats] = useState(() => v.categories().map(c => ({ id: c.id, min_age: c.min_age ?? null, max_age: c.max_age ?? null, capacity: c.capacity ?? null })));
  const setCat = (id: string, k: 'min_age' | 'max_age' | 'capacity') => (e: React.ChangeEvent<HTMLInputElement>) => setCats(cats.map(c => (c.id === id ? { ...c, [k]: e.target.value === '' ? null : Number(e.target.value) } : c)));
  const setField = (i: number, p: Partial<RegField>) => setF({ ...f, reg_fields: f.reg_fields.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const save = () => run(async () => {
    const opens = fromLocalInput(f.reg_opens_at), closes = fromLocalInput(f.reg_closes_at);
    if (opens && closes && opens >= closes) throw new Error('El cierre tiene que ser posterior a la apertura.');
    if (cats.some(c => c.min_age != null && c.max_age != null && c.min_age > c.max_age)) throw new Error('Revisa las edades: la mínima es mayor que la máxima.');
    await saveRegistrationRules(ev.id, { ...f, reg_opens_at: opens, reg_closes_at: closes, reg_info: f.reg_info.trim() || null, reg_fields: f.reg_fields.filter(x => x.label.trim()).map(x => ({ ...x, label: x.label.trim() })) }, cats);
  }, 'Inscripción guardada');
  return (
    <>
      <div className="card">
        <label className="toggle">Inscripción online<input type="checkbox" checked={f.reg_open} onChange={e => setF({ ...f, reg_open: e.target.checked })} /></label>
        <div className="cols wide" style={{ marginTop: 10 }}>
          <div><label htmlFor="ro">Se abre</label><input id="ro" type="datetime-local" value={f.reg_opens_at} onChange={e => setF({ ...f, reg_opens_at: e.target.value })} /></div>
          <div><label htmlFor="rz">Se cierra</label><input id="rz" type="datetime-local" value={f.reg_closes_at} onChange={e => setF({ ...f, reg_closes_at: e.target.value })} /></div>
        </div>
        <p className="hint" style={{ margin: '8px 0 0' }}>Si las dejas vacías, está abierta mientras el interruptor esté activado.</p>
        <label className="toggle" style={{ marginTop: 10 }}>Confirmo yo cada inscripción. Si no, entran solas mientras queden plazas<input type="checkbox" checked={f.reg_approval} onChange={e => setF({ ...f, reg_approval: e.target.checked })} /></label>
        <label className="f" htmlFor="rm">Categorías como máximo por rider</label>
        <input id="rm" type="number" min={1} max={50} value={f.reg_max_categories ?? ''} placeholder="Sin límite" onChange={e => setF({ ...f, reg_max_categories: e.target.value ? Number(e.target.value) : null })} />
        <label className="f" htmlFor="ri">Información para quien se apunta</label>
        <textarea id="ri" maxLength={3000} value={f.reg_info} onChange={e => setF({ ...f, reg_info: e.target.value })} placeholder="Precio y cómo se paga, licencia, casco, protección de datos" />
      </div>
      <div className="sec"><h2>Edad y plazas</h2></div>
      <div className="card">
        <label className="f">La edad que cuenta</label>
        <div className="chips">{([[false, 'El día del evento'], [true, 'La que cumple ese año']] as const).map(([k, n]) => <button key={n} className={`chip${f.reg_age_year === k ? ' on' : ''}`} aria-pressed={f.reg_age_year === k} onClick={() => setF({ ...f, reg_age_year: k })}>{n}</button>)}</div>
        {cats.map(c => { const name = v.category(c.id)?.name; return <div key={c.id} className="rnd" style={{ marginTop: 14 }}><b>{name}</b>
          <div className="cols three" style={{ marginTop: 8 }}>{([['min_age', 'Edad mínima'], ['max_age', 'Edad máxima'], ['capacity', 'Plazas']] as const).map(([k, n]) => (
            <div key={k}><label htmlFor={k + c.id}>{n}</label><input id={k + c.id} type="number" min={k === 'capacity' ? 1 : 0} max={k === 'capacity' ? 999 : 120} value={c[k] ?? ''} placeholder="Sin límite" onChange={setCat(c.id, k)} /></div>))}</div></div>; })}
        {!cats.length && <p className="sub">Crea antes las categorías en Gestión.</p>}
        <p className="hint" style={{ margin: 0 }}>Las plazas cuentan también a los riders que apuntas a mano.</p>
      </div>
      <div className="sec"><h2>Preguntas propias</h2></div>
      <div className="card">
        <p className="hint">Ya se piden nombre, fecha de nacimiento, club, email, teléfono y, si es menor, su tutor. Si es un campeonato oficial, también si tiene DNI español. Añade solo lo imprescindible y no pidas el número de DNI ni datos bancarios.</p>
        {f.reg_fields.map((x, i) => <div key={x.id} className="rnd">
          <div className="row"><input type="text" aria-label={`Pregunta ${i + 1}`} maxLength={120} placeholder="Ej. Número de licencia" value={x.label} onChange={e => setField(i, { label: e.target.value })} /><button className="x" aria-label={`Quitar pregunta ${i + 1}`} onClick={() => setF({ ...f, reg_fields: f.reg_fields.filter((_, j) => j !== i) })}><Icon n="close" /></button></div>
          <label className="toggle">Obligatoria<input type="checkbox" checked={x.required} onChange={e => setField(i, { required: e.target.checked })} /></label></div>)}
        {f.reg_fields.length < 10 && <button className="btn ghost full" onClick={() => setF({ ...f, reg_fields: [...f.reg_fields, { id: Math.random().toString(36).slice(2, 10), label: '', required: false }] })}><Icon n="plus" />Añadir pregunta</button>}
      </div>
      <div style={{ marginTop: 22 }}><button className="btn y full" onClick={save}>Guardar inscripción</button></div>
    </>
  );
}
