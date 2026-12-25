'use client';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { hm, type EventView } from '@/lib/derive';
import { MAX_DAYS, type Block, type PlanItem } from '@/lib/schedule';
import { saveSchedule } from '@/lib/actions';
import { CronoBlock } from '@/components/crono';
import { EventHeader, EventTabs, Loading, run } from '@/components/ui';
import { Icon } from '@/components/icons';

export default function Crono() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const { view: v, error } = useEvent(id);
  const [edit, setEdit] = useState(false);
  if (!v) return <Loading error={error} />;
  const isDir = v.roleOf(user?.id) === 'director';
  const blocks = v.agenda();
  return (
    <>
      <EventHeader v={v} title="Cronograma" back={`/e/${id}`} />
      <main className="wrap">
        {edit && isDir ? <Editor v={v} onClose={() => setEdit(false)} /> : <>
          <p className="sub">Horas previstas con {v.b.event.changeover_min} min de cambio entre series. Las series jugadas usan su hora real y lo que viene detrás se ajusta.</p>
          {isDir && blocks.length > 0 && <div className="bar"><button className="btn y" onClick={() => setEdit(true)}>Editar cronograma</button></div>}
          {blocks.length ? <Days v={v} blocks={blocks} render={b => <CronoBlock key={b.key} v={v} b={b} />} />
            : <div className="empty card"><Icon n="clock" />Crea una categoría para ver el cronograma.</div>}
        </>}
      </main>
      <EventTabs id={id} active="" />
    </>
  );
}

/** Bloques separados por día y, si hay varias, por pista. */
function Days({ v, blocks, render }: { v: EventView; blocks: Block[]; render: (b: Block, i: number) => React.ReactNode }) {
  const days = [...new Set(blocks.map(b => b.day))].sort((a, b) => a - b);
  const many = new Set(blocks.map(b => b.track)).size > 1;
  return <>{days.map(d => (
    <section key={d}>
      {(days.length > 1 || d > 0) && <div className="sec"><h2 className="cap">{v.dayLabel(d)}</h2></div>}
      <div className={many ? 'grid2' : ''}>{[...new Set(blocks.filter(b => b.day === d).map(b => b.track))].sort((a, b) => a - b).map(t => (
        <div key={t}>
          {many && <div className="sec" style={{ marginTop: 6 }}><h3>{v.trackName(t)}</h3></div>}
          <div className="group">{blocks.map((b, i) => (b.day === d && b.track === t ? render(b, i) : null))}</div>
        </div>
      ))}</div>
    </section>
  ))}</>;
}

