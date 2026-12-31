'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { SAVED, useNow, useSession } from '@/lib/hooks';
import type { Notice } from '@/lib/notices';
import { EVENT_LABEL, HEAT_LABEL, fmt2, needText, type EventView } from '@/lib/derive';
import { OUT_LABEL, type OutStatus } from '@/lib/scoring';
import type { HeatRow, HeatStatus } from '@/lib/types';
import { setHeatStatus } from '@/lib/actions';
import { Icon, type IconName } from './icons';
import { flush } from '@/lib/sync';
import { NO_NET, pruneCopies } from '@/lib/device';
import { saveFor } from '@/lib/offline';
import { EventNotices, Notices, problem } from './notices';
export { Confirm } from './confirm';
import { ShareButton } from './share';

const MARK_T = 'M24.2 14.4L58.5 14.4L55.8 24.1L21.5 24.1zM34.7 24.1L45.2 24.1L38.1 49.6L27.5 49.6z';
const MARK_LINES = 'M17.6 28.5L30.3 28.5L29.2 32.5L16.5 32.5zM7.3 37.0L28.0 37.0L26.8 41.1L6.1 41.1zM14.6 45.6L25.6 45.6L24.4 49.6L13.4 49.6z';
/** T inclinada con rayas de velocidad. El mismo dibujo está en app/icon.svg y en los iconos PNG. */
export const Logo = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="15" fill="#17201c" />
    <path d={MARK_T} fill="#3fd68a" /><path d={MARK_LINES} fill="#9fb0a8" />
  </svg>
);

