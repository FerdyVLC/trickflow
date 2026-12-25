import Link from 'next/link';
import type { LeagueRow } from '@/lib/actions';
import { LEAGUE_PHASE } from '@/lib/phase';
import { PhaseTag } from './event-item';
import { Icon } from './icons';

/** Fila de una liga en las listas. */
export function LeagueItem({ c }: { c: LeagueRow }) {
  const count = !c.total ? 'Aún no tiene eventos' : c.done === c.total ? `${c.total} ${c.total === 1 ? 'evento' : 'eventos'}` : `${c.done} de ${c.total} eventos finalizados`;
  return <Link className="item" href={`/t/${c.id}`}><span className="av"><Icon n="trophy" /></span><span className="tx"><b>{c.name}</b><span className="sub">{[count, !c.published && 'solo la ves tú'].filter(Boolean).join(' · ')}</span></span><PhaseTag phase={c.phase} text={LEAGUE_PHASE[c.phase]} /><Icon n="next" /></Link>;
}