function Editor({ v, onClose }: { v: EventView; onClose: () => void }) {
  const [items, setItems] = useState<PlanItem[]>(() => v.plan());
  const [tracks, setTracks] = useState<string[]>(() => v.tracks);
  const [open, setOpen] = useState<number | null>(null);
  const [brk, setBrk] = useState({ title: '', min: 30 });
  const blocks = v.agenda(items);
  const set = (i: number, p: Partial<PlanItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  /** Vecino del mismo día y pista con el que se cambia el orden. */
  const near = (i: number, d: 1 | -1) => { for (let j = i + d; j >= 0 && j < items.length; j += d) if (items[j].day === items[i].day && items[j].track === items[i].track) return j; return -1; };
  const move = (i: number, d: 1 | -1) => { const j = near(i, d); if (j < 0) return; const n = [...items]; [n[i], n[j]] = [n[j], n[i]]; setItems(n); setOpen(open === i ? j : open === j ? i : open); };
  const lastDay = Math.max(0, ...items.map(x => x.day));
  const nTracks = Math.max(1, tracks.length);
  const label = (t: number) => tracks[t]?.trim() || `Pista ${t + 1}`;
  function addTrack() { setTracks(tracks.length ? [...tracks, `Pista ${tracks.length + 1}`] : ['Pista 1', 'Pista 2']); }
  function dropTrack() {
    const left = nTracks - 1;
    setTracks(left > 1 ? tracks.slice(0, left) : []);
    setItems(items.map(x => (x.track >= left ? { ...x, track: 0 } : x)));
  }
  async function save() {
    if (await run(() => saveSchedule(v.b.event.id, items, tracks.map((t, i) => t.trim() || `Pista ${i + 1}`)), 'Cronograma guardado')) onClose();
  }
  return (
    <>
      <p className="sub">Ordena los bloques y toca uno para cambiar su día, pista u hora. Las rondas sin sortear ocupan el tiempo de las series previstas.</p>
      <Days v={v} blocks={blocks} render={(b, i) => {
        const r = v.b.rounds.find(x => x.id === b.round);
        const name = r ? `${v.category(r.category_id)?.name} · ${r.name}` : b.title!;
        return (
          <div key={b.key} className="plan">
            <div className="pl">
              <button className="pb" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                <span className="tm">{hm(b.start)}</span><span><b>{name}</b><span className="sub">{b.late ? `No llega a las ${b.at}: lo anterior termina después` : b.at ? 'Hora fija' : `Hasta las ${hm(b.end)}`}</span></span></button>
              <button className="x" aria-label={`Subir ${name}`} disabled={near(i, -1) < 0} onClick={() => move(i, -1)}><Icon n="up" /></button>
              <button className="x" aria-label={`Bajar ${name}`} disabled={near(i, 1) < 0} onClick={() => move(i, 1)}><Icon n="down" /></button>
            </div>
            {open === i && <div className="pe">
              <div className="cols">
                <div><label htmlFor={`d${i}`}>Día</label><select id={`d${i}`} value={b.day} onChange={e => set(i, { day: Number(e.target.value) })}>{Array.from({ length: Math.min(MAX_DAYS, lastDay + 2) }, (_, d) => <option key={d} value={d}>{v.dayLabel(d, true)}</option>)}</select></div>
                {nTracks > 1 && <div><label htmlFor={`t${i}`}>Pista</label><select id={`t${i}`} value={b.track} onChange={e => set(i, { track: Number(e.target.value) })}>{Array.from({ length: nTracks }, (_, t) => <option key={t} value={t}>{label(t)}</option>)}</select></div>}
                <div><label htmlFor={`a${i}`}>No antes de</label><input id={`a${i}`} type="time" value={b.at ?? ''} onChange={e => set(i, { at: e.target.value || null })} /></div>
                {!b.round && <div><label htmlFor={`m${i}`}>Minutos</label><input id={`m${i}`} type="number" min={1} max={600} value={b.min} onChange={e => set(i, { min: Number(e.target.value) })} /></div>}
              </div>
              {b.at && <button className="lnk" onClick={() => set(i, { at: null })}>Quitar la hora fija</button>}
              {!b.round && <button className="btn danger" onClick={() => { setItems(items.filter((_, j) => j !== i)); setOpen(null); }}>Quitar pausa</button>}
            </div>}
          </div>
        );
      }} />
      <div className="sec"><h2>Pausas</h2></div>
      <form className="card" onSubmit={e => { e.preventDefault(); if (!brk.title.trim()) return; setItems([...items, { title: brk.title.trim(), min: brk.min || 15, day: lastDay, track: 0, at: null }]); setOpen(items.length); setBrk({ ...brk, title: '' }); }}>
        <div className="cols">
          <div><label htmlFor="bt">Nombre</label><input id="bt" type="text" value={brk.title} onChange={e => setBrk({ ...brk, title: e.target.value })} placeholder="Comida, calentamiento, podio" /></div>
          <div><label htmlFor="bm">Minutos</label><input id="bm" type="number" min={1} max={600} value={brk.min} onChange={e => setBrk({ ...brk, min: Number(e.target.value) })} /></div>
        </div>
        <button className="btn ghost full" style={{ marginTop: 10 }} type="submit"><Icon n="plus" />Añadir pausa</button>
        <p className="hint" style={{ margin: '8px 0 0' }}>Entra al final. Muévela con las flechas.</p>
      </form>
      <div className="sec"><h2>Pistas</h2></div>
      <div className="card">
        {nTracks > 1 ? <>
          <div className="cols">{tracks.map((t, i) => <div key={i}><label htmlFor={`tr${i}`}>Pista {i + 1}</label><input id={`tr${i}`} type="text" value={t} onChange={e => setTracks(tracks.map((x, j) => (j === i ? e.target.value : x)))} /></div>)}</div>
          <p className="hint" style={{ margin: '10px 0 0' }}>Si cada pista tiene sus propios jueces, pon en Gestión cuántos hacen falta para que una nota cuente. Si no, se espera a todos.</p>
        </> : <p className="sub" style={{ margin: 0 }}>Todo se juega en una pista.</p>}
        <div className="bar" style={{ marginBottom: 0 }}>
          {nTracks < 4 && <button className="btn ghost" onClick={addTrack}><Icon n="plus" />Añadir pista</button>}
          {nTracks > 1 && <button className="btn ghost" onClick={dropTrack}>Quitar la última</button>}
        </div>
      </div>
      <div className="bar" style={{ marginTop: 22 }}><button className="btn y" onClick={save}>Guardar cronograma</button><button className="btn ghost" onClick={onClose}>Cancelar</button></div>
      <button className="btn danger full" onClick={() => { setItems(v.agendaAuto()); setTracks([]); setOpen(null); }}>Volver al orden automático</button>
    </>
  );
}
