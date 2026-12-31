'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useState } from 'react';
import { copyDate, useEventExtras, useNow, useOnline, useSession } from '@/lib/hooks';
import { EventView } from '@/lib/derive';
import { eventNotices, type Notice, type NoticeKind } from '@/lib/notices';
import { pendingNotices, withPending, type Pending } from '@/lib/outbox';
import { dropNotes, usePending } from '@/lib/sync';
import { Icon, type IconName } from './icons';
import { Confirm } from './confirm';

const KIND: Record<NoticeKind, [string, IconName]> = { now: ['Ahora', 'live'], missing: ['Falta', 'list'], problem: ['Problema', 'alert'] };
const SHOWN = 3;
export const problem = (text: string): Notice => ({ key: text, kind: 'problem', text });
/** Lo que se ve es la copia guardada en el dispositivo. */
export function copyNotice(at: number): Notice {
  const d = new Date(at), time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const day = d.toDateString() === new Date().toDateString() ? '' : ` del ${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`;
  return { key: 'copy', kind: 'problem', text: 'no se ha podido actualizar.', sub: `Lo que ves es de las ${time}${day}. Se pone al día al volver la conexión.` };
}

/** Franja amarilla de arriba: qué sucede, qué falta y qué problema hay. Sin conexión lo dice en cualquier pantalla. */
export function Notices({ items = [], offline = 'no hay conexión. Lo que hagas no se guardará hasta que vuelva.' }: { items?: Notice[]; offline?: string }) {
  const online = useOnline(), path = usePathname();
  const [all, setAll] = useState(false);
  const list = online || items.some(x => x.key === 'lost' || x.key === 'waiting') ? items : [{ key: 'offline', kind: 'problem' as const, text: offline, sub: items.find(x => x.key === 'copy')?.sub }, ...items.filter(x => x.key !== 'copy')];
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, SHOWN);
  return (
    <section className="wrap ntcs" aria-label="Avisos"><div className="ntc">
      {shown.map(x => {
        const [name, icon] = KIND[x.kind];
        const body = <><Icon n={icon} /><span className="tx"><span><b>{name}:</b> {x.text}</span>{x.sub && <small>{x.sub}</small>}</span></>;
        // Un enlace a la pantalla en la que ya se está no lleva a ninguna parte
        if (x.href && x.href !== path) return <Link key={x.key} href={x.href}>{body}<Icon n="next" /></Link>;
        return x.onClick ? <button key={x.key} onClick={x.onClick}>{body}<Icon n="next" /></button> : <div key={x.key}>{body}</div>;
      })}
      {list.length > SHOWN && <button className="nmore" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Ver menos' : list.length - SHOWN === 1 ? 'Ver 1 aviso más' : `Ver ${list.length - SHOWN} avisos más`}</button>}
    </div></section>
  );
}

/** Avisos de un evento según quién lo mira. error: la última lectura falló y lo que se ve puede ser antiguo. */
export function EventNotices({ v, error }: { v: EventView; error?: string | null }) {
  const { user } = useSession(), extras = useEventExtras(v, user?.id), online = useOnline(), now = useNow(60000);
  const judge = v.roleOf(user?.id) === 'judge', pending = usePending(user?.id, v.b.event.id);
  const copyAt = copyDate(v.b.event.id);
  const [drop, setDrop] = useState<Pending[] | null>(null);
  // Lo que el juez ya ha apuntado, aunque no haya llegado, no le falta por puntuar
  const list = useMemo(() => [
    ...pendingNotices(pending, l => (l[0].state === 'closed' ? setDrop(l) : dropNotes(l))),
    ...eventNotices(pending.length ? new EventView(withPending(v.b, pending)) : v, user?.id, extras, now),
  ], [v, user?.id, extras, now, pending]);
  return <>
    <Notices offline={judge ? 'no hay conexión. Puedes seguir puntuando: las notas se guardan en este móvil y se envían solas al volver.' : undefined}
      items={copyAt ? [copyNotice(copyAt), ...list] : error && online ? [problem('no se ha podido actualizar. Lo que ves puede no estar al día.'), ...list] : list} />
    {drop && <Confirm title={drop.length === 1 ? '¿Quitar esta nota?' : `¿Quitar estas ${drop.length} notas?`} text="Se borran de este móvil y no se enviarán. Hazlo solo si el juez principal ya las tiene." ok="Quitar" onYes={() => { dropNotes(drop); setDrop(null); }} onNo={() => setDrop(null)} />}
  </>;
}
