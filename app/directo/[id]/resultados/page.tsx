'use client';
import { Suspense, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { EventView } from '@/lib/derive';
import { paths } from '@/lib/paths';
import { Icon } from '@/components/icons';
import { PublicScreen } from '@/components/public';
import { Result } from '@/components/result';

function Results({ v }: { v: EventView }) {
  const want = useSearchParams().get('cat'), router = useRouter();
  const strip = useRef<HTMLDivElement>(null);
  const cats = v.categories(), c = cats.find(x => x.id === want) ?? cats[0];
  // Deja a la vista la categoría elegida cuando no caben todas
  useEffect(() => {
    const s = strip.current, on = s?.querySelector<HTMLElement>('.on');
    if (s && on) s.scrollLeft = on.offsetLeft - (s.clientWidth - on.offsetWidth) / 2;
  }, [c?.id]);
  if (!c) return <div className="empty card"><Icon n="trophy" />Aún no hay categorías.</div>;
  return <>
    {cats.length > 1 && <div className="subtabs" ref={strip}>{cats.map(x => <button key={x.id} className={x === c ? 'on' : ''} aria-pressed={x === c} onClick={() => router.replace(paths(v.b.event.id, true).category(x.id), { scroll: false })}>{x.name}</button>)}</div>}
    {cats.length === 1 && <h2 style={{ marginBottom: 10 }}>{c.name}</h2>}
    <Result v={v} c={c} links={false} />
  </>;
}

export default function Page() { return <PublicScreen active="resultados" title={() => 'Resultados'}>{v => <Suspense><Results v={v} /></Suspense>}</PublicScreen>; }
