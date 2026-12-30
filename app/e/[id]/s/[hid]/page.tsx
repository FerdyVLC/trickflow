'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { Badge, EventTabs, Header, HeatControl, Loading, Timer } from '@/components/ui';
import { EventNotices } from '@/components/notices';
import { OnTrack } from '@/components/clock';
import { HeatSheet } from '@/components/heat-sheet';
import { HeatEditor } from '@/components/heat-editor';
import { Icon } from '@/components/icons';

export default function HeatPage() {
  const { id, hid } = useParams<{ id: string; hid: string }>();
  const { user } = useSession();
  const { view: v, error } = useEvent(id);
  const [edit, setEdit] = useState(false);
  if (!v) return <Loading error={error} />;
  const h = v.b.heats.find(x => x.id === hid);
  if (!h) return <Loading error="Serie no encontrada" />;
  const c = v.category(h.category_id)!;
  const role = v.roleOf(user?.id);
  const canRun = role === 'director' || role === 'head_judge';
  const hidden = v.b.event.hide_names ? (a: string) => `Rider ${v.heatAthletes(h.id).indexOf(a) + 1}` : undefined;
  return (
    <>
      <Header title={c.name} sub={v.heatName(h)} bar={v.b.event.name} back={`/e/${id}/c/${c.id}`} meta={<><Badge status={h.status} heat /><Timer v={v} heat={h} /></>} alerts={<EventNotices v={v} error={error} />} />
      <main className="wrap">
        {canRun && <div className="bar"><HeatControl h={h} /><Link className="btn ghost" href={`/e/${id}/juez?serie=${h.id}`}><Icon n="judge" />Panel del juez principal</Link>
          {role === 'director' && !edit && <button className="btn ghost" onClick={() => setEdit(true)}>Cambiar riders</button>}</div>}
        {edit && role === 'director' && <HeatEditor v={v} h={h} onClose={() => setEdit(false)} />}
        <OnTrack v={v} h={h} name={role === 'judge' ? hidden : undefined} />
        <HeatSheet v={v} h={h} pending={!!role} />
      </main>
      <EventTabs v={v} active="" />
    </>
  );
}

