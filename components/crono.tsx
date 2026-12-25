'use client';
import Link from 'next/link';
import { hm, type EventView } from '@/lib/derive';
import type { Block } from '@/lib/schedule';
import { Badge } from './ui';

export function CronoRow({ v, item }: { v: EventView; item: Pick<ReturnType<EventView['schedule']>[number], 'heat' | 'category' | 'start'> & { track?: number } }) {
  const { heat: h, category: c, start, track } = item;
  return (
    <Link className="crono" href={`/e/${v.b.event.id}/s/${h.id}`}>
      <span className="tm">{hm(start)}</span>
      <span><b>{c.name}</b><br /><span className="sub">{v.heatName(h)} · {v.heatAthletes(h.id).length} riders{track != null && v.tracks.length > 1 && ` · ${v.trackName(track)}`}</span></span>
      <Badge status={h.status} heat />
    </Link>
  );
}

/** Un bloque del cronograma: las series de una ronda, la ronda si está sin sortear, o una pausa. */
export function CronoBlock({ v, b }: { v: EventView; b: Block }) {
  if (!b.round) return <div className="crono pause"><span className="tm">{hm(b.start)}</span><span><b>{b.title}</b><br /><span className="sub">{b.min} min</span></span></div>;
  const r = v.b.rounds.find(x => x.id === b.round)!, c = v.category(r.category_id)!;
  if (!b.heats.length) return (
    <Link className="crono" href={`/e/${v.b.event.id}/c/${c.id}`}>
      <span className="tm">{hm(b.start)}</span><span><b>{c.name}</b><br /><span className="sub">{r.name} · Por sortear</span></span>
    </Link>
  );
  return <>{b.heats.map(x => <CronoRow key={x.id} v={v} item={{ heat: v.b.heats.find(h => h.id === x.id)!, category: c, start: x.start }} />)}</>;
}
