'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { EventView } from '@/lib/derive';
import { addHeat, deleteHeat, moveToHeat, removeFromHeat, setHeatOrder } from '@/lib/actions';
import type { HeatRow } from '@/lib/types';
import { Icon } from './icons';
import { Confirm, run } from './ui';

/** Cambios en una serie ya sorteada: orden, altas, bajas y paso a otra serie de la ronda. */
export function HeatEditor({ v, h, onClose }: { v: EventView; h: HeatRow; onClose: () => void }) {
  const router = useRouter();
  const [out, setOut] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const ids = v.heatAthletes(h.id);
  const siblings = v.b.heats.filter(x => x.round_id === h.round_id).sort((a, b) => a.number - b.number);
  const placed = new Set(siblings.flatMap(x => v.heatAthletes(x.id)));
  const free = v.athletes(h.category_id).filter(a => !placed.has(a.id));
  const swap = (i: number, d: number) => { const n = [...ids]; [n[i], n[i + d]] = [n[i + d], n[i]]; run(() => setHeatOrder(h, n)); };
  const hasNotes = (a: string) => v.b.scores.some(s => s.heat_id === h.id && s.athlete_id === a);
  return (
    <section style={{ marginBottom: 20 }}>
      <div className="sec"><h2>Riders de la serie</h2><button className="btn ghost sm" onClick={onClose}>Terminar</button></div>
      <p className="sub">El orden es el de salida. Los cambios se guardan al momento y los ven los jueces.</p>
      <div className="group">{ids.map((a, i) => (
        <div key={a} className="item edit">
          <span className="av">{i + 1}</span><span className="tx"><b>{v.athleteName(a)}</b>{hasNotes(a) && <span className="sub">Ya tiene notas</span>}</span>
          <span className="row" style={{ gap: 0 }}>
            <button className="x" aria-label={`Subir ${v.athleteName(a)}`} disabled={!i} onClick={() => swap(i, -1)}><Icon n="up" /></button>
            <button className="x" aria-label={`Bajar ${v.athleteName(a)}`} disabled={i === ids.length - 1} onClick={() => swap(i, 1)}><Icon n="down" /></button>
            <button className="x" aria-label={`Sacar a ${v.athleteName(a)}`} onClick={() => setOut(a)}><Icon n="close" /></button>
          </span>
          {siblings.length > 1 && !hasNotes(a) && <select aria-label={`Pasar a ${v.athleteName(a)} a otra serie`} value="" onChange={e => { const to = siblings.find(x => x.id === e.target.value); if (to) run(() => moveToHeat(v, a, h, to), `${v.athleteName(a)} pasa a la serie ${to.number}`); }}>
            <option value="">Pasar a otra serie</option>{siblings.filter(x => x.id !== h.id).map(x => <option key={x.id} value={x.id}>Serie {x.number} ({v.heatAthletes(x.id).length} riders)</option>)}
          </select>}
        </div>
      ))}</div>
      <label className="f" htmlFor="he-add">Añadir rider</label>
      <select id="he-add" value="" disabled={!free.length} onChange={e => { const a = e.target.value; if (a) run(() => setHeatOrder(h, [...ids, a]), `${v.athleteName(a)} entra en la serie`); }}>
        <option value="">{free.length ? 'Elige a quién añadir' : 'Todos los riders de la categoría ya están en esta ronda'}</option>
        {free.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <p className="hint" style={{ marginTop: 8 }}>Si es un rider nuevo, apúntalo antes en la pestaña Riders de la categoría.</p>
      <div className="bar">
        <button className="btn ghost" onClick={() => run(() => addHeat(v, h), 'Serie añadida a la ronda')}><Icon n="plus" />Otra serie en esta ronda</button>
        {!ids.length && h.status === 'scheduled' && siblings.length > 1 && <button className="btn danger" onClick={() => setDrop(true)}>Eliminar esta serie</button>}
      </div>
      {out && <Confirm title={`¿Sacar a ${v.athleteName(out)}?`} ok="Sacar" onNo={() => setOut(null)}
        text={hasNotes(out) ? 'Sus notas de esta serie dejan de contar. Si lo vuelves a añadir, las recupera. Si no salió o está descalificado, es mejor marcar DNS o DSQ en el panel del juez principal.' : 'Sigue apuntado en la categoría y puedes volver a añadirlo.'}
        onYes={() => { const a = out; setOut(null); run(() => removeFromHeat(h.id, a)); }} />}
      {drop && <Confirm title="¿Eliminar esta serie?" text="Está vacía. Las demás series no cambian." ok="Eliminar" onNo={() => setDrop(false)}
        onYes={async () => { setDrop(false); if (await run(() => deleteHeat(h.id))) router.replace(`/e/${h.event_id}/c/${h.category_id}`); }} />}
    </section>
  );
}
