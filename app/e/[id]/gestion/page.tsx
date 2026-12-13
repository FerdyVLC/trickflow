'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { DISCIPLINES, fmtOf, type EventView } from '@/lib/derive';
import { formatCode } from '@/lib/scoring';
import { createCategory, deleteEvent, invite, moveCategories, removeMember, updateEvent } from '@/lib/actions';
import { Confirm, EventHeader, EventTabs, Loading, run } from '@/components/ui';
import type { Role } from '@/lib/types';

const ROLE_LABEL: Record<Role, string> = { judge: 'Juez del panel', head_judge: 'Juez principal', director: 'Director' };

export default function Admin() {
  const { id } = useParams<{ id: string }>();
  const { user, ready } = useSession();
  const { view: v, error } = useEvent(id);
  if (!v || !ready) return <Loading error={error} />;
  const isDir = v.roleOf(user?.id) === 'director';
  return (
    <>
      <EventHeader v={v} />
      <main className="wrap">
        <div className="grid2">
          <Link className="item" href={`/e/${id}/cronograma`}><span><b>Cronograma</b><span className="sub">Orden y horas de todas las series</span></span>›</Link>
          <Link className="item" href={`/e/${id}/juez`}><span><b>Panel del juez principal</b><span className="sub">Iniciar y cerrar series, aprobar notas, DNS</span></span>›</Link>
        </div>
        {!isDir ? <div className="note" style={{ marginTop: 20 }}>Solo el director del evento puede cambiar la configuración.{!user && <> <Link href={`/login?next=/e/${id}/gestion`}>Entrar</Link></>}</div> : <>
          <Cats v={v} />
          <Team v={v} />
          <Settings v={v} />
        </>}
      </main>
      <EventTabs id={id} active="gestion" />
    </>
  );
}

function Cats({ v }: { v: EventView }) {
  const router = useRouter();
  const cats = v.categories();
  const id = v.b.event.id;
  const move = (i: number, d: number) => { const ids = cats.map(c => c.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; run(() => moveCategories(ids)); };
  async function add() { let cid = ''; if (await run(async () => { cid = await createCategory(id, cats.length + 1); })) router.push(`/e/${id}/c/${cid}?tab=formato`); }
  return <>
    <div className="sec"><h2>Categorías</h2><button className="btn y sm" onClick={add}>+ Categoría</button></div>
    <div className="list">{cats.length ? cats.map((c, i) => (
      <div key={c.id} className="item">
        <Link href={`/e/${id}/c/${c.id}`} style={{ textDecoration: 'none' }}><b>{c.name}</b><span className="sub">{v.athletes(c.id).length} riders · {formatCode(fmtOf(c))}</span></Link>
        <span className="row"><button className="x" aria-label="Subir" disabled={!i} onClick={() => move(i, -1)}>↑</button><button className="x" aria-label="Bajar" disabled={i === cats.length - 1} onClick={() => move(i, 1)}>↓</button></span>
      </div>
    )) : <div className="sub">Sin categorías.</div>}</div>
  </>;
}

function Team({ v }: { v: EventView }) {
  const [f, setF] = useState({ email: '', name: '', role: 'judge' as Role });
  const ev = v.b.event;
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!f.email.includes('@') || !f.name.trim()) return run(async () => { throw new Error('Escribe nombre y email.'); });
    let r = '';
    if (await run(async () => { r = await invite(ev.id, f.email.trim(), f.role, f.name.trim()); })) {
      run(async () => undefined, r === 'member' ? `${f.name} añadido` : `Invitación guardada: ${f.name} entrará al registrarse con ${f.email}`);
      setF({ ...f, email: '', name: '' });
    }
  }
  return <>
    <div className="sec"><h2>Jueces y equipo</h2><span className="sub">{v.panel.length} en el panel</span></div>
    <div className="list">{v.b.members.map(m => (
      <div key={m.user_id} className="item"><span><b>{m.display_name || 'Sin nombre'}</b><span className="sub">{ROLE_LABEL[m.role]}</span></span>
        <button className="x" aria-label={`Quitar ${m.display_name}`} onClick={() => run(() => removeMember(ev.id, m.user_id))}>✕</button></div>
    ))}</div>
    <form className="card" style={{ marginTop: 12 }} onSubmit={send}>
      <b>Invitar</b>
      <div className="cols" style={{ marginTop: 8 }}>
        <input type="text" placeholder="Nombre" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <input type="text" inputMode="email" placeholder="Email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
      </div>
      <div className="chips" style={{ marginTop: 8 }}>{(Object.keys(ROLE_LABEL) as Role[]).map(r => <button type="button" key={r} className={`chip${f.role === r ? ' on' : ''}`} onClick={() => setF({ ...f, role: r })}>{ROLE_LABEL[r]}</button>)}</div>
      <button className="btn y full" style={{ marginTop: 10 }} type="submit">Invitar</button>
      <p className="hint" style={{ marginTop: 8 }}>Comparte el enlace del evento. Cada juez entra con su email y la pestaña Juez le muestra la serie en marcha.</p>
    </form>
  </>;
}

