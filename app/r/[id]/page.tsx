'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useSession } from '@/lib/hooks';
import { fmt2 } from '@/lib/derive';
import { OUT_LABEL } from '@/lib/scoring';
import { loadMyRiders, loadRider, loadRiderPrivate, mergeRiders, saveRider, saveRiderPrivate, splitRider, type Participation } from '@/lib/actions';
import { Confirm, Header, Loading, MainTabs, Tie, run } from '@/components/ui';
import { Icon } from '@/components/icons';
import { paths } from '@/lib/paths';
import type { RiderRow } from '@/lib/types';

/** Ficha pública de un rider: nombre, club e historial. Los datos personales solo los ve quien tiene la ficha. */
export default function Rider() {
  const { id } = useParams<{ id: string }>();
  const { user, ready } = useSession();
  const [d, setD] = useState<Awaited<ReturnType<typeof loadRider>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => loadRider(id).then(x => { setD(x); setError(null); }, e => setError((e as Error).message)), [id]);
  useEffect(() => { if (ready) load(); }, [ready, user?.id, load]);
  if (!d) return <Loading error={error} />;
  const { rider } = d, entries = d.entries.filter(x => x.event), isOwner = rider.owner_id === user?.id;
  const places = entries.flatMap(x => x.results).map(r => r.position).filter((p): p is number => p != null);
  return (
    <>
      <Header title={rider.name} sub={rider.club} back={isOwner ? '/riders' : '/rankings'} />
      <main className="wrap">
        <div className="card stats" style={{ margin: 0, border: 0, paddingTop: 16 }}>
          <div><b>{new Set(entries.map(x => x.event_id)).size}</b><span className="sub">Eventos</span></div>
          <div><b>{places.filter(p => p <= 3).length}</b><span className="sub">Podios</span></div>
          <div><b>{places.length ? `${Math.min(...places)}.º` : '–'}</b><span className="sub">Mejor puesto</span></div>
        </div>
        <div className="sec"><h2>Historial</h2></div>
        <div className="group">{entries.map(x => { const r = x.results[0], e = x.event!; return (
          <Link key={x.id} className={`rk${r?.position ? ` p${r.position}` : ''}`} style={{ textDecoration: 'none' }} href={paths(e.id, !user).home}><div className="pos">{r?.position ?? '–'}</div>
            <div><b>{e.name}</b>{r?.tied && <Tie />}<div className="sub">{[r?.label ?? x.division ?? x.category?.name, e.starts_on && new Date(`${e.starts_on}T12:00`).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }), !r && 'sin resultado publicado'].filter(Boolean).join(' · ')}</div></div>
            <div className="tot">{r?.out ? <span className="out">{OUT_LABEL[r.out]}</span> : r?.position ? fmt2(Number(r.total)) : ''}</div></Link>); })}</div>
        {isOwner && <Manage key={rider.id} rider={rider} entries={entries} onChange={load} />}
      </main>
      <MainTabs active={isOwner ? 'riders' : 'rankings'} />
    </>
  );
}

function Private({ id }: { id: string }) {
  const [f, setF] = useState<{ birth: string; license: string; federation: string; spanish: string } | null>(null);
  useEffect(() => { loadRiderPrivate(id).then(p => setF({ birth: p?.birth ?? '', license: p?.license ?? '', federation: p?.federation ?? '', spanish: p?.spanish_id == null ? '' : p.spanish_id ? 'si' : 'no' }), () => undefined); }, [id]);
  if (!f) return null;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return <>
    <div className="sec"><h2>Datos privados</h2></div>
    <form className="card" onSubmit={e => { e.preventDefault(); run(() => saveRiderPrivate(id, { birth: f.birth || null, license: f.license.trim() || null, federation: f.federation.trim() || null, spanish_id: f.spanish ? f.spanish === 'si' : null }), 'Datos guardados'); }}>
      <p className="hint">Solo los ves tú. No salen en la ficha pública ni en los resultados.</p>
      <label className="f" htmlFor="ps">DNI español</label><select id="ps" value={f.spanish} onChange={set('spanish')}><option value="">Sin indicar</option><option value="si">Sí</option><option value="no">No</option></select>
      <p className="hint" style={{ margin: '6px 0 0' }}>Decide si puntúa en los rankings oficiales. No hace falta el número.</p>
      <label className="f" htmlFor="pb">Fecha de nacimiento</label><input id="pb" type="date" value={f.birth} onChange={set('birth')} />
      <label className="f" htmlFor="pl">Licencia</label><input id="pl" type="text" maxLength={60} value={f.license} onChange={set('license')} />
      <label className="f" htmlFor="pf">Federación</label><input id="pf" type="text" maxLength={120} value={f.federation} onChange={set('federation')} />
      <button className="btn y full" style={{ marginTop: 12 }} type="submit">Guardar datos privados</button>
    </form>
  </>;
}