/** Barra superior fija y, debajo, los avisos y el título grande de la pantalla. alerts sustituye a notices cuando se calculan aparte. */
export function Header({ title, sub, back, bar, meta, right, notices, alerts }: { notices?: Notice[]; alerts?: React.ReactNode; title?: React.ReactNode; sub?: React.ReactNode; back?: string; bar?: React.ReactNode; meta?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <>
      <header className="appbar"><div className="wrap">
        {back ? <Link href={back} className="ib" aria-label="Volver"><Icon n="back" /></Link> : <Link href="/" className="logo"><Logo />TrickFlow</Link>}
        <span className="bt">{bar}</span>
        {right}
      </div></header>
      {alerts ?? <Notices items={notices} />}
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

interface TabItem { href: string; name: string; icon: IconName; on: boolean }
/** tools: accesos que solo caben en el menú lateral; en el móvil están dentro de Gestión. */
export function Tabs({ items, tools, label }: { items: TabItem[]; tools?: TabItem[]; label: string }) {
  const link = (t: TabItem, cls = '') => <Link key={t.href} href={t.href} className={`${cls}${t.on ? ' on' : ''}`} aria-current={t.on ? 'page' : undefined}><span><Icon n={t.icon} /></span>{t.name}</Link>;
  return (
    <nav className="tabs" aria-label={label}>
      <Link href="/" className="logo"><Logo />TrickFlow</Link>
      {items.map(t => link(t))}
      {tools && <><span className="tl">Herramientas</span>{tools.map(t => link(t, 'xt'))}</>}
    </nav>
  );
}

export function EventTabs({ v, active }: { v: EventView; active: '' | 'categorias' | 'juez' | 'gestion' }) {
  const { user } = useSession();
  const path = usePathname(), base = `/e/${v.b.event.id}`;
  const t: [typeof active, string, IconName][] = [['', 'En vivo', 'live'], ['categorias', 'Categorías', 'list'], ['juez', 'Juez', 'judge'], ['gestion', 'Gestión', 'settings']];
  const tools: [string, string, IconName][] = [...(v.roleOf(user?.id) === 'director' ? [['inscripciones', 'Inscripciones', 'user'] as [string, string, IconName]] : []),
    ['cronograma', 'Cronograma', 'clock'], ['pizarra', 'Pizarra', 'screen'], ['imprimir', 'Imprimir y exportar', 'download']];
  return <Tabs label="Evento" items={t.map(([k, name, icon]) => ({ href: `${base}${k ? '/' + k : ''}`, name, icon, on: active === k }))}
    tools={tools.map(([k, name, icon]) => ({ href: `${base}/${k}`, name, icon, on: path === `${base}/${k}` }))} />;
}

export type MainTab = 'panel' | 'eventos' | 'rankings' | 'riders' | 'recursos' | 'cuenta';
/** Menú principal. Quien no ha entrado solo ve lo público. */
export function MainTabs({ active }: { active: MainTab }) {
  const { user, ready } = useSession();
  const guest = ready && !user;
  const all: [MainTab, string, string, IconName][] = guest
    ? [['panel', '/', 'Inicio', 'home'], ['eventos', '/eventos', 'Eventos', 'calendar'], ['rankings', '/rankings', 'Ligas', 'trophy'], ['recursos', '/recursos', 'Recursos', 'book'], ['cuenta', '/cuenta', 'Cuenta', 'user']]
    : [['panel', '/', 'Panel', 'home'], ['eventos', '/eventos', 'Eventos', 'calendar'], ['rankings', '/rankings', 'Ligas', 'trophy'], ['riders', '/riders', 'Riders', 'riders'], ['recursos', '/recursos', 'Recursos', 'book'], ['cuenta', '/cuenta', 'Cuenta', 'user']];
  return <Tabs label="Principal" items={all.map(([k, href, name, icon]) => ({ href, name, icon, on: active === k }))} />;
}

/** En un evento no está el menú principal: aquí se llega a las guías. A cada juez, a la suya. */
function HelpLink({ v }: { v: EventView }) {
  const role = v.roleOf(useSession().user?.id);
  return <Link className="ib" aria-label="Guías de uso" href={`/recursos${role === 'judge' ? '/juez' : role === 'head_judge' ? '/juez-principal' : ''}`}><Icon n="book" /></Link>;
}

/** Cabecera de las pantallas de un evento: el nombre va en la barra y la pantalla en el título. */
export function EventHeader({ v, title, sub, back, error }: { v: EventView; error?: string | null; title?: React.ReactNode; sub?: React.ReactNode; back?: string }) {
  return <Header title={title} sub={sub} bar={v.b.event.name} back={back ?? '/'} right={<><HelpLink v={v} /><ShareButton v={v} /></>} alerts={<EventNotices v={v} error={error} />} />;
}

/** Rayas de velocidad del logo, como fondo de las portadas. */
export const Speed = () => (
  <svg className="line" viewBox="0 0 300 200" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
    <path d="M130 0H300V34H120.500zM196 58H300V92H186.500zM88 116H300V150H78.500zM170 174H300V200H162.700z" fill="#3fd68a" opacity=".13" />
  </svg>
);

export function EventHero({ v }: { v: EventView }) {
  const e = v.b.event, hs = v.b.heats;
  const d = e.starts_on ? new Date(e.starts_on + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const days = 1 + Math.max(0, ...v.plan().map(x => x.day));
  return (
    <section className="hero">
      <Speed />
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
        {!v.imported && <div><b>{hs.filter(h => h.status === 'done').length}/{hs.length}</b><span>Series hechas</span></div>}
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

/** home: pantallas del menú principal, sin flecha de volver. */
export function Loading({ error, home }: { error?: string | null; home?: boolean }) {
  return (
    <>
      <Header back={home ? undefined : '/'} bar={error && !home ? 'TrickFlow' : undefined} notices={error ? [problem(`no se ha podido abrir. ${error}`)] : undefined} />
      <main className="wrap" aria-busy={!error}>
        {error ? <div className="empty card" role="alert"><h3>No se pudo abrir</h3><Link className="btn ghost" href="/">Volver al inicio</Link></div>
          : <div className="list" role="status" aria-label="Cargando"><div className="sk" style={{ height: 190 }} />{[0, 1, 2].map(i => <div key={i} className="sk" style={{ height: 72 }} />)}</div>}
      </main>
    </>
  );
}

let toastSet: ((m: string, bad: boolean) => void) | null = null;
/** Mensaje breve arriba. bad: algo ha fallado; se queda más tiempo. */
export function toast(m: string, bad = false) { toastSet?.(m, bad); }
export function Toaster() {
  const [m, setM] = useState<{ text: string; bad: boolean } | null>(null);
  useEffect(() => { toastSet = (text, bad) => { const x = { text, bad }; setM(x); setTimeout(() => setM(y => (y === x ? null : y)), bad ? 7000 : 3500); }; return () => { toastSet = null; }; }, []);
  return m ? <div className="toast" role={m.bad ? 'alert' : 'status'}><Icon n={m.bad ? 'alert' : 'check'} /><span>{m.bad && <b>Problema: </b>}{m.text}</span></div> : null;
}

/** Envía las notas que quedaron en el móvil, en cualquier pantalla: al abrir la app, al volver a ella y al recuperar la conexión. */
export function Outbox() {
  useEffect(() => {
    const go = () => { if (document.visibilityState === 'visible') flush(); };
    go();
    window.addEventListener('online', go); document.addEventListener('visibilitychange', go);
    return () => { window.removeEventListener('online', go); document.removeEventListener('visibilitychange', go); };
  }, []);
  return null;
}

/** Guarda en el dispositivo lo necesario para abrir la app sin conexión. Solo con cuenta: el público no lo necesita. */
export function Offline() {
  const { user } = useSession(), path = usePathname(), on = !!user;
  useEffect(() => { if (on) pruneCopies(); }, [on]);
  useEffect(() => { if (on) saveFor(path); }, [on, path]);
  return null;
}

/** Ejecuta una acción mostrando el error en un aviso. */
export async function run(fn: () => Promise<unknown>, okMsg?: string) {
  try { await fn(); if (okMsg) toast(okMsg); window.dispatchEvent(new Event(SAVED)); return true; } catch (e) { const m = (e as Error).message; toast(NO_NET.test(m) ? 'No hay conexión y no se ha guardado. Vuelve a intentarlo.' : m || 'No se pudo guardar', true); return false; }
}

export function HeatControl({ h }: { h: HeatRow }) {
  if (h.status === 'scheduled') return <button className="btn r" onClick={() => run(() => setHeatStatus(h.id, 'live'), 'Serie en marcha')}><Icon n="play" />Iniciar serie</button>;
  if (h.status === 'live') return <button className="btn" onClick={() => run(() => setHeatStatus(h.id, 'done'), 'Serie finalizada')}><Icon n="stop" />Finalizar serie</button>;
  return <button className="btn ghost" onClick={() => run(() => setHeatStatus(h.id, 'live'))}>Reabrir serie</button>;
}
