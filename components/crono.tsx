'use client';
import Link from 'next/link';
import { hm, type EventView } from '@/lib/derive';
import { paths } from '@/lib/paths';
import type { Block } from '@/lib/schedule';
import { Badge } from './ui';

export function CronoRow({ v, item, pub }: { v: EventView; pub?: boolean; item: Pick<ReturnType<EventView['schedule']>[number], 'heat' | 'category' | 'start'> & { track?: number } }) {
  const { heat: h, category: c, start, track } = item;
  return (
    <Link className="crono" href={paths(v.b.event.id, pub).heat(h.id)}>
      <span className="tm">{hm(start)}</span>
      <span><b>{c.name}</b><br /><span className="sub">{v.heatName(h)} · {v.heatAthletes(h.id).length} riders{track != null && v.tracks.length > 1 && ` · ${v.trackName(track)}`}</span></span>
      <Badge status={h.status} heat />
    </Link>
  );
}

/** Un bloque del cronograma: las series de una ronda, la ronda si está sin sortear, o una pausa. */
export function CronoBlock({ v, b, pub }: { v: EventView; b: Block; pub?: boolean }) {
  if (!b.round) return <div className="crono pause"><span className="tm">{hm(b.start)}</span><span><b>{b.title}</b><br /><span className="sub">{b.min} min</span></span></div>;
  const r = v.b.rounds.find(x => x.id === b.round)!, c = v.category(r.category_id)!;
  if (!b.heats.length) return (
    <Link className="crono" href={paths(v.b.event.id, pub).category(c.id)}>
      <span className="tm">{hm(b.start)}</span><span><b>{c.name}</b><br /><span className="sub">{r.name} · Por sortear</span></span>
    </Link>
  );
  return <>{b.heats.map(x => <CronoRow key={x.id} v={v} pub={pub} item={{ heat: v.b.heats.find(h => h.id === x.id)!, category: c, start: x.start }} />)}</>;
}

/** Bloques separados por día y, si hay varias, por pista. */
export function Days({ v, blocks, render }: { v: EventView; blocks: Block[]; render: (b: Block, i: number) => React.ReactNode }) {
  const days = [...new Set(blocks.map(b => b.day))].sort((a, b) => a - b);
  const many = new Set(blocks.map(b => b.track)).size > 1;
  return <>{days.map(d => (
    <section key={d}>
      {(days.length > 1 || d > 0) && <div className="sec"><h2 className="cap">{v.dayLabel(d)}</h2></div>}
      <div className={many ? 'grid2' : ''}>{[...new Set(blocks.filter(b => b.day === d).map(b => b.track))].sort((a, b) => a - b).map(t => (
        <div key={t}>
          {many && <div className="sec" style={{ marginTop: 6 }}><h3>{v.trackName(t)}</h3></div>}
          <div className="group">{blocks.map((b, i) => (b.day === d && b.track === t ? render(b, i) : null))}</div>
        </div>
      ))}</div>
    </section>
  ))}</>;
}
