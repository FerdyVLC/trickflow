import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { GUIDES, guide, parts, type Section } from '@/lib/guides';
import { Header, MainTabs } from '@/components/ui';
import { Icon } from '@/components/icons';

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map(({ slug }) => ({ slug }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = guide((await params).slug);
  return g ? { title: `${g.title} · TrickFlow`, description: g.sub } : {};
}

const Text = ({ t }: { t: string }) => <>{parts(t).map((x, i) => (x.href ? <Link key={i} href={x.href}>{x.t}</Link> : x.b ? <b key={i}>{x.t}</b> : x.t))}</>;

function Part({ x }: { x: Section }) {
  return (
    <section className="card gd">
      <h2>{x.title}</h2>
      {x.intro && <p className="sub">{x.intro}</p>}
      {x.steps && <ol>{x.steps.map((y, i) => <li key={i}><div>{y.who && <span className="st">{y.who}</span>}<Text t={y.text} /></div></li>)}</ol>}
      {x.points && <ul>{x.points.map(y => <li key={y}><Text t={y} /></li>)}</ul>}
      {x.table && <table><thead><tr>{x.table.head.map(y => <th key={y} scope="col">{y}</th>)}</tr></thead>
        <tbody>{x.table.rows.map((r, i) => <tr key={i}>{r.map((y, j) => (j ? <td key={j}>{y}</td> : <th key={j} scope="row">{y}</th>))}</tr>)}</tbody></table>}
      {x.note && <div className="note">{x.note}</div>}
    </section>
  );
}

export default async function GuidePage({ params }: Props) {
  const g = guide((await params).slug);
  if (!g) notFound();
  return (
    <>
      <Header title={g.title} sub={g.sub} bar="Recursos" back="/recursos" />
      <main className="wrap read">
        {g.sections.map(x => <Part key={x.title} x={x} />)}
        <div className="sec"><h2>Sigue con</h2></div>
        <div className="group">{g.next.map(n => guide(n)!).map(n => (
          <Link key={n.slug} className="item" href={`/recursos/${n.slug}`}><span className="av"><Icon n={n.icon} /></span><span className="tx"><b>{n.title}</b></span><Icon n="next" /></Link>
        ))}</div>
      </main>
      <MainTabs active="recursos" />
    </>
  );
}
