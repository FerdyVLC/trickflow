'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSession } from '@/lib/hooks';
import { loadMyRiders } from '@/lib/actions';
import { nameKey } from '@/lib/season';
import { Header, Loading, MainTabs, initials } from '@/components/ui';
import { Icon } from '@/components/icons';
import type { RiderRow } from '@/lib/types';

export default function Riders() {
  const { user, ready } = useSession();
  const [list, setList] = useState<RiderRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { if (user) loadMyRiders(user.id).then(l => { setList(l); setError(null); }, e => setError((e as Error).message)); }, [user]);
  if (ready && !user) return <><Header title="Mis riders" back="/cuenta" /><main className="wrap"><div className="empty card"><Icon n="user" /><h3>No has entrado</h3><Link className="btn y" href="/login?next=/riders">Entrar</Link></div></main><MainTabs active="cuenta" /></>;
  if (!list) return <Loading error={error} />;
  const words = nameKey(q).split(' ');
  const shown = list.filter(r => { const k = nameKey(`${r.name} ${r.club ?? ''}`); return words.every(w => k.includes(w)); });
  const count = new Map<string, number>();
  for (const r of list) count.set(nameKey(r.name), (count.get(nameKey(r.name)) ?? 0) + 1);
  return (
    <>
      <Header title="Mis riders" sub={`${list.length} ${list.length === 1 ? 'ficha' : 'fichas'}. Se crean solas al apuntar riders en tus eventos.`} back="/cuenta" />
      <main className="wrap">
        {list.length > 0 && <input type="text" aria-label="Buscar rider" placeholder="Buscar por nombre o club" value={q} onChange={e => setQ(e.target.value)} style={{ marginBottom: 14 }} />}
        {!shown.length ? <div className="empty card"><Icon n="user" /><h3>{list.length ? 'Ningún rider con ese nombre' : 'Aún no hay riders'}</h3></div> : <div className="group">{shown.map(r => (
          <Link key={r.id} className="item" href={`/r/${r.id}`}><span className="av">{initials(r.name)}</span><span className="tx"><b>{r.name}</b>{r.club && <span className="sub">{r.club}</span>}</span>
            {count.get(nameKey(r.name))! > 1 && <span className="st">Nombre repetido</span>}<Icon n="next" /></Link>
        ))}</div>}
      </main>
      <MainTabs active="cuenta" />
    </>
  );
}
