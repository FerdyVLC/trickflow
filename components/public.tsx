'use client';
import { hm, type EventView } from '@/lib/derive';
import { useLive } from '@/lib/live';
import { paths } from '@/lib/paths';
import { ShareButton } from './share';
import { Header, Loading, Tabs } from './ui';

type Tab = 'directo' | 'resultados' | 'horario';

/** Marco de las pantallas del público: cabecera, aviso si se pierde la conexión y navegación. */
export function PublicScreen({ active, title, sub, meta, children }: {
  active: Tab; title?: (v: EventView) => React.ReactNode; sub?: (v: EventView) => React.ReactNode; meta?: (v: EventView) => React.ReactNode; children: (v: EventView) => React.ReactNode;
}) {
  const { view: v, error, lostAt } = useLive();
  if (!v) return <Loading error={error} />;
  const id = v.b.event.id, to = paths(id, true);
  return (
    <>
      <Header title={title?.(v)} sub={sub?.(v)} meta={meta?.(v)} bar={title ? v.b.event.name : undefined} back={title ? to.home : undefined} right={<ShareButton v={v} />}
        notices={lostAt ? [{ key: 'lost', kind: 'problem', text: `no hay conexión. Estos son los datos de las ${hm(lostAt)} y se actualizan solos al volver.` }] : undefined} />
      <main className="wrap">
        {children(v)}
      </main>
      <Tabs label="Directo" items={[
        { href: to.home, name: 'En directo', icon: 'live', on: active === 'directo' },
        { href: `${to.home}/resultados`, name: 'Resultados', icon: 'trophy', on: active === 'resultados' },
        { href: to.schedule, name: 'Horario', icon: 'clock', on: active === 'horario' },
      ]} />
    </>
  );
}
