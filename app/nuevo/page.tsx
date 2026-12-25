'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/hooks';
import { createEvent } from '@/lib/actions';
import { Header, MainTabs, run } from '@/components/ui';

import { DISCIPLINES } from '@/lib/derive';

export default function NewEvent() {
  const router = useRouter();
  const { user, ready } = useSession();
  const [f, setF] = useState({ name: '', discipline: DISCIPLINES[0], starts_on: '', start_time: '10:00', place: '', max_score: 100 });
  useEffect(() => { setF(x => ({ ...x, starts_on: new Date().toLocaleDateString('sv') })); }, []);
  useEffect(() => { if (ready && !user) router.replace('/login?next=/nuevo'); }, [ready, user, router]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function save() {
    if (!f.name.trim()) return run(async () => { throw new Error('Ponle nombre al evento.'); });
    let id = '';
    if (await run(async () => { id = await createEvent({ ...f, name: f.name.trim(), max_score: Number(f.max_score) }); })) router.push(`/e/${id}/gestion`);
  }

  return (
    <>
      <Header back="/eventos" title="Nuevo evento" sub="Después invitarás a los jueces y crearás las categorías." />
      <main className="wrap">
        <div className="card">
        <label className="f" htmlFor="n">Nombre del evento</label>
        <input id="n" type="text" value={f.name} onChange={set('name')} placeholder="Ej. Campeonato autonómico de Scooter - Street" />
        <label className="f">Disciplina</label>
        <div className="chips">{DISCIPLINES.map(d => <button key={d} className={`chip${f.discipline === d ? ' on' : ''}`} onClick={() => setF({ ...f, discipline: d })}>{d}</button>)}</div>
        <div className="cols" style={{ marginTop: 18 }}>
          <div><label htmlFor="d">Fecha</label><input id="d" type="date" value={f.starts_on} onChange={set('starts_on')} /></div>
          <div><label htmlFor="t">Hora de inicio</label><input id="t" type="time" value={f.start_time} onChange={set('start_time')} /></div>
        </div>
        <label className="f" htmlFor="p">Lugar</label>
        <input id="p" type="text" value={f.place} onChange={set('place')} placeholder="Skatepark, ciudad" />
        <label className="f">Nota máxima por ride</label>
        <div className="chips">{[10, 100].map(s => <button key={s} className={`chip${f.max_score === s ? ' on' : ''}`} onClick={() => setF({ ...f, max_score: s })}>0 a {s}</button>)}</div>
        <div style={{ marginTop: 22 }}><button className="btn y full" onClick={save}>Crear evento</button></div>
        </div>
      </main>
      <MainTabs active="eventos" />
    </>
  );
}