function Settings({ v }: { v: EventView }) {
  const router = useRouter();
  const ev = v.b.event;
  const init = () => ({
    name: ev.name, discipline: ev.discipline, starts_on: ev.starts_on ?? '', start_time: (ev.start_time ?? '10:00').slice(0, 5), place: ev.place ?? '',
    max_score: Number(ev.max_score), changeover_min: ev.changeover_min, drop_high_low: ev.drop_high_low, require_approval: ev.require_approval,
    hide_names: ev.hide_names, published: ev.published,
  });
  const [f, setF] = useState(init);
  const [ask, setAsk] = useState(false);
  useEffect(() => { setF(init()); }, [ev.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const txt = (k: 'name' | 'starts_on' | 'start_time' | 'place') => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const chk = (k: 'drop_high_low' | 'require_approval' | 'hide_names' | 'published') => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.checked });
  return <>
    <div className="sec"><h2>Datos del evento</h2></div>
    <label className="f" htmlFor="en" style={{ marginTop: 0 }}>Nombre</label>
    <input id="en" type="text" value={f.name} onChange={txt('name')} />
    <label className="f">Disciplina</label>
    <div className="chips">{DISCIPLINES.map(d => <button key={d} className={`chip${f.discipline === d ? ' on' : ''}`} onClick={() => setF({ ...f, discipline: d })}>{d}</button>)}</div>
    <div className="cols" style={{ marginTop: 18 }}>
      <div><label htmlFor="ed">Fecha</label><input id="ed" type="date" value={f.starts_on} onChange={txt('starts_on')} /></div>
      <div><label htmlFor="et">Hora de inicio</label><input id="et" type="time" value={f.start_time} onChange={txt('start_time')} /></div>
      <div><label htmlFor="eg">Cambio entre series (min)</label><input id="eg" type="number" min={0} max={60} value={f.changeover_min} onChange={e => setF({ ...f, changeover_min: Number(e.target.value) })} /></div>
    </div>
    <label className="f" htmlFor="ep">Lugar</label>
    <input id="ep" type="text" value={f.place} onChange={txt('place')} />
    <h3 style={{ marginTop: 28 }}>Evaluación</h3>
    <label className="f">Nota máxima por ride</label>
    <div className="chips">{[10, 100].map(s => <button key={s} className={`chip${f.max_score === s ? ' on' : ''}`} onClick={() => setF({ ...f, max_score: s })}>0 a {s}</button>)}</div>
    <label className="toggle" style={{ marginTop: 14 }}><input type="checkbox" checked={f.drop_high_low} onChange={chk('drop_high_low')} /> Excluir la nota más alta y la más baja (con 4 jueces o más)</label>
    <label className="toggle"><input type="checkbox" checked={f.require_approval} onChange={chk('require_approval')} /> El juez principal debe aprobar cada nota antes de que cuente</label>
    <label className="toggle"><input type="checkbox" checked={f.hide_names} onChange={chk('hide_names')} /> Ocultar los nombres de los riders a los jueces</label>
    <label className="toggle"><input type="checkbox" checked={f.published} onChange={chk('published')} /> Evento público (cualquiera con el enlace ve resultados)</label>
    <div style={{ marginTop: 22 }}><button className="btn y full" onClick={() => run(() => updateEvent(ev.id, { ...f, starts_on: f.starts_on || null }), 'Evento guardado')}>Guardar cambios</button></div>
    <button className="btn ghost full" style={{ marginTop: 10, color: 'var(--r)' }} onClick={() => setAsk(true)}>Eliminar evento</button>
    {ask && <Confirm title="¿Eliminar el evento?" text="Se borran categorías, riders, series y notas. No se puede deshacer." ok="Eliminar" onNo={() => setAsk(false)}
      onYes={async () => { setAsk(false); if (await run(() => deleteEvent(ev.id))) router.push('/'); }} />}
  </>;
}
