'use client';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from '@/lib/hooks';
import { addRiderByName, addToLeague, deleteCircuit, loadCircuit, loadCompeting, loadMyEvents, loadProvisional, removeFromLeague, saveCircuit, setMembersOnly } from '@/lib/actions';
import { DEFAULT_POINTS, formatSmall, nameKey, parsePoints, parseSmall, season } from '@/lib/season';
import { clubsCsv, download, fileName, seasonCsv } from '@/lib/export';
import { Confirm, Header, Loading, MainTabs, Tie, run, toast } from '@/components/ui';
import { Icon } from '@/components/icons';
import type { CircuitEventRow, CircuitRow, ResultDbRow } from '@/lib/types';

type Data = Awaited<ReturnType<typeof loadCircuit>>;
type Tab = 'ranking' | 'clubes' | 'eventos' | 'riders' | 'ajustes';
const TABS: [Tab, string][] = [['ranking', 'Ranking'], ['clubes', 'Clubes'], ['eventos', 'Eventos'], ['riders', 'Riders'], ['ajustes', 'Ajustes']];
const pts = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' });
const dateOf = (d: string | null) => (d ? new Date(`${d}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Sin fecha');

function Circuit() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const { user, ready } = useSession();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'ranking');
  const [cat, setCat] = useState(params.get('cat') ?? '');
  const [want, setWant] = useState<boolean | null>(params.get('ver') === 'provisional' || null);
  const [now, setNow] = useState<{ rows: ResultDbRow[]; at: number } | null>(null);
  const load = useCallback(() => loadCircuit(id).then(x => { setD(x); setError(null); }, e => setError((e as Error).message)), [id]);
  useEffect(() => { if (ready) load(); }, [ready, user?.id, load]);
  // Se ve lo oficial salvo que se pida lo provisional, o que todavía no haya nada oficial
  const live = !!d?.open.length && (want ?? !d.results.length);
  useEffect(() => {
    if (!d || !live) return;
    let on = true;
    loadProvisional(d).then(rows => { if (on) setNow({ rows, at: Date.now() }); }, e => { if (on) toast((e as Error).message); });
    return () => { on = false; };
  }, [d, live]);
  // Mientras se compite se vuelve a leer cada medio minuto
  useEffect(() => {
    if (!live) return;
    const again = () => { if (document.visibilityState === 'visible') load(); };
    const t = setInterval(again, 30000);
    document.addEventListener('visibilitychange', again);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', again); };
  }, [live, load]);
  const events = useMemo(() => (d?.events ?? []).filter(e => e.event), [d]);
  const s = useMemo(() => (d ? season(d.circuit, events.map(e => ({ id: e.event_id, weight: e.weight })), live && now ? [...d.results, ...now.rows] : d.results, d.circuit.members_only ? new Set(d.roster.map(r => r.rider_id)) : null) : null), [d, events, live, now]);
  if (!d || !s) return <Loading error={error} />;
  const c = d.circuit, isOwner = c.owner_id === user?.id;
  const cur = s.categories.find(x => x.key === cat) ?? s.categories[0];
  const waiting = live && !now;
  const openEvents = events.filter(e => d.open.includes(e.event_id));
  const url = () => `${window.location.origin}/t/${id}${live && d.results.length ? '?ver=provisional' : ''}`;
  const file = (what: string) => fileName(c.name, live ? `${what} provisional ${new Date().toLocaleDateString('sv')}` : what);
  const evName = (eid: string) => events.find(e => e.event_id === eid)?.event?.name ?? '';
  async function share() {
    try { if (navigator.share) await navigator.share({ title: c.name, url: url() }); else { await navigator.clipboard.writeText(url()); toast('Enlace de la liga copiado'); } }
    catch (e) { if ((e as Error).name !== 'AbortError') toast('No se pudo compartir el enlace'); }
  }
  const empty = <div className="empty card"><Icon n="trophy" /><h3>Todavía no hay puntos</h3>{c.members_only && !d.roster.length ? 'Solo suman los riders de la lista y aún no hay ninguno.' : live ? 'Saldrán con las primeras notas.' : 'Salen cuando empieza una de sus competiciones.'}{isOwner && !events.length && ' Elige qué eventos suman en Ajustes.'}</div>;
  return (
    <>
      <Header title={c.name} sub={[`${events.length} ${events.length === 1 ? 'evento' : 'eventos'}`, c.best_of ? c.best_of === 1 ? 'cuenta el mejor resultado' : `cuentan los ${c.best_of} mejores resultados` : 'cuentan todos los resultados'].join(' · ')} back="/rankings"
        right={c.published && <button className="ib" aria-label="Compartir liga" onClick={share}><Icon n="share" /></button>} />
      <main className="wrap"><div className="noprint">
        <div className="subtabs">{TABS.filter(([k]) => isOwner || (k !== 'ajustes' && k !== 'riders')).map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>
        {isOwner && !c.published && tab !== 'ajustes' && <div className="note" style={{ marginTop: 0 }}>Esta liga solo la ves tú. <button className="lnk" onClick={() => setTab('ajustes')}>Publicarla en Ajustes</button></div>}
        {(tab === 'ranking' || tab === 'clubes') && openEvents.length > 0 && <>
          {d.results.length > 0 && <div className="seg" style={{ marginBottom: 12 }}>{[false, true].map(x => <button key={String(x)} className={live === x ? 'on' : ''} aria-pressed={live === x} onClick={() => setWant(x)}>{x ? 'Provisional' : 'Oficial'}</button>)}</div>}
          <div className="note" style={{ marginTop: 0 }}>{live ? <>Incluye cómo {openEvents.length === 1 ? 'va' : 'van'} ahora {openEvents.map(e => e.event!.name).join(', ')}. Los puestos pueden cambiar.{now && <> Actualizado a las {new Date(now.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}.</>}</>
            : <>Falta el resultado oficial de {openEvents.map(e => e.event!.name).join(', ')}. En Provisional ves cómo quedaría ahora.</>}</div></>}
        {(tab === 'ranking' || tab === 'clubes') && waiting && <div className="sk" style={{ height: 200 }} />}
        {tab === 'ranking' && !waiting && (!cur ? empty : <>
          {s.categories.length > 1 && <select aria-label="Categoría" value={cur.key} onChange={e => setCat(e.target.value)} style={{ marginBottom: 14 }}>{s.categories.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select>}
          {s.categories.length === 1 && <h2 style={{ marginBottom: 12 }}>{cur.label}</h2>}
          <div className="group">{cur.rows.map(r => (
            <details key={r.id} className="sr">
              <summary className={`rk p${r.position}`}><div className="pos">{r.position}</div><div><b>{r.name}</b>{r.tied && <Tie />}<div className="sub">{[r.club, `${r.results.length} ${r.results.length === 1 ? 'evento' : 'eventos'}`].filter(Boolean).join(' · ')}</div></div><div className="tot">{pts(r.total)}</div></summary>
              <div className="ev">{r.results.map(x => [
                <span key={x.eventId} className={x.counts ? '' : 'no'}>{evName(x.eventId)} ({x.position}.º{x.provisional && ', provisional'})</span>,
                <span key={`${x.eventId}p`} className={x.counts ? '' : 'no'}>{x.counts ? pts(x.points) : <><s>{pts(x.points)}</s>no cuenta</>}</span>])}
                {[...d.results, ...(now?.rows ?? [])].some(x => x.athlete?.rider_id === r.id) && <Link className="lnk" href={`/r/${r.id}`}>Ver ficha</Link>}</div>
            </details>
          ))}</div>
          <div className="bar"><button className="btn ghost" onClick={() => { download(file('ranking'), seasonCsv(s, events.map(e => ({ id: e.event_id, name: e.event!.name, provisional: live && d.open.includes(e.event_id) })))); toast('Archivo descargado'); }}><Icon n="download" />Descargar para Excel</button><button className="btn ghost" onClick={() => window.print()}>Imprimir o guardar en PDF</button></div>
        </>)}
        {tab === 'clubes' && !waiting && (!s.clubs.length ? <div className="empty card"><Icon n="trophy" /><h3>Sin clubes todavía</h3>Suman los riders que tienen club.</div> : <>
          <p className="sub">{c.club_best ? `En cada evento y categoría suman los ${c.club_best} mejores riders de cada club.` : 'Suman los puntos de todos los riders de cada club.'}</p>
          <div className="group">{s.clubs.map(x => (
            <div key={x.key} className={`rk p${x.position}`}><div className="pos">{x.position}</div><div><b>{x.name}</b>{x.tied && <Tie />}<div className="sub">{x.riders} {x.riders === 1 ? 'rider' : 'riders'}</div></div><div className="tot">{pts(x.total)}</div></div>
          ))}</div>
          <div className="bar"><button className="btn ghost" onClick={() => { download(file('clubes'), clubsCsv(s)); toast('Archivo descargado'); }}><Icon n="download" />Descargar para Excel</button></div></>)}
        {tab === 'eventos' && (!events.length ? empty : <div className="group">{events.map(e => (
          <Link key={e.event_id} className="item" href={`/e/${e.event_id}`}><span className="tx"><b>{e.event!.name}</b><span className="sub">{[dateOf(e.event!.starts_on), Number(e.weight) !== 1 && `puntos × ${pts(Number(e.weight))}`].filter(Boolean).join(' · ')}</span></span>
            <span className={`st${e.event!.results_at && !d.open.includes(e.event_id) ? ' done' : ''}`}>{d.open.includes(e.event_id) ? 'Provisional' : e.event!.results_at ? 'Resultados' : 'Pendiente'}</span><Icon n="next" /></Link>
        ))}</div>)}
        {tab === 'riders' && isOwner && <Riders d={d} onChange={load} />}
        {tab === 'ajustes' && isOwner && <Settings d={d} onSaved={load} />}
        </div>
        {!waiting && <article className="paper onlyprint">
          {s.categories.map(k => <section key={k.key} className="pg"><header><p>{c.name}</p><h2>{k.label}</h2><p>{live && now ? `Ranking provisional · ${new Date(now.at).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })}` : 'Ranking oficial'}</p></header>
            <table><thead><tr><th className="n">Puesto</th><th>Rider</th><th>Club</th>{events.map(e => <th key={e.event_id} className="ev">{e.event!.name}{live && d.open.includes(e.event_id) && ' (prov.)'}</th>)}<th className="n">Puntos</th></tr></thead>
              <tbody>{k.rows.map(r => <tr key={r.id}><td className="n">{r.position}</td><td>{r.name}{r.tied && ' (empate)'}</td><td>{r.club}</td>{events.map(e => { const x = r.results.find(y => y.eventId === e.event_id); return <td key={e.event_id} className="n">{x && (x.counts ? pts(x.points) : <s>{pts(x.points)}</s>)}</td>; })}<td className="n"><b>{pts(r.total)}</b></td></tr>)}</tbody></table></section>)}
        </article>}
      </main>
      <MainTabs active="rankings" />
    </>
  );
}

/** Patinadores de la liga: todos los que compiten en sus eventos o solo los de la lista. */
function Riders({ d, onChange }: { d: Data; onChange: () => Promise<void> }) {
  const c = d.circuit, only = c.members_only;
  const [comp, setComp] = useState<Awaited<ReturnType<typeof loadCompeting>> | null>(null);
  const [f, setF] = useState({ name: '', club: '' });
  const ids = d.events.map(e => e.event_id).join();
  useEffect(() => { loadCompeting(ids ? ids.split(',') : []).then(setComp, e => { setComp([]); toast((e as Error).message); }); }, [ids]);
  if (!comp) return <div className="sk" style={{ height: 200 }} />;
  const listed = new Set(d.roster.map(r => r.rider_id)), known = new Set(comp.map(r => r.id));
  const all = [...comp, ...d.roster.flatMap(r => (r.rider && !known.has(r.rider_id) ? [{ ...r.rider, events: 0 }] : []))].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const left = comp.filter(r => !listed.has(r.id)).map(r => r.id);
  const act = async (fn: () => Promise<unknown>, msg?: string) => { const good = await run(fn, msg); await onChange(); return good; };
  const sub = (r: (typeof all)[number]) => [r.club, r.events ? `${r.events} ${r.events === 1 ? 'evento' : 'eventos'}` : 'aún no ha competido'].filter(Boolean).join(' · ');
  return <>
    <div className="seg" style={{ marginBottom: 12 }}>
      <button className={only ? '' : 'on'} aria-pressed={!only} onClick={() => only && act(() => setMembersOnly(c.id, false), 'Suman todos los que compiten')}>Suman todos</button>
      {/* La primera vez, la lista empieza con los que ya compiten para no vaciar el ranking */}
      <button className={only ? 'on' : ''} aria-pressed={only} onClick={() => !only && act(async () => { if (!d.roster.length) await addToLeague(c.id, left); await setMembersOnly(c.id, true); }, 'Suman solo los de la lista')}>Solo los que elija</button>
    </div>
    <p className="sub">{only ? 'Solo suman los riders marcados. Los demás conservan su puesto en cada competición, así que los puntos de ese puesto no pasan a otro.' : 'Cualquiera que compita en un evento de la liga entra solo en el ranking.'}</p>
    {only && <form className="card" style={{ marginBottom: 14 }} onSubmit={async e => { e.preventDefault(); if (f.name.trim() && await act(() => addRiderByName(c.id, f.name.trim(), f.club.trim()), `${f.name.trim()} está en la liga`)) setF({ name: '', club: '' }); }}>
      <label className="f" htmlFor="ln">Apuntar a un rider</label>
      <div className="cols wide"><input id="ln" type="text" required maxLength={120} placeholder="Nombre y apellidos" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <input type="text" aria-label="Club o ciudad" maxLength={120} placeholder="Club o ciudad (opcional)" value={f.club} onChange={e => setF({ ...f, club: e.target.value })} /></div>
      <p className="hint" style={{ margin: '8px 0 12px' }}>Puede no haber competido todavía. Cuando lo apuntes en un evento con el mismo nombre, sus resultados se enlazan solos.</p>
      <button className="btn y full" type="submit">Apuntar</button>
    </form>}
    <div className="sec"><h2>{only ? `${d.roster.length} en la liga` : `${comp.length} ${comp.length === 1 ? 'rider' : 'riders'}`}</h2>{only && left.length > 0 && <button className="btn ghost sm" onClick={() => act(() => addToLeague(c.id, left), 'Riders añadidos')}>Marcar a todos</button>}</div>
    {!(only ? all : comp).length ? <div className="empty card"><Icon n="user" /><h3>Aún no hay riders</h3>Aparecen al apuntarlos en los eventos de la liga.</div>
      : <div className="group">{(only ? all : all.filter(r => r.events)).map(r => only
        ? <label key={r.id} className="pick"><input type="checkbox" checked={listed.has(r.id)} onChange={e => { const on = e.target.checked; act(() => (on ? addToLeague(c.id, [r.id]) : removeFromLeague(c.id, r.id))); }} /><span><b>{r.name}</b><span className="sub">{sub(r)}</span></span></label>
        : <Link key={r.id} className="item" href={`/r/${r.id}`}><span className="tx"><b>{r.name}</b><span className="sub">{sub(r)}</span></span><Icon n="next" /></Link>)}</div>}
  </>;
}

function Settings({ d, onSaved }: { d: Data; onSaved: () => Promise<void> }) {
  const router = useRouter();
  const c = d.circuit;
  const [f, setF] = useState({ name: c.name, best_of: c.best_of, club_best: c.club_best, published: c.published, points: c.points.map(Number).join(', '), small: formatSmall(c.points_small), map: c.category_map });
  const [w, setW] = useState<Record<string, number | ''>>(() => Object.fromEntries(d.events.map(e => [e.event_id, Number(e.weight)])));
  const [mine, setMine] = useState<NonNullable<CircuitEventRow['event']>[] | null>(null);
  const [ask, setAsk] = useState(false);
  useEffect(() => { loadMyEvents(c.owner_id).then(setMine, () => setMine([])); }, [c.owner_id]);
  const labels = [...new Map(d.results.map(r => [nameKey(r.label), r.label]))].sort((a, b) => a[1].localeCompare(b[1], 'es', { numeric: true }));
  function setLabel(k: string, to: string) {
    const map = { ...f.map };
    if (to === k) delete map[k]; else map[k] = to === '' ? null : labels.find(l => l[0] === to)![1];
    // Las que contaban como esta la siguen; si esta deja de contar, vuelven a ser ellas mismas
    for (const o of Object.keys(map)) if (o !== k && map[o] != null && nameKey(map[o]!) === k && k in map) { if (map[k] == null || nameKey(map[k]!) === o) delete map[o]; else map[o] = map[k]; }
    setF({ ...f, map });
  }
  const num = (k: 'best_of' | 'club_best') => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value ? Number(e.target.value) : null });
  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('Ponle nombre a la liga.');
    const events = Object.entries(w).map(([event_id, x]) => ({ event_id, weight: Number(x) }));
    if (events.some(e => !(e.weight > 0))) throw new Error('El multiplicador de cada evento tiene que ser mayor que 0.');
    const patch: Partial<CircuitRow> = { name: f.name.trim(), best_of: f.best_of, club_best: f.club_best, published: f.published, points: parsePoints(f.points), points_small: parseSmall(f.small), category_map: f.map };
    await saveCircuit(c.id, patch, d.events.map(e => e.event_id), events);
    await onSaved();
  }, 'Liga guardada');
  return (
    <>
      <div className="card">
        <label className="f" htmlFor="cn">Nombre</label>
        <input id="cn" type="text" maxLength={120} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <label className="toggle" style={{ marginTop: 10 }}>Pública. Cualquiera puede verla<input type="checkbox" checked={f.published} onChange={e => setF({ ...f, published: e.target.checked })} /></label>
      </div>
      <div className="sec"><h2>Eventos que suman</h2></div>
      {!mine ? <div className="sk" style={{ height: 78 }} /> : !mine.length ? <div className="empty card">Aún no has creado eventos.</div> : <div className="group">{mine.map(e => (
        <div key={e.id} className="evw">
          <label className="pick"><input type="checkbox" checked={e.id in w} onChange={x => { const n = { ...w }; if (x.target.checked) n[e.id] = 1; else delete n[e.id]; setW(n); }} />
            <span><b>{e.name}</b><span className="sub">{[dateOf(e.starts_on), !e.results_at && 'sin resultados publicados', !e.published && 'privado: el público no verá sus puntos'].filter(Boolean).join(' · ')}</span></span></label>
          {e.id in w && <input type="number" aria-label={`Multiplicador de ${e.name}`} min={0.01} max={999} step={0.01} value={w[e.id]} onChange={x => setW({ ...w, [e.id]: x.target.value === '' ? '' : Number(x.target.value) })} />}
        </div>))}</div>}
      <p className="hint" style={{ marginTop: 8 }}>El número multiplica los puntos: con 1,5 un campeonato vale un 50 % más. Solo aparecen los eventos que has creado tú.</p>
      <div className="sec"><h2>Puntos</h2></div>
      <div className="card">
        <label className="f" htmlFor="cp">Puntos del 1.º, 2.º, 3.º…</label>
        <textarea id="cp" value={f.points} onChange={e => setF({ ...f, points: e.target.value })} />
        <p className="hint" style={{ margin: '6px 0 0' }}>Los empatados se llevan los mismos puntos. Quien queda por debajo del último puesto de la lista no suma. <button className="lnk" onClick={() => setF({ ...f, points: DEFAULT_POINTS.join(', ') })}>Usar los de Liveheats</button></p>
        <label className="f" htmlFor="cs">Si compiten pocos (opcional)</label>
        <textarea id="cs" value={f.small} placeholder={'1: 48\n2: 52, 48'} onChange={e => setF({ ...f, small: e.target.value })} />
        <p className="hint" style={{ margin: '6px 0 0' }}>Una línea por número de riders de la categoría, contando a los que no salieron: «3: 65, 52, 48». Con otro número se usan los puntos de arriba.</p>
        <label className="f" htmlFor="cb">Resultados que cuentan por rider</label>
        <input id="cb" type="number" min={1} max={99} placeholder="Todos" value={f.best_of ?? ''} onChange={num('best_of')} />
        <label className="f" htmlFor="cl">Riders que suman por club en cada evento y categoría</label>
        <input id="cl" type="number" min={1} max={99} placeholder="Todos" value={f.club_best ?? ''} onChange={num('club_best')} />
      </div>
      {labels.length > 0 && <>
        <div className="sec"><h2>Categorías</h2></div>
        <div className="card">
          <p className="hint">Si una categoría cambia de nombre entre eventos, elige con cuál cuenta.</p>
          {labels.map(([k, l]) => { const v = k in f.map ? f.map[k] : l; return <div key={k}><label className="f" htmlFor={`m${k}`}>{l}</label>
            <select id={`m${k}`} value={v == null ? '' : nameKey(v)} onChange={e => setLabel(k, e.target.value)}>
              <option value={k}>Cuenta como {l}</option>{labels.filter(([o]) => o !== k && !(o in f.map)).map(([o, n]) => <option key={o} value={o}>Cuenta como {n}</option>)}<option value="">No cuenta en esta liga</option></select></div>; })}
        </div></>}
      <div style={{ marginTop: 22 }}><button className="btn y full" onClick={save}>Guardar liga</button></div>
      <button className="btn danger full" style={{ marginTop: 10 }} onClick={() => setAsk(true)}>Eliminar liga</button>
      {ask && <Confirm title="¿Eliminar la liga?" text="Los eventos y sus resultados no se tocan. No se puede deshacer." ok="Eliminar" onNo={() => setAsk(false)}
        onYes={async () => { setAsk(false); if (await run(() => deleteCircuit(c.id))) router.push('/rankings'); }} />}
    </>
  );
}

export default function Page() { return <Suspense><Circuit /></Suspense>; }
