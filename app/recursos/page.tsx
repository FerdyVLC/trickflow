import type { Metadata } from 'next';
import Link from 'next/link';
import { GROUPS, GUIDES, guide } from '@/lib/guides';
import { Header, MainTabs, Speed } from '@/components/ui';
import { Icon } from '@/components/icons';

export const metadata: Metadata = { title: 'Recursos · TrickFlow', description: 'Guías para organizar y juzgar una competición con TrickFlow.' };

export default function Resources() {
  const top = guide('ensayo')!;
  return (
    <>
      <Header title="Recursos" sub="Guías paso a paso para organizar y para juzgar." />
      <main className="wrap">
        <section className="hero feat" aria-label="Guía destacada">
          <Speed />
          <span className="st">Empieza por aquí</span>
          <h1><Link href={`/recursos/${top.slug}`}>{top.title}</Link></h1>
          <p className="lead">{top.sub}</p>
          <div className="acts"><Link className="btn sm y" href={`/recursos/${top.slug}`}><Icon n={top.icon} />Ver la guía</Link></div>
        </section>
        {GROUPS.map(([k, name]) => <section key={k}>
          <div className="sec"><h2>{name}</h2></div>
          <div className="group">{GUIDES.filter(g => g.group === k && g !== top).map(g => (
            <Link key={g.slug} className="item" href={`/recursos/${g.slug}`}><span className="av"><Icon n={g.icon} /></span><span className="tx"><b>{g.title}</b><span className="sub">{g.sub}</span></span><Icon n="next" /></Link>
          ))}</div>
        </section>)}
      </main>
      <MainTabs active="recursos" />
    </>
  );
}
