'use client';
import { useParams } from 'next/navigation';
import type { EventView } from '@/lib/derive';
import { OnTrack } from '@/components/clock';
import { HeatSheet } from '@/components/heat-sheet';
import { PublicScreen } from '@/components/public';
import { Badge, Timer } from '@/components/ui';

export default function Page() {
  const { hid } = useParams<{ hid: string }>();
  const heat = (v: EventView) => v.b.heats.find(h => h.id === hid);
  return (
    <PublicScreen active="directo"
      title={v => { const h = heat(v); return h ? v.category(h.category_id)?.name : 'Serie no encontrada'; }}
      sub={v => { const h = heat(v); return h && v.heatName(h); }}
      meta={v => { const h = heat(v); return h && <><Badge status={h.status} heat /><Timer v={v} heat={h} /></>; }}>
      {v => { const h = heat(v); return h ? <><OnTrack v={v} h={h} /><HeatSheet v={v} h={h} /></> : <div className="empty card">La organización ha cambiado las series. Vuelve al directo para ver las actuales.</div>; }}
    </PublicScreen>
  );
}
