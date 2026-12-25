'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { DISCIPLINES, type EventView } from '@/lib/derive';
import { regState, when } from '@/lib/registration';
import { createCategory, deleteEvent, invite, loadLeaguesOf, loadResults, moveCategories, publishResults, removeMember, setInLeague, updateEvent } from '@/lib/actions';
import { Confirm, EventHeader, EventTabs, Loading, initials, run } from '@/components/ui';
import { OfficialSetup } from '@/components/official';
import { ShareSheet } from '@/components/share';
import { Icon, type IconName } from '@/components/icons';
import type { ResultDbRow, Role } from '@/lib/types';

const ROLE_LABEL: Record<Role, string> = { judge: 'Juez del panel', head_judge: 'Juez principal', director: 'Director' };

type Section = 'categorias' | 'jueces' | 'oficial' | 'ligas' | 'datos';
/** Pestaña de cada apartado. Ranking oficial y ligas comparten una. */
const TAB_OF: Record<Section, string> = { categorias: 'categorias', jueces: 'jueces', oficial: 'ranking', ligas: 'ranking', datos: 'datos' };
const TABS: [string, string][] = [['', 'General'], ['categorias', 'Categorías'], ['jueces', 'Jueces'], ['ranking', 'Ranking'], ['datos', 'Datos']];

