import Link from 'next/link';
import { paths } from '@/lib/paths';
import { regState } from '@/lib/registration';
import type { EventRow } from '@/lib/types';
import { Icon } from './icons';

/** Fila de un evento en las listas. */
export function EventItem({ e, now, live, pub, extra }: { e: EventRow; now?: boolean; live?: boolean; pub?: boolean; extra?: string }) {
  const d = e.starts_on ? new Date(e.starts_on + 'T12:00') : null;
  return (
    <Link className="item" href={paths(e.id, pub).home}>
      <span className={`date${now ? ' now' : ''}`}>{d ? <><b>{d.getDate()}</b><small>{d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}</small></> : <Icon n="calendar" />}</span>
      <span className="tx"><b>{e.name}</b><span className="sub">{[e.discipline, e.place, d && d.getFullYear() !== new Date().getFullYear() && d.getFullYear(), extra].filter(Boolean).join(' · ')}</span></span>
      {live ? <span className="st live"><span className="dot" />En vivo</span> : e.results_at ? <span className="st done">Resultados</span> : regState(e) === 'open' && <span className="st">Inscripción</span>}
      <Icon n="next" />
    </Link>
  );
}
