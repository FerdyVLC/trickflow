'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import type { RiderStats } from '@/lib/actions';
import { find, type PanelEvent } from '@/lib/panel';
import type { CircuitRow } from '@/lib/types';
import { Icon } from './icons';
import { initials } from './ui';

interface Hit { key: string; href: string; mark: React.ReactNode; name: string; sub: string }

/** Buscador del panel: riders primero y, después, eventos y ligas. Solo busca en lo de esta cuenta. */
export function Search({ riders, events, leagues }: { riders: RiderStats[]; events: PanelEvent[]; leagues: CircuitRow[] }) {
  const router = useRouter(), id = useId();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const people = find(riders, r => `${r.name} ${r.club ?? ''}`, q);
  const groups: [string, Hit[]][] = !q.trim() ? [] : ([
    ['Riders', people.slice(0, 6).map(r => ({ key: r.id, href: `/r/${r.id}`, mark: initials(r.name), name: r.name, sub: [r.club, events1(r.events)].filter(Boolean).join(' · ') }))],
    ['Eventos', find(events, e => `${e.name} ${e.place ?? ''}`, q).slice(0, 4).map(e => ({ key: e.id, href: `/e/${e.id}`, mark: <Icon n="calendar" />, name: e.name, sub: [e.starts_on && new Date(`${e.starts_on}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }), e.place].filter(Boolean).join(' · ') }))],
    ['Ligas', find(leagues, c => c.name, q).slice(0, 3).map(c => ({ key: c.id, href: `/t/${c.id}`, mark: <Icon n="trophy" />, name: c.name, sub: c.published ? 'Publicada' : 'Solo la ves tú' }))],
  ] as [string, Hit[]][]).filter(([, l]) => l.length);
  const all: Hit[] = groups.flatMap(([, l]) => l);
  // Va detrás de los riders, igual que se ve, para que las flechas sigan el orden de la pantalla
  if (people.length > 6) all.splice(6, 0, { key: 'all', href: `/riders?q=${encodeURIComponent(q.trim())}`, mark: <Icon n="riders" />, name: `Ver los ${people.length} riders`, sub: '' });
  const show = open && !!q.trim();
  const row = (h: Hit) => { const i = all.indexOf(h); return (
    <Link key={h.key} id={`${id}-${i}`} role="option" aria-selected={i === at} tabIndex={-1} href={h.href} onMouseEnter={() => setAt(i)}><span className="av">{h.mark}</span><span><b>{h.name}</b>{h.sub && <span className="mini">{h.sub}</span>}</span></Link>); };

  function key(e: React.KeyboardEvent) {
    if (e.key === 'Escape') return setOpen(false);
    if (!show || !all.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const i = (at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length;
      setAt(i); document.getElementById(`${id}-${i}`)?.scrollIntoView({ block: 'nearest' });
    }
    if (e.key === 'Enter') { e.preventDefault(); router.push(all[at].href); }
  }
  return (
    <div className="find" onFocus={() => setOpen(true)} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <Icon n="search" />
      <input type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false} role="combobox" aria-expanded={show} aria-controls={`${id}-l`} aria-autocomplete="list" aria-activedescendant={show && all.length ? `${id}-${at}` : undefined}
        aria-label="Buscar riders, eventos y ligas" placeholder="Buscar un rider, evento o liga" value={q} onChange={e => { setQ(e.target.value); setAt(0); setOpen(true); }} onKeyDown={key} />
      {show && <div className="hits" id={`${id}-l`} role="listbox" aria-label="Resultados">
        {groups.map(([name, l]) => <div key={name} role="group" aria-label={name}><div className="gl">{name}</div>{l.map(row)}{name === 'Riders' && people.length > 6 && row(all[6])}</div>)}
        {!all.length && <p role="status">No hay nada con «{q.trim()}».</p>}
      </div>}
    </div>
  );
}

export const events1 = (n: number) => (n ? `${n} ${n === 1 ? 'evento' : 'eventos'}` : 'Aún no ha competido');