export default function Admin() {
  const { id } = useParams<{ id: string }>();
  const { user, ready } = useSession();
  const { view: v, error, reload } = useEvent(id);
  const [share, setShare] = useState(false);
  // El apartado abierto va en la dirección para volver a él al salir de una categoría
  const params = useSearchParams(), open = params.get('tab') ?? '', folds = params.get('vista') === 'desplegables';
  const go = (tab: string, asFolds = folds) => {
    const q = new URLSearchParams({ ...(tab && { tab }), ...(asFolds && { vista: 'desplegables' }) }).toString();
    window.history.replaceState(null, '', `/e/${id}/gestion${q && `?${q}`}`);
  };
  const strip = useRef<HTMLDivElement>(null), loaded = !!v && ready;
  useEffect(() => {
    const s = strip.current, on = s?.querySelector<HTMLElement>('.on');
    if (s && on) s.scrollLeft = on.offsetLeft - (s.clientWidth - on.offsetWidth) / 2;
  }, [open, folds, loaded]);
  if (!v || !ready) return <Loading error={error} />;
  const isDir = v.roleOf(user?.id) === 'director';
  const ev = v.b.event, mine = ev.owner_id === user?.id, cats = v.categories().length;
  const day = ev.starts_on && new Date(ev.starts_on + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  const sections: { k: Section; name: string; sub: string; icon: IconName; body: React.ReactNode }[] = !isDir ? [] : [
    { k: 'datos', name: 'Datos del evento', sub: [day, ev.place, ev.published ? 'Público' : 'No público'].filter(Boolean).join(' · '), icon: 'calendar', body: <Settings v={v} /> },
    { k: 'categorias', name: 'Categorías', sub: cats ? `${cats} ${cats === 1 ? 'categoría' : 'categorías'} · ${v.b.athletes.length} riders` : 'Sin categorías', icon: 'list', body: <Cats v={v} /> },
    { k: 'jueces', name: 'Jueces y equipo', sub: `${v.panel.length} en el panel`, icon: 'riders', body: <Team v={v} /> },
    { k: 'oficial', name: 'Ranking oficial', sub: ev.two_rankings ? 'Activado: dos rankings' : 'Desactivado', icon: 'check', body: <OfficialSetup what="competición" on={ev.two_rankings} setOn={x => updateEvent(id, { two_rankings: x })} eventIds={[id]} mine={mine} onChange={reload} /> },
    ...(mine ? [{ k: 'ligas' as const, name: 'Ligas', sub: 'En qué ligas suma esta competición', icon: 'trophy' as const, body: <Leagues eventId={id} userId={user!.id} /> }] : []),
  ];
  const tab = TABS.some(([k]) => k === open) ? open : TAB_OF[open as Section] ?? '';
  return (
    <>
      <EventHeader v={v} title="Gestión" />
      <main className="wrap">
        {isDir && <div className="seg" role="group" aria-label="Vista de prueba">{[false, true].map(x => <button key={String(x)} className={folds === x ? 'on' : ''} aria-pressed={folds === x} onClick={() => go('', x)}>{x ? 'Desplegables' : 'Pestañas'}</button>)}</div>}
        {isDir && !folds && <div className="subtabs" ref={strip}>{TABS.map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => { go(k); window.scrollTo(0, 0); }}>{n}</button>)}</div>}
        <div hidden={isDir && !folds && tab !== ''}>
        <div className="group">
          <button className="item" onClick={() => setShare(true)}><span className="av"><Icon n="share" /></span><span className="tx"><b>Enlace para el público</b><span className="sub">{v.b.event.published ? 'Código QR y enlace para ver el directo sin registrarse' : 'El evento no es público'}</span></span><Icon n="next" /></button>
          {isDir && <Link className="item" href={`/e/${id}/inscripciones`}><span className="av"><Icon n="user" /></span><span className="tx"><b>Inscripciones</b><span className="sub">{{ off: 'Cerradas', soon: 'Se abren pronto', open: 'Abiertas', closed: 'Plazo terminado' }[regState(v.b.event)]}</span></span><Icon n="next" /></Link>}
          <Link className="item" href={`/e/${id}/cronograma`}><span className="av"><Icon n="clock" /></span><span className="tx"><b>Cronograma</b><span className="sub">Orden y horas de todas las series</span></span><Icon n="next" /></Link>
          <Link className="item" href={`/e/${id}/juez`}><span className="av"><Icon n="judge" /></span><span className="tx"><b>Panel del juez principal</b><span className="sub">Series, cronómetro, aprobar notas y DNS</span></span><Icon n="next" /></Link>
          <Link className="item" href={`/e/${id}/pizarra`}><span className="av"><Icon n="screen" /></span><span className="tx"><b>Pizarra</b><span className="sub">Para proyectar la serie en directo y el cronómetro</span></span><Icon n="next" /></Link>
          <Link className="item" href={`/e/${id}/imprimir`}><span className="av"><Icon n="download" /></span><span className="tx"><b>Imprimir y exportar</b><span className="sub">Cronograma, sorteo, hojas de jueces y resultados</span></span><Icon n="next" /></Link>
        </div>
        {!isDir ? <div className="note" style={{ marginTop: 20 }}>Solo el director del evento puede cambiar la configuración.{!user && <> <Link href={`/login?next=/e/${id}/gestion`}>Entrar</Link></>}</div> : <Publish v={v} />}
        </div>
        {/* Los apartados cerrados siguen montados para no perder lo que se esté escribiendo */}
        {isDir && !folds && sections.map(s => <section key={s.k} className="ts" hidden={TAB_OF[s.k] !== tab}>{s.body}</section>)}
        {isDir && folds && <><div className="sec"><h2>Configuración</h2></div>
          <div className="group">{sections.map(s => { const on = open === s.k; return (
            <section key={s.k} className="fold">
              <button className="item" aria-expanded={on} aria-controls={`f-${s.k}`} onClick={() => go(on ? '' : s.k)}><span className="av"><Icon n={s.icon} /></span><span className="tx"><b>{s.name}</b><span className="sub">{s.sub}</span></span><Icon n="next" /></button>
              <div id={`f-${s.k}`} className="fb" hidden={!on}>{s.body}</div>
            </section>
          ); })}</div></>}
      </main>
      {share && <ShareSheet v={v} onClose={() => setShare(false)} />}
      <EventTabs v={v} active="gestion" />
    </>
  );
}

