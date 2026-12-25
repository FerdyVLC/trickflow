'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/hooks';
import { createCircuit, loadCircuits } from '@/lib/actions';
import { Header, MainTabs, run } from '@/components/ui';
import { Icon } from '@/components/icons';
import type { CircuitRow } from '@/lib/types';

export default function Rankings() {
  const router = useRouter();
  const { user, ready } = useSession();
  const [list, setList] = useState<CircuitRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  useEffect(() => { if (ready) loadCircuits().then(l => { setList(l); setError(null); }, e => setError((e as Error).message)); }, [ready, user?.id]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    let id = '';
    if (name.trim() && await run(async () => { id = await createCircuit(name.trim()); })) router.push(`/t/${id}?tab=ajustes`);
  }
  return (
    <>
      <Header title="Rankings" sub="Puntos de toda la temporada, sumados evento a evento." />
      <main className="wrap" aria-busy={!list && !error}>
        {error && <p className="err" role="alert">{error}</p>}
        {!list ? !error && <div className="sk" style={{ height: 78 }} /> : !list.length ? (
          <div className="empty card"><Icon n="trophy" /><h3>Aún no hay rankings</h3>{user ? 'Crea el primero y elige qué eventos suman.' : 'Aparecerán aquí cuando una organización publique el suyo.'}</div>
        ) : <div className="group">{list.map(c => (
          <Link key={c.id} className="item" href={`/t/${c.id}`}><span className="av"><Icon n="trophy" /></span><span className="tx"><b>{c.name}</b>{!c.published && <span className="sub">Solo lo ves tú</span>}</span><Icon n="next" /></Link>
        ))}</div>}
        {user && list && <form className="card" style={{ marginTop: 20 }} onSubmit={add}>
          <label className="f" htmlFor="rk">Nuevo ranking</label>
          <input id="rk" type="text" required maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Liga Scooter 2027" />
          <button className="btn y full" style={{ marginTop: 12 }} type="submit">Crear ranking</button>
        </form>}
      </main>
      <MainTabs active="rankings" />
    </>
  );
}
