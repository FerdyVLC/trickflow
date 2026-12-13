'use client';
import Link from 'next/link';
import { hm, type EventView } from '@/lib/derive';
import { Badge } from './ui';

export function CronoRow({ v, item }: { v: EventView; item: ReturnType<EventView['schedule']>[number] }) {
  const { heat: h, category: c, start } = item;
  return (
    <Link className="crono" href={`/e/${v.b.event.id}/s/${h.id}`}>
      <span className="tm">{hm(start)}</span>
      <span><b>{c.name}</b><br /><span className="sub">{v.heatName(h)} · {v.heatAthletes(h.id).length} riders</span></span>
      <Badge status={h.status} heat />
    </Link>
  );
}

