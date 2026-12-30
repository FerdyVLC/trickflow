'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/hooks';
import { createCircuit, loadLeagues, type LeagueRow } from '@/lib/actions';
import { Header, MainTabs, run } from '@/components/ui';
import { problem } from '@/components/notices';
import { Icon } from '@/components/icons';
import { LeagueItem } from '@/components/league-item';

export default function Rankings() {
  const router = useRouter();
  const { user, ready } = useSession();
  const [list, setList] = useState<LeagueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  useEffect(() => { if (ready) loadLeagues().then(l => { setList(l); setError(null); }, e => setError((e as Error).message)); }, [ready, user?.id]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    let id = '';
    if (name.trim() && await run(async () => { id = await createCircuit(name.trim()); })) router.push(`/t/${id}?tab=ajustes`);
  }
  return (
    <>
      <Header title="Ligas" sub="Varias competiciones y un ranking general." notices={error ? [problem(`no se ha podido cargar. ${error}`)] : undefined} />
      <main className="wrap" aria-busy={!list && !error}>
        {!list ? !error && <div className="sk" style={{ height: 78 }} /> : !list.length ? (
          <div className="empty card"><Icon n="trophy" /><h3>Aún no hay ligas</h3>{user ? 'Crea la primera y elige qué competiciones suman.' : 'Aparecerán aquí cuando una organización publique la suya.'}</div>
        ) : <div className="group">{list.map(c => <LeagueItem key={c.id} c={c} />)}</div>}
        {user && list && <form className="card" style={{ marginTop: 20 }} onSubmit={add}>
          <label className="f" htmlFor="rk">Nueva liga</label>
          <input id="rk" type="text" required maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Liga Scooter 2027" />
          <button className="btn y full" style={{ marginTop: 12 }} type="submit">Crear liga</button>
        </form>}
      </main>
      <MainTabs active="rankings" />
    </>
  );
}
