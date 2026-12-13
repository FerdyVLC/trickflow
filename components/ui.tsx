'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useNow } from '@/lib/hooks';
import { EVENT_LABEL, HEAT_LABEL, fmt2, type EventView } from '@/lib/derive';
import type { HeatRow, HeatStatus } from '@/lib/types';
import { setHeatStatus } from '@/lib/actions';

export const Logo = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#141414" />
    <path d="M6 20c5 0 6-10 11-10 3 0 4 3 9 3" stroke="#ffd23f" strokeWidth="3.4" fill="none" strokeLinecap="round" />
    <circle cx="10" cy="24.5" r="2.2" fill="#ff3b2f" /><circle cx="21" cy="24.5" r="2.2" fill="#ff3b2f" />
  </svg>
);

export function Header({ title, sub, back, meta, right }: { title: React.ReactNode; sub?: React.ReactNode; back?: string; meta?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <header className="band">
      <div className="wrap">
        <div className="top">
          {back ? <Link href={back}>← Volver</Link> : <Link href="/" className="logo"><Logo />TRICKFLOW</Link>}
          {right}
        </div>
        {meta && <div className="bmeta">{meta}</div>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
    </header>
  );
}

const CLS: Record<HeatStatus, string> = { live: 'live', done: 'done', scheduled: 'prog' };
export function Badge({ status, heat, text }: { status: HeatStatus; heat?: boolean; text?: string }) {
  return <span className={`st ${CLS[status]}`}>{status === 'live' && <span className="dot" />}{text ?? (heat ? HEAT_LABEL[status] : EVENT_LABEL[status])}</span>;
}

export function EventTabs({ id, active }: { id: string; active: '' | 'categorias' | 'juez' | 'gestion' }) {
  const t: [typeof active, string][] = [['', 'En vivo'], ['categorias', 'Categorías'], ['juez', 'Juez'], ['gestion', 'Gestión']];
  return <nav className="tabs">{t.map(([k, n]) => <Link key={k} href={`/e/${id}${k ? '/' + k : ''}`} className={active === k ? 'on' : ''}>{n}</Link>)}</nav>;
}

export function EventHeader({ v, back }: { v: EventView; back?: string }) {
  const e = v.b.event;
  const d = e.starts_on ? new Date(e.starts_on + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return <Header title={e.name} sub={[e.discipline, d, e.place].filter(Boolean).join(' · ')} back={back ?? '/'} meta={<Badge status={v.status()} />} />;
}

export function Timer({ v, heat }: { v: EventView; heat: HeatRow }) {
  const now = useNow();
  if (heat.status !== 'live' || !heat.started_at) return null;
  const c = v.category(heat.category_id);
  const ms = Date.parse(heat.started_at) + (c?.heat_minutes ?? 10) * 60000 - now;
  const s = Math.abs(Math.round(ms / 1000));
  return <span className="timer" style={ms < 0 ? { color: 'var(--r)' } : undefined}>{ms < 0 ? '+' : ''}{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</span>;
}

export function HeatRows({ v, heat }: { v: EventView; heat: HeatRow }) {
  return <>{v.heatRanking(heat).map(r => (
    <div key={r.athleteId} className={`hr${r.position === 1 && r.hasScores ? ' lead' : ''}`}>
      <span className="p">{r.hasScores ? r.position : '–'}</span>
      <span>{v.athleteName(r.athleteId)}
        {r.hasScores && r.need && <span className="nd">{r.need.kind === 'win' ? `Gana por ${fmt2(r.need.by)}` : r.need.kind === 'need' ? `Necesita ${fmt2(r.need.value)}` : 'Necesita combinación'}</span>}
      </span>
      <span className="t">{r.hasScores ? fmt2(r.total) : '–'}</span>
    </div>
  ))}</>;
}

export function Loading({ error }: { error?: string | null }) {
  return <><Header title="TrickFlow" sub={error ? undefined : 'Cargando…'} /><main className="wrap">{error && <p className="err">{error}</p>}</main></>;
}

let toastSet: ((m: string) => void) | null = null;
export function toast(m: string) { toastSet?.(m); }
export function Toaster() {
  const [m, setM] = useState<string | null>(null);
  useEffect(() => { toastSet = (x: string) => { setM(x); setTimeout(() => setM(y => (y === x ? null : y)), 3500); }; return () => { toastSet = null; }; }, []);
  return m ? <div className="toast" role="status">{m}</div> : null;
}

/** Ejecuta una acción mostrando el error en un aviso. */
export async function run(fn: () => Promise<unknown>, okMsg?: string) {
  try { await fn(); if (okMsg) toast(okMsg); return true; } catch (e) { toast((e as Error).message || 'No se pudo guardar'); return false; }
}

export function Confirm({ title, text, ok, onYes, onNo }: { title: string; text: string; ok: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="ov" style={{ alignItems: 'center' }}>
      <div className="modal" role="dialog"><h3>{title}</h3><p>{text}</p>
        <div className="row"><button className="btn ghost" style={{ flex: 1 }} onClick={onNo}>Cancelar</button><button className="btn r" style={{ flex: 1 }} onClick={onYes}>{ok}</button></div>
      </div>
    </div>
  );
}

export function HeatControl({ h }: { h: HeatRow }) {
  if (h.status === 'scheduled') return <button className="btn r" onClick={() => run(() => setHeatStatus(h.id, 'live'), 'Serie en marcha')}>Iniciar serie</button>;
  if (h.status === 'live') return <button className="btn" onClick={() => run(() => setHeatStatus(h.id, 'done'), 'Serie finalizada')}>Finalizar serie</button>;
  return <button className="btn ghost" onClick={() => run(() => setHeatStatus(h.id, 'live'))}>Reabrir serie</button>;
}
