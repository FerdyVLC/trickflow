'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useEventExtras, useNow, useOnline, useSession } from '@/lib/hooks';
import type { EventView } from '@/lib/derive';
import { eventNotices, type Notice, type NoticeKind } from '@/lib/notices';
import { Icon, type IconName } from './icons';

const KIND: Record<NoticeKind, [string, IconName]> = { now: ['Ahora', 'live'], missing: ['Falta', 'list'], problem: ['Problema', 'alert'] };
const SHOWN = 3;
export const problem = (text: string): Notice => ({ key: text, kind: 'problem', text });

/** Franja amarilla de arriba: qué sucede, qué falta y qué problema hay. Sin conexión lo dice en cualquier pantalla. */
export function Notices({ items = [] }: { items?: Notice[] }) {
  const online = useOnline(), path = usePathname();
  const [all, setAll] = useState(false);
  const list = online || items.some(x => x.key === 'lost') ? items : [{ key: 'offline', kind: 'problem' as const, text: 'no hay conexión. Lo que hagas no se guardará hasta que vuelva.' }, ...items];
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
  const list = useMemo(() => eventNotices(v, user?.id, extras, now), [v, user?.id, extras, now]);
  return <Notices items={error && online ? [problem('no se ha podido actualizar. Lo que ves puede no estar al día.'), ...list] : list} />;
}
