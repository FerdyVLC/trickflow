'use client';
import { useEffect, useRef, useState } from 'react';
import { useNow, useServerOffset } from '@/lib/hooks';
import type { EventView } from '@/lib/derive';
import { rideLabels } from '@/lib/scoring';
import { setClock, startClock } from '@/lib/actions';
import type { Clock, HeatRow } from '@/lib/types';
import { Icon } from './icons';
import { run } from './ui';

/** Milisegundos que quedan. Parado o sin cuenta atrás, no cambia. */
function useLeft(c: Clock | null) {
  const offset = useServerOffset();
  const now = useNow(200);
  if (!c) return 0;
  return Math.min(c.sec * 1000, Math.max(0, c.start == null ? c.left : c.left - (now + offset - c.start)));
}
const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

let audio: AudioContext | null = null;
/** Los navegadores solo dejan sonar después de tocar la pantalla: se llama desde un botón. */
export function armSound() { try { audio ??= new AudioContext(); audio.resume(); } catch { /* sin sonido */ } }
function horn() {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = 'square'; o.frequency.value = 440; g.gain.setValueAtTime(0.25, t); g.gain.linearRampToValueAtTime(0, t + 1.2);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 1.2);
}

/** Cuenta atrás. Con sound avisa al llegar a cero, solo si se ha visto correr. */
export function ClockFace({ c, sound }: { c: Clock; sound?: boolean }) {
  const left = useLeft(c);
  const seen = useRef(false);
  useEffect(() => {
    if (c.start == null) return;
    if (left > 0) seen.current = true;
    else if (seen.current) { seen.current = false; if (sound) horn(); }
  }, [left, c.start, sound]);
  if (!c.sec) return null;
  return <span className={`clock${left <= 0 ? ' end' : ''}`} role="timer">{left <= 0 ? 'Tiempo' : mmss(left)}</span>;
}

/** Quién está en pista y su cuenta atrás. name permite ocultar el nombre a los jueces. */
export function OnTrack({ v, h, name }: { v: EventView; h: HeatRow; name?: (athleteId: string) => string }) {
  const c = h.clock;
  if (!c || h.status !== 'live') return null;
  const label = rideLabels(v.heatFormat(h)).find(l => l.i === c.r)?.label;
  return (
    <div className="ontrack">
      <div><small>En pista</small><b>{(name ?? (a => v.athleteName(a)))(c.a)}</b><span>{label}{c.start == null && c.sec > 0 && c.left > 0 ? ' · En pausa' : ''}</span></div>
      <ClockFace c={c} />
    </div>
  );
}

/** Mando del cronómetro para el juez principal. */
export function ClockControl({ v, h }: { v: EventView; h: HeatRow }) {
  const labels = rideLabels(v.heatFormat(h)), aths = v.heatAthletes(h.id), outs = v.outs(h.id);
  const cat = v.category(h.category_id)!;
  const c = h.clock, next = v.nextTurn(h);
  const [pick, setPick] = useState<{ a: string; r: number } | null>(null);
  // La elección manual vale para un turno: al cambiar el rider en pista vuelve a proponer el siguiente
  useEffect(() => { setPick(null); }, [h.id, c?.a, c?.r]);
  const sel = pick ?? next ?? (c && { a: c.a, r: c.r }) ?? { a: aths[0], r: labels[0]?.i ?? 0 };
  const sec = labels.find(l => l.i === sel.r)?.t === 'R' ? cat.run_seconds ?? 0 : 0;
  if (h.status !== 'live' || !aths.length) return null;
  const start = (a: string, r: number, s: number) => { armSound(); run(() => startClock(h.id, a, r, s)); };
  return (
    <section className="card clockbox" aria-label="Cronómetro">
      {c ? <div className="now">
        <div><small className="sub">En pista</small><h3>{v.athleteName(c.a)}</h3><span className="sub">{labels.find(l => l.i === c.r)?.label}</span></div>
        <ClockFace c={c} sound />
      </div> : <p className="sub" style={{ margin: 0 }}>Nadie en pista. {cat.run_seconds ? `Cada run dura ${cat.run_seconds} segundos.` : 'Para tener cuenta atrás, pon la duración de la run en el formato de la categoría.'}</p>}
      {c && <div className="bar">
        {c.sec > 0 && (c.start != null
          ? <button className="btn ghost" onClick={() => run(() => setClock(h.id, 'pause'))}>Pausar</button>
          : <button className="btn ghost" onClick={() => { armSound(); run(() => setClock(h.id, 'resume')); }}>Seguir</button>)}
        {c.sec > 0 && <button className="btn ghost" onClick={() => start(c.a, c.r, c.sec)}>Reiniciar</button>}
        <button className="btn ghost" onClick={() => run(() => setClock(h.id, 'clear'))}>Quitar de pista</button>
      </div>}
      <div className="cols" style={{ marginTop: 12 }}>
        <div><label htmlFor="ck-a">Siguiente rider</label><select id="ck-a" value={sel.a} onChange={e => setPick({ ...sel, a: e.target.value })}>
          {aths.map((a, i) => <option key={a} value={a} disabled={!!outs[a]}>{i + 1}. {v.athleteName(a)}</option>)}</select></div>
        <div><label htmlFor="ck-r">Ride</label><select id="ck-r" value={sel.r} onChange={e => setPick({ ...sel, r: Number(e.target.value) })}>
          {labels.map(l => <option key={l.i} value={l.i}>{l.label}</option>)}</select></div>
      </div>
      <button className="btn y full" style={{ marginTop: 12 }} onClick={() => start(sel.a, sel.r, sec)}><Icon n="play" />{sec ? `Empezar run (${mmss(sec * 1000)})` : 'Poner en pista'}</button>
    </section>
  );
}