function Manage({ rider, entries, onChange }: { rider: RiderRow; entries: Participation[]; onChange: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({ name: rider.name, club: rider.club ?? '' });
  const [all, setAll] = useState<RiderRow[]>([]);
  const [other, setOther] = useState('');
  const [ask, setAsk] = useState(false);
  useEffect(() => { loadMyRiders(rider.owner_id).then(l => setAll(l.filter(x => x.id !== rider.id)), () => undefined); }, [rider]);
  const gone = all.find(x => x.id === other);
  return <>
    <div className="sec"><h2>Editar ficha</h2></div>
    <form className="card" onSubmit={e => { e.preventDefault(); if (f.name.trim()) run(async () => { await saveRider(rider.id, { name: f.name.trim(), club: f.club.trim() || null }); onChange(); }, 'Ficha guardada'); }}>
      <label className="f" htmlFor="fn">Nombre</label><input id="fn" type="text" required maxLength={120} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
      <label className="f" htmlFor="fc">Club o ciudad</label><input id="fc" type="text" maxLength={120} value={f.club} onChange={e => setF({ ...f, club: e.target.value })} />
      <p className="hint" style={{ margin: '8px 0 12px' }}>Cambia la ficha, no el nombre con el que aparece en cada evento.</p>
      <button className="btn y full" type="submit">Guardar ficha</button>
    </form>
    <Private id={rider.id} />
    {all.length > 0 && <><div className="sec"><h2>Unir con otra ficha</h2></div>
      <div className="card"><p className="hint">Si esta persona está dos veces, por ejemplo por una errata, elige la otra ficha. Se queda esta, con el historial de las dos.</p>
        <select aria-label="Otra ficha" value={other} onChange={e => setOther(e.target.value)}><option value="">Elige un rider</option>{all.map(x => <option key={x.id} value={x.id}>{[x.name, x.club].filter(Boolean).join(' · ')}</option>)}</select>
        <button className="btn full" style={{ marginTop: 10 }} disabled={!gone} onClick={() => setAsk(true)}>Unir fichas</button></div></>}
    {entries.length > 1 && <><div className="sec"><h2>Separar</h2></div>
      <div className="card"><p className="hint">Si una participación es de otra persona con el mismo nombre, pásala a una ficha nueva.</p>
        {entries.map(x => <div key={x.id} className="jrow"><span>{x.event!.name} · {x.category?.name}</span><button className="btn ghost sm" aria-label={`Separar ${x.event!.name} ${x.category?.name}`} onClick={async () => { let n = ''; if (await run(async () => { n = await splitRider(x.id); }, 'Ficha nueva creada')) router.push(`/r/${n}`); }}>Separar</button></div>)}</div></>}
    {ask && gone && <Confirm title={`¿Unir con ${gone.name}?`} text={`El historial de ${gone.name} pasa a ${rider.name} y la otra ficha desaparece. Para deshacerlo habría que separar cada participación.`} ok="Unir" onNo={() => setAsk(false)}
      onYes={() => { setAsk(false); run(async () => { await mergeRiders(rider.id, gone.id); setOther(''); onChange(); }, 'Fichas unidas'); }} />}
  </>;
}
