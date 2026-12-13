'use client';
import { useParams } from 'next/navigation';
import { useEvent } from '@/lib/hooks';
import { CronoRow } from '@/components/crono';
import { EventHeader, EventTabs, Loading } from '@/components/ui';

export default function Crono() {
  const { id } = useParams<{ id: string }>();
  const { view: v, error } = useEvent(id);
  if (!v) return <Loading error={error} />;
  const sch = v.schedule();
  return (
    <>
      <EventHeader v={v} back={`/e/${id}`} />
      <main className="wrap">
        <h2>Cronograma</h2>
        <p className="sub">Calculado desde la hora de inicio, la duración de cada serie y {v.b.event.changeover_min} min de cambio. Las series jugadas usan su hora real. Primero van las rondas previas de todas las categorías y al final las finales.</p>
        {sch.length ? <div className="list">{sch.map(x => <CronoRow key={x.heat.id} v={v} item={x} />)}</div>
          : <div className="empty card">Genera el sorteo de alguna categoría para ver el cronograma.</div>}
      </main>
      <EventTabs id={id} active="" />
    </>
  );
}
