'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useSession } from '@/lib/hooks';
import { loadRiderStats, type RiderStats } from '@/lib/actions';
import type { Notice } from '@/lib/notices';
import { find, repeated, todos } from '@/lib/panel';
import { nameKey } from '@/lib/season';
import { Header, Loading, MainTabs, initials } from '@/components/ui';
import { events1 } from '@/components/search';
import { problem } from '@/components/notices';
import { Icon } from '@/components/icons';

let last: { user: string; list: RiderStats[] } | null = null;

/** Buscador de las fichas de esta cuenta. No busca en las de otras organizaciones: hay menores. */
function Riders() {
  const params = useSearchParams();
  const { user, ready } = useSession();
  const [data, setData] = useState(last);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState(params.get('q') ?? '');
  const [club, setClub] = useState('');
  const [dup, setDup] = useState(params.get('ver') === 'repetidos');
  useEffect(() => { if (user) loadRiderStats(user.id).then(list => { last = { user: user.id, list }; setData(last); setError(null); }, e => setError((e as Error).message)); }, [user?.id]);
  if (ready && !user) return <><Header title="Riders" /><main className="wrap"><div className="empty card"><Icon n="riders" /><h3>No has entrado</h3>Entra para buscar entre los riders de tus eventos.<br /><Link className="btn y" href="/login?next=/riders">Entrar</Link></div></main><MainTabs active="riders" /></>;
  const list = data && data.user === user?.id ? data.list : null;
  if (!list) return <Loading home error={error} />;
  const twice = repeated(list), onlyDup = dup && twice.size > 0;
  const clubs = [...new Map(list.filter(r => nameKey(r.club ?? '')).map(r => [nameKey(r.club!), r.club!]))].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const shown = find(list, r => `${r.name} ${r.club ?? ''}`, q).filter(r => (!club || nameKey(r.club ?? '') === club) && (!onlyDup || twice.has(nameKey(r.name))));
  const notices: Notice[] = todos([], list, '').map(x => (onlyDup ? { ...x, href: undefined } : { ...x, href: undefined, onClick: () => setDup(true) }));
  if (error) notices.unshift(problem(`no se ha podido cargar. ${error}`));
  const filtered = !!q.trim() || !!club || onlyDup;
  return (
    <>
      <Header title="Riders" sub="Las fichas se crean solas al apuntar riders en tus eventos." notices={notices} />
      <main className="wrap">
        {list.length > 0 && <div className="filters">
          <div className="find"><Icon n="search" /><input type="text" inputMode="search" autoComplete="off" spellCheck={false} aria-label="Buscar rider" placeholder="Buscar por nombre o club" value={q} onChange={e => setQ(e.target.value)} /></div>
          {clubs.length > 1 && <select aria-label="Club" value={club} onChange={e => setClub(e.target.value)}><option value="">Todos los clubes</option>{clubs.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}
          {twice.size > 0 && <div><button className={`chip${onlyDup ? ' on' : ''}`} aria-pressed={onlyDup} onClick={() => setDup(!onlyDup)}>Nombres repetidos</button></div>}
        </div>}
        {list.length > 0 && <p className="sub" role="status">{filtered ? `${shown.length} de ${list.length}` : list.length} {list.length === 1 ? 'rider' : 'riders'}</p>}
        {!shown.length ? <div className="empty card"><Icon n="riders" /><h3>{list.length ? 'Ningún rider coincide' : 'Aún no hay riders'}</h3>{list.length ? <button className="btn ghost" onClick={() => { setQ(''); setClub(''); setDup(false); }}>Quitar filtros</button> : 'Aparecerán aquí cuando los apuntes en un evento.'}</div> : <div className="group">{shown.map(r => (
          <Link key={r.id} className="item" href={`/r/${r.id}`}><span className="av">{initials(r.name)}</span><span className="tx"><b>{r.name}</b><span className="sub">{[r.club, events1(r.events), r.podiums && `${r.podiums} ${r.podiums === 1 ? 'podio' : 'podios'}`].filter(Boolean).join(' · ')}</span></span>
            {twice.has(nameKey(r.name)) && <span className="st">Repetido</span>}<Icon n="next" /></Link>
        ))}</div>}
      </main>
      <MainTabs active="riders" />
    </>
  );
}

export default function Page() { return <Suspense><Riders /></Suspense>; }