/** Fija el resultado oficial, que es el que cuenta para las ligas y el historial de cada rider. */
function Publish({ v }: { v: EventView }) {
  const ev = v.b.event;
  const [saved, setSaved] = useState<ResultDbRow[] | null>(null);
  const [ask, setAsk] = useState(false);
  const load = useCallback(() => (ev.results_at ? loadResults([ev.id]).then(setSaved, () => setSaved(null)) : setSaved([])), [ev.id, ev.results_at]);
  useEffect(() => { load(); }, [load]);
  if (v.imported) return <><div className="sec"><h2>Resultados</h2><span className="st done">Publicados</span></div><div className="card"><p>Vienen de otra aplicación tal como se publicaron. Cuentan para las ligas y salen en la ficha de cada rider, y no se vuelven a calcular.</p></div></>;
  if (!v.b.heats.length) return null;
  const rows = v.official(), left = v.categories().filter(c => !v.finished(c.id));
  const sign = (l: Pick<ResultDbRow, 'athlete_id' | 'label' | 'position' | 'total' | 'out' | 'tied'>[]) => JSON.stringify(l.map(r => [r.athlete_id, r.label, r.position, Number(r.total).toFixed(2), r.out, r.tied]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  const stale = !!ev.results_at && !!saved && sign(saved) !== sign(rows);
  const done = !!ev.results_at && !stale;
  const send = (list: typeof rows, msg: string) => run(async () => { await publishResults(ev.id, list); await loadResults([ev.id]).then(setSaved); }, msg);
  return <>
    <div className="sec"><h2>Resultados</h2>{ev.results_at && <span className="st done">Publicados</span>}</div>
    <div className="card">
      <p>{stale ? 'El resultado ha cambiado desde que lo publicaste. Publícalo otra vez para actualizar las ligas.'
        : done ? `Publicados el ${when(ev.results_at!)}. Cuentan para las ligas y salen en la ficha de cada rider.`
          : 'Al publicarlos cuentan para sus ligas y salen en la ficha de cada rider.'}</p>
      {left.length > 0 && <p className="sub">Faltan por terminar: {left.map(c => c.name).join(', ')}. Solo se publican las categorías terminadas.</p>}
      {!done && <button className="btn y full" disabled={!rows.length} onClick={() => send(rows, 'Resultados publicados')}>{ev.results_at ? 'Publicar los cambios' : 'Publicar resultados'}</button>}
      {ev.results_at && <button className="btn danger full" onClick={() => setAsk(true)}>Retirar resultados</button>}
    </div>
    {ask && <Confirm title="¿Retirar los resultados?" text="Dejan de contar para sus ligas y de salir en las fichas. Las notas no se borran y puedes publicarlos otra vez." ok="Retirar" onNo={() => setAsk(false)} onYes={() => { setAsk(false); send([], 'Resultados retirados'); }} />}
  </>;
}

/** Ligas en las que suma este evento. */
function Leagues({ eventId, userId }: { eventId: string; userId: string }) {
  const [list, setList] = useState<Awaited<ReturnType<typeof loadLeaguesOf>> | null>(null);
  const load = useCallback(() => loadLeaguesOf(userId, eventId).then(setList, () => undefined), [userId, eventId]);
  useEffect(() => { load(); }, [load]);
  if (!list) return null;
  return <>
    <div className="sec"><h2>Ligas</h2><Link className="lnk" href="/rankings">{list.length ? 'Ver ligas' : 'Crear una liga'}</Link></div>
    {!list.length ? <div className="card sub">Una liga suma los resultados de varias competiciones en un ranking general.</div>
      : <div className="group">{list.map(l => <label key={l.id} className="pick"><input type="checkbox" checked={l.on} onChange={async e => { const on = e.target.checked; await run(() => setInLeague(l.id, eventId, on), on ? `Añadido a ${l.name}` : `Quitado de ${l.name}`); load(); }} /><span><b>{l.name}</b></span></label>)}</div>}
  </>;
}

function Cats({ v }: { v: EventView }) {
  const router = useRouter();
  const cats = v.categories();
  const id = v.b.event.id;
  const move = (i: number, d: number) => { const ids = cats.map(c => c.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; run(() => moveCategories(ids)); };
  async function add() { let cid = ''; if (await run(async () => { cid = await createCategory(id, cats.length + 1); })) router.push(`/e/${id}/c/${cid}?tab=formato`); }
  return <>
    <div className="sec"><h2>Categorías</h2><button className="btn y sm" onClick={add}><Icon n="plus" />Categoría</button></div>
    {!cats.length && <div className="empty card">Sin categorías.</div>}
    <div className="group">{cats.map((c, i) => (
      <div key={c.id} className="item">
        <Link className="tx" href={`/e/${id}/c/${c.id}`} style={{ textDecoration: 'none' }}><b>{c.name}</b><span className="sub">{v.athletes(c.id).length} riders{!v.imported && ` · ${v.formatText(c.id)}`}</span></Link>
        <span className="row" style={{ gap: 0 }}><button className="x" aria-label={`Subir ${c.name}`} disabled={!i} onClick={() => move(i, -1)}><Icon n="up" /></button><button className="x" aria-label={`Bajar ${c.name}`} disabled={i === cats.length - 1} onClick={() => move(i, 1)}><Icon n="down" /></button></span>
      </div>
    ))}</div>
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
    <div className="group">{v.b.members.map(m => (
      <div key={m.user_id} className="item"><span className="av">{initials(m.display_name)}</span><span className="tx"><b>{m.display_name || 'Sin nombre'}</b><span className="sub">{ROLE_LABEL[m.role]}</span></span>
        <button className="x" aria-label={`Quitar ${m.display_name}`} onClick={() => run(() => removeMember(ev.id, m.user_id))}><Icon n="close" /></button></div>
    ))}</div>
    <form className="card" style={{ marginTop: 12 }} onSubmit={send}>
      <h3>Invitar</h3>
      <div className="cols" style={{ marginTop: 8 }}>
        <input type="text" aria-label="Nombre" placeholder="Nombre" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <input type="text" inputMode="email" autoCapitalize="none" aria-label="Email" placeholder="Email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
      </div>
      <div className="chips" style={{ marginTop: 8 }}>{(Object.keys(ROLE_LABEL) as Role[]).map(r => <button type="button" key={r} className={`chip${f.role === r ? ' on' : ''}`} onClick={() => setF({ ...f, role: r })}>{ROLE_LABEL[r]}</button>)}</div>
      <button className="btn y full" style={{ marginTop: 14 }} type="submit">Invitar</button>
      <p className="hint" style={{ marginTop: 8 }}>Envíales el enlace para los jueces, que está en Enlace para el público. Cada juez entra con su email y ve la serie en marcha.</p>
    </form>
  </>;
}

function Settings({ v }: { v: EventView }) {
  const router = useRouter();
  const ev = v.b.event;
  const init = () => ({
    name: ev.name, discipline: ev.discipline, starts_on: ev.starts_on ?? '', start_time: (ev.start_time ?? '10:00').slice(0, 5), place: ev.place ?? '',
    max_score: Number(ev.max_score), changeover_min: ev.changeover_min, panel_size: ev.panel_size, drop_high_low: ev.drop_high_low, require_approval: ev.require_approval,
    hide_names: ev.hide_names, published: ev.published,
  });
  const [f, setF] = useState(init);
  const [ask, setAsk] = useState(false);
  useEffect(() => { setF(init()); }, [ev.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const txt = (k: 'name' | 'starts_on' | 'start_time' | 'place') => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const chk = (k: 'drop_high_low' | 'require_approval' | 'hide_names' | 'published') => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.checked });
  return <>
    <div className="sec"><h2>Datos del evento</h2></div>
    <div className="card">
    <label className="f" htmlFor="en">Nombre</label>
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
    </div>
    <div className="sec"><h2>Evaluación</h2></div>
    <div className="card">
    <label className="f">Nota máxima por ride</label>
    <div className="chips">{[10, 100].map(s => <button key={s} className={`chip${f.max_score === s ? ' on' : ''}`} onClick={() => setF({ ...f, max_score: s })}>0 a {s}</button>)}</div>
    <label className="f" htmlFor="ps">Jueces necesarios para que una nota cuente</label>
    <input id="ps" type="number" min={1} max={20} value={f.panel_size ?? ''} placeholder={`Todos los del panel (${v.panel.length})`} onChange={e => setF({ ...f, panel_size: e.target.value ? Number(e.target.value) : null })} />
    <p className="hint" style={{ marginTop: 6 }}>Déjalo vacío para esperar a todos. Si pones 3 y el panel es de 4, la nota cuenta cuando han puntuado 3.</p>
    <label className="toggle" style={{ marginTop: 14 }}>Excluir la nota más alta y la más baja (con 4 jueces o más)<input type="checkbox" checked={f.drop_high_low} onChange={chk('drop_high_low')} /></label>
    <label className="toggle">El juez principal debe aprobar cada nota. Hasta entonces no cuenta ni la ve el público, y después el juez ya no puede cambiarla<input type="checkbox" checked={f.require_approval} onChange={chk('require_approval')} /></label>
    <label className="toggle">Ocultar los nombres de los riders a los jueces<input type="checkbox" checked={f.hide_names} onChange={chk('hide_names')} /></label>
    <label className="toggle">Evento público (cualquiera con el enlace ve resultados)<input type="checkbox" checked={f.published} onChange={chk('published')} /></label>
    </div>
    <div style={{ marginTop: 22 }}><button className="btn y full" onClick={() => run(() => updateEvent(ev.id, { ...f, starts_on: f.starts_on || null }), 'Evento guardado')}>Guardar cambios</button></div>
    <button className="btn danger full" style={{ marginTop: 10 }} onClick={() => setAsk(true)}>Eliminar evento</button>
    {ask && <Confirm title="¿Eliminar el evento?" text="Se borran categorías, riders, series y notas. No se puede deshacer." ok="Eliminar" onNo={() => setAsk(false)}
      onYes={async () => { setAsk(false); if (await run(() => deleteEvent(ev.id))) router.push('/'); }} />}
  </>;
}
