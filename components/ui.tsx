'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useNow } from '@/lib/hooks';
import { EVENT_LABEL, HEAT_LABEL, fmt2, needText, type EventView } from '@/lib/derive';
import { OUT_LABEL, type OutStatus } from '@/lib/scoring';
import type { HeatRow, HeatStatus } from '@/lib/types';
import { setHeatStatus } from '@/lib/actions';
import { Icon, type IconName } from './icons';

export const Logo = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#141414" />
    <path d="M6 20c5 0 6-10 11-10 3 0 4 3 9 3" stroke="#ffd21f" strokeWidth="3.4" fill="none" strokeLinecap="round" />
    <circle cx="10" cy="24.5" r="2.2" fill="#ff3b2f" /><circle cx="21" cy="24.5" r="2.2" fill="#ff3b2f" />
  </svg>
);

/** Barra superior fija y, debajo, el título grande de la pantalla. */
export function Header({ title, sub, back, bar, meta, right }: { title?: React.ReactNode; sub?: React.ReactNode; back?: string; bar?: React.ReactNode; meta?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <>
      <header className="appbar"><div className="wrap">
        {back ? <Link href={back} className="ib" aria-label="Volver"><Icon n="back" /></Link> : <Link href="/" className="logo"><Logo />TrickFlow</Link>}
        <span className="bt">{bar}</span>
        {right}
      </div></header>
      {title && <div className="wrap big">
        {meta && <div className="bmeta">{meta}</div>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>}
    </>
  );
}

const CLS: Record<HeatStatus, string> = { live: 'live', done: 'done', scheduled: 'prog' };
export function Badge({ status, heat, text }: { status: HeatStatus; heat?: boolean; text?: string }) {
  return <span className={`st ${CLS[status]}`}>{status === 'live' && <span className="dot" />}{text ?? (heat ? HEAT_LABEL[status] : EVENT_LABEL[status])}</span>;
}

function Tabs({ items, label }: { items: { href: string; name: string; icon: IconName; on: boolean }[]; label: string }) {
  return (
    <nav className="tabs" aria-label={label}>
      <Link href="/" className="logo"><Logo />TrickFlow</Link>
      {items.map(t => <Link key={t.href} href={t.href} className={t.on ? 'on' : ''} aria-current={t.on ? 'page' : undefined}><span><Icon n={t.icon} /></span>{t.name}</Link>)}
    </nav>
  );
}

export function EventTabs({ id, active }: { id: string; active: '' | 'categorias' | 'juez' | 'gestion' }) {
  const t: [typeof active, string, IconName][] = [['', 'En vivo', 'live'], ['categorias', 'Categorías', 'list'], ['juez', 'Juez', 'judge'], ['gestion', 'Gestión', 'settings']];
  return <Tabs label="Evento" items={t.map(([k, name, icon]) => ({ href: `/e/${id}${k ? '/' + k : ''}`, name, icon, on: active === k }))} />;
}

export function MainTabs({ active }: { active: 'eventos' | 'rankings' | 'nuevo' | 'cuenta' }) {
  return <Tabs label="Principal" items={[
    { href: '/', name: 'Eventos', icon: 'calendar', on: active === 'eventos' },
    { href: '/rankings', name: 'Rankings', icon: 'trophy', on: active === 'rankings' },
    { href: '/nuevo', name: 'Nuevo', icon: 'plus', on: active === 'nuevo' },
    { href: '/cuenta', name: 'Cuenta', icon: 'user', on: active === 'cuenta' },
  ]} />;
}

function ShareButton({ v }: { v: EventView }) {
  const { id, name } = v.b.event;
  async function share() {
    const url = `${window.location.origin}/e/${id}`;
    try {
      if (navigator.share) await navigator.share({ title: name, url });
      else { await navigator.clipboard.writeText(url); toast('Enlace del evento copiado'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') toast('No se pudo compartir el enlace'); }
  }
  return <button className="ib" aria-label="Compartir evento" onClick={share}><Icon n="share" /></button>;
}

/** Cabecera de las pantallas de un evento: el nombre va en la barra y la pantalla en el título. */
export function EventHeader({ v, title, sub, back }: { v: EventView; title?: React.ReactNode; sub?: React.ReactNode; back?: string }) {
  return <Header title={title} sub={sub} bar={v.b.event.name} back={back ?? '/'} right={<ShareButton v={v} />} />;
}

export function EventHero({ v }: { v: EventView }) {
  const e = v.b.event, hs = v.b.heats;
  const d = e.starts_on ? new Date(e.starts_on + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const days = 1 + Math.max(0, ...v.plan().map(x => x.day));
  return (
    <section className="hero">
      <svg className="line" viewBox="0 0 270 170" fill="none" aria-hidden="true">
        <path d="M10 128c70 0 66-92 134-92 46 0 50 38 140 38" stroke="#ffd21f" strokeWidth="15" strokeLinecap="round" />
      </svg>
      <Badge {...v.stage()} />
      <h1>{e.name}</h1>
      <div className="facts">
        <span><Icon n="wheel" />{e.discipline}</span>
        {d && <span><Icon n="calendar" />{d}{days > 1 && ` · ${days} días`}</span>}
        {e.place && <span><Icon n="pin" />{e.place}</span>}
      </div>
      <div className="stats">
        <div><b>{v.b.categories.length}</b><span>Categorías</span></div>
        <div><b>{v.b.athletes.length}</b><span>Riders</span></div>
        <div><b>{hs.filter(h => h.status === 'done').length}/{hs.length}</b><span>Series hechas</span></div>
      </div>
    </section>
  );
}

export const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(x => x[0] ?? '').join('').toUpperCase() || '–';

export function Timer({ v, heat }: { v: EventView; heat: HeatRow }) {
  const now = useNow();
  if (heat.status !== 'live' || !heat.started_at) return null;
  const c = v.category(heat.category_id);
  const ms = Date.parse(heat.started_at) + (c?.heat_minutes ?? 10) * 60000 - now;
  const s = Math.abs(Math.round(ms / 1000));
  return <span className="timer" style={ms < 0 ? { color: 'var(--r)' } : undefined}>{ms < 0 ? '+' : ''}{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</span>;
}

export const Tie = () => <span className="tie">Empate</span>;
const OUT_TITLE: Record<OutStatus, string> = { dns: 'No salió', dnf: 'No terminó', dsq: 'Descalificado' };
export const Out = ({ s }: { s: OutStatus }) => <abbr className="out" title={OUT_TITLE[s]}>{OUT_LABEL[s]}</abbr>;

/** Total de un rider. Si empata con otro, la nota va resaltada. */
export const Total = ({ r }: { r: { out: OutStatus | null; hasScores: boolean; total: number; tied: boolean } }) =>
  r.out ? <Out s={r.out} /> : !r.hasScores ? <>–</> : r.tied ? <mark className="tv">{fmt2(r.total)}</mark> : <>{fmt2(r.total)}</>;

export function HeatRows({ v, heat }: { v: EventView; heat: HeatRow }) {
  const f = v.heatFormat(heat);
  return <>{v.heatRanking(heat).map(r => (
    <div key={r.athleteId} className={`hr${r.position === 1 && r.hasScores ? ' lead' : ''}`}>
      <span className="p">{r.hasScores && !r.out ? r.position : '–'}</span>
      <span>{v.athleteName(r.athleteId)}{r.tied && <Tie />}
        {r.hasScores && r.need && <span className="nd">{needText(r.need, f)}</span>}
      </span>
      <span className="t"><Total r={r} /></span>
    </div>
  ))}</>;
}

export function Loading({ error }: { error?: string | null }) {
  return (
    <>
      <Header back="/" bar={error ? 'TrickFlow' : undefined} />
      <main className="wrap" aria-busy={!error}>
        {error ? <div className="empty card" role="alert"><h3>No se pudo abrir</h3>{error}<br /><Link className="btn ghost" href="/">Ver eventos</Link></div>
          : <div className="list" role="status" aria-label="Cargando"><div className="sk" style={{ height: 190 }} />{[0, 1, 2].map(i => <div key={i} className="sk" style={{ height: 72 }} />)}</div>}
      </main>
    </>
  );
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
      <div className="modal" role="alertdialog" aria-modal="true" aria-label={title}><h3>{title}</h3><p>{text}</p>
        <div className="row"><button className="btn ghost" style={{ flex: 1 }} onClick={onNo}>Cancelar</button><button className="btn r" style={{ flex: 1 }} onClick={onYes}>{ok}</button></div>
      </div>
    </div>
  );
}

export function HeatControl({ h }: { h: HeatRow }) {
  if (h.status === 'scheduled') return <button className="btn r" onClick={() => run(() => setHeatStatus(h.id, 'live'), 'Serie en marcha')}><Icon n="play" />Iniciar serie</button>;
  if (h.status === 'live') return <button className="btn" onClick={() => run(() => setHeatStatus(h.id, 'done'), 'Serie finalizada')}><Icon n="stop" />Finalizar serie</button>;
  return <button className="btn ghost" onClick={() => run(() => setHeatStatus(h.id, 'live'))}>Reabrir serie</button>;
}
