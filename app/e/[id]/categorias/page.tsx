'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { PRESETS } from '@/lib/scoring';
import { createCategory } from '@/lib/actions';
import { EventHeader, EventTabs, Loading, run } from '@/components/ui';
import { Icon } from '@/components/icons';

export default function Categories() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useSession();
  const { view: v, error } = useEvent(id);
  if (!v) return <Loading error={error} />;
  const cats = v.categories();
  const isDir = v.roleOf(user?.id) === 'director';
  async function add() {
    let cid = '';
    if (await run(async () => { cid = await createCategory(id, cats.length + 1); })) router.push(`/e/${id}/c/${cid}?tab=formato`);
  }
  return (
    <>
      <EventHeader v={v} error={error} title="Categorías" />
      <main className="wrap">
        {isDir && !v.imported && <div className="bar" style={{ marginTop: 0 }}><button className="btn y" onClick={add}><Icon n="plus" />Nueva categoría</button></div>}
        {cats.length ? <div className="group">{cats.map(c => (
          <Link key={c.id} className="item" href={`/e/${id}/c/${c.id}`}>
            <span className="tx"><b>{c.name}</b><span className="sub">{v.imported ? `${v.athletes(c.id).length} riders` : `${PRESETS[c.preset]?.name} · ${v.formatText(c.id)} · ${v.athletes(c.id).length} riders · ${v.rounds(c.id).map(r => r.name).join(' → ')}`}</span></span>
            <Icon n="next" />
          </Link>
        ))}</div> : <div className="empty card"><Icon n="list" />Aún no hay categorías.</div>}
      </main>
      <EventTabs v={v} active="categorias" />
    </>
  );
}
