'use client';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { fmt2, type EventView } from '@/lib/derive';
import { PRESETS, rankSubset, tieSolved, type PresetKey } from '@/lib/scoring';
import {
  addAthletes, clearDraw, deleteCategory, drawFirstRound, drawNextRound, removeAthlete, reorderAthletes, saveCategory, updateAthlete, type CategoryDraft, type RoundFormat,
} from '@/lib/actions';
import { Badge, Confirm, EventTabs, Header, HeatRows, Loading, Tie, Total, run } from '@/components/ui';
import { Icon } from '@/components/icons';
import type { CategoryRow } from '@/lib/types';

type Tab = 'sorteo' | 'riders' | 'ronda' | 'resultado' | 'formato';
const TABS: [Tab, string][] = [['sorteo', 'Sorteo'], ['riders', 'Riders'], ['ronda', 'Tabla de ronda'], ['resultado', 'Resultado'], ['formato', 'Formato']];

function CategoryPage() {
  const { id, cid } = useParams<{ id: string; cid: string }>();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'sorteo');
  const strip = useRef<HTMLDivElement>(null);
  const { user } = useSession();
  const { view: v, error } = useEvent(id);
  const loaded = !!v;
  // Deja a la vista la pestaña elegida cuando no caben todas
  useEffect(() => {
    const s = strip.current, on = s?.querySelector<HTMLElement>('.on');
    if (s && on) s.scrollLeft = on.offsetLeft - (s.clientWidth - on.offsetWidth) / 2;
  }, [tab, loaded]);
  if (!v) return <Loading error={error} />;
  const c = v.category(cid);
  if (!c) return <Loading error="Categoría no encontrada" />;
  const isDir = v.roleOf(user?.id) === 'director';
  const tabs = TABS.filter(([k]) => isDir || k !== 'formato');
  return (
    <>
      <Header title={c.name} bar={v.b.event.name} sub={`${PRESETS[c.preset]?.name} · ${v.formatText(c.id)}`} back={`/e/${id}/categorias`} />
      <main className="wrap">
        <div className="subtabs" ref={strip}>{tabs.map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>
        {tab === 'sorteo' && <Draw v={v} c={c} isDir={isDir} />}
        {tab === 'riders' && <Riders v={v} c={c} isDir={isDir} />}
        {tab === 'ronda' && <RoundTable v={v} c={c} />}
        {tab === 'resultado' && <Result v={v} c={c} />}
        {tab === 'formato' && isDir && <FormatForm v={v} c={c} />}
      </main>
      <EventTabs id={id} active="categorias" />
    </>
  );
}

function Draw({ v, c, isDir }: { v: EventView; c: CategoryRow; isDir: boolean }) {
  const [ask, setAsk] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const hs = v.heats(c.id), rounds = v.rounds(c.id), aths = v.athletes(c.id);
  const id = v.b.event.id;
  if (!hs.length) return (
    <div className="empty card"><Icon n="list" /><h3>Sin sorteo</h3>
      {aths.length ? `${aths.length} riders apuntados. Se reparten en series de hasta ${rounds[0]?.heat_size} para la ${rounds[0]?.name}.` : 'Primero apunta riders en la pestaña Riders.'}
      {isDir && <div className="bar" style={{ justifyContent: 'center', marginBottom: 0 }}>
        <button className="btn y" disabled={!aths.length} onClick={() => run(() => drawFirstRound(v, c, false), 'Sorteo generado')}>Generar sorteo (orden de inscripción)</button>
        <button className="btn ghost" disabled={!aths.length} onClick={() => run(() => drawFirstRound(v, c, true), 'Sorteo generado')}>Sorteo aleatorio</button>
      </div>}
    </div>
  );
  const maxR = Math.max(...hs.map(h => v.roundIdx(h)));
  const roundDone = hs.filter(h => v.roundIdx(h) === maxR).every(h => h.status === 'done');
  const next = rounds[maxR + 1];
  const direct = next ? v.entering(c.id, next.idx).length : 0;
  const heatIds = new Set(hs.map(h => h.id));
  const cut = isDir && next && roundDone ? v.cutLine(c.id, maxR, rounds[maxR].advance || 1) : null;
  const picked = chosen.filter(a => cut?.tied.includes(a));
  const tieOpen = !!cut && !tieSolved(cut, picked);
  const tiedTotal = cut?.tied.length ? v.roundRanking(c.id, maxR).find(r => r.athleteId === cut.tied[0])?.total : null;
  // Tocar a un rider lo elige; si ya no quedan plazas, sustituye al primero elegido. Con todos clasificados, empieza de nuevo.
  const pick = (a: string) => {
    if (!cut) return;
    if (picked.length === cut.tied.length) setChosen([a]);
    else setChosen(picked.includes(a) ? picked.filter(x => x !== a) : [...picked, a].slice(-cut.places));
  };
  const untouched = hs.every(h => h.status === 'scheduled') && !v.b.scores.some(s => heatIds.has(s.heat_id));
  return (
    <>
      {isDir && (next || untouched) && <div className="bar">
        {next && <button className="btn y" disabled={!roundDone || tieOpen} onClick={() => run(() => drawNextRound(v, c, picked), `${next.name} generada`)}>Generar {next.name} (pasan {cut?.tied.length && !tieOpen ? cut.sure.length + picked.length : rounds[maxR].advance}{direct > 0 && ` y ${direct} directo${direct > 1 ? 's' : ''}`})</button>}
        {untouched && <button className="btn ghost" onClick={() => setAsk(true)}>Rehacer sorteo</button>}
      </div>}
      {cut && cut.tied.length > 0 && <div className="card" style={{ marginBottom: 12 }}>
        <h3>Empate en el corte</h3>
        <p className="sub" style={{ marginTop: 6 }}>{cut.tied.length} riders empatan y {cut.places === 1 ? 'queda 1 plaza. Elige a uno' : `quedan ${cut.places} plazas. Elige a ${cut.places}`} o clasifica a todos los empatados.</p>
        <div className="chips">
          {cut.tied.map(a => <button key={a} className={`chip${picked.includes(a) ? ' on' : ''}`} aria-pressed={picked.includes(a)} onClick={() => pick(a)}>{v.athleteName(a)}<mark className="tv">{fmt2(tiedTotal)}</mark></button>)}
          <button className="btn ghost full" aria-pressed={picked.length === cut.tied.length} onClick={() => setChosen(cut.tied)}>{cut.tied.length === 2 ? 'Clasificar a ambos' : `Clasificar a los ${cut.tied.length}`}</button>
        </div>
      </div>}
      {next && !roundDone && <p className="sub">Cuando terminen todas las series de {rounds[maxR].name} se podrá generar la {next.name} con los clasificados.</p>}
      <div className="rounds">{rounds.map(r => {
        const rh = hs.filter(h => h.round_id === r.id);
        return (
          <div key={r.id}>
            <div className="sec" style={{ marginTop: 6 }}><h3>{r.name}</h3><span className="sub">{rh.length ? `${rh.length} serie${rh.length > 1 ? 's' : ''}` : 'pendiente'}{r.idx < rounds.length - 1 ? ` · pasan ${r.advance}` : ''}</span></div>
            <div className="list">{rh.length ? rh.map(h => (
              <Link key={h.id} className={`heat${h.status === 'live' ? ' live' : ''}`} href={`/e/${id}/s/${h.id}`}>
                <div className="hh"><b>{v.heatName(h)}</b><Badge status={h.status} heat /></div>
                <HeatRows v={v} heat={h} />
                <div className="more">Ver hoja de la serie<Icon n="next" /></div>
              </Link>
            )) : <div className="card sub">Se genera con los clasificados de la ronda anterior.</div>}</div>
          </div>
        );
      })}</div>
      {ask && <Confirm title="¿Rehacer el sorteo?" text="Se borran las series generadas y puedes sortear de nuevo." ok="Rehacer" onNo={() => setAsk(false)} onYes={() => { setAsk(false); run(() => clearDraw(c.id)); }} />}
    </>
  );
}

function Riders({ v, c, isDir }: { v: EventView; c: CategoryRow; isDir: boolean }) {
  const [name, setName] = useState(''), [club, setClub] = useState(''), [bulk, setBulk] = useState(''), [div, setDiv] = useState('');
  const [del, setDel] = useState<string | null>(null);
  const [ed, setEd] = useState<{ id: string; name: string; club: string; division: string; entry_round: number } | null>(null);
  const as = v.athletes(c.id);
  const locked = v.heats(c.id).length > 0;
  const rounds = v.rounds(c.id);
  const known = v.divisions(c.id).filter((d): d is string => !!d);
  async function addOne(e?: React.FormEvent) {
    e?.preventDefault();
    if (!name.trim()) return;
    if (await run(() => addAthletes(v, c, [{ name: name.trim(), club: club.trim() }], div.trim()))) { setName(''); setClub(''); }
  }
  async function addBulk() {
    const list = bulk.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [n, ...cl] = l.split(','); return { name: n.trim(), club: cl.join(',').trim() }; });
    if (list.length && await run(() => addAthletes(v, c, list, div.trim()), `${list.length} riders añadidos`)) setBulk('');
  }
  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!ed?.name.trim()) return;
    if (await run(() => updateAthlete(ed.id, { name: ed.name.trim(), club: ed.club.trim() || null, division: ed.division.trim() || null, entry_round: ed.entry_round }), 'Rider guardado')) setEd(null);
  }
  return (
    <>
      <datalist id="divs">{known.map(d => <option key={d} value={d} />)}</datalist>
      {isDir && <form className="card" onSubmit={addOne}>
        <label className="f" htmlFor="an">Añadir rider</label>
        <div className="cols wide">
          <input id="an" type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Nombre y apellidos" />
          <input type="text" aria-label="Club o ciudad" value={club} onChange={e => setClub(e.target.value)} placeholder="Club o ciudad (opcional)" />
          <input type="text" aria-label="Subcategoría" list="divs" value={div} onChange={e => setDiv(e.target.value)} placeholder="Subcategoría (opcional)" />
        </div>
        <p className="hint" style={{ margin: '8px 0 0' }}>Si varias categorías compiten juntas, apúntalas aquí y pon en Subcategoría la de cada rider. Comparten sorteo y rondas, y cada una tiene su resultado.</p>
        <button className="btn y full" style={{ marginTop: 10 }} type="submit">Añadir</button>
        <details style={{ marginTop: 12 }}><summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 44, display: 'flex', alignItems: 'center', gap: 8 }}><Icon n="plus" />Pegar una lista de riders</summary>
          <p className="hint" style={{ marginTop: 6 }}>Uno por línea. Lo que vaya detrás de una coma se guarda como club. {div.trim() && `Todos entran en ${div.trim()}.`}</p>
          <textarea aria-label="Lista de riders" value={bulk} onChange={e => setBulk(e.target.value)} placeholder={'Lucía Ferrer, Valencia\nPablo Ruiz, Alicante'} />
          <button type="button" className="btn ghost full" style={{ marginTop: 8 }} onClick={addBulk}>Añadir lista</button>
        </details>
      </form>}
      {isDir && locked && <div className="note">El sorteo ya está hecho. Para que un rider nuevo compita, abre su serie, pulsa «Cambiar riders» y añádelo.</div>}
      <div className="sec"><h3>{as.length} riders</h3>{isDir && as.length > 1 && !locked && <button className="btn ghost sm" onClick={() => run(() => reorderAthletes(as.map(a => [Math.random(), a.id] as const).sort((x, y) => x[0] - y[0]).map(x => x[1])))}>Mezclar orden</button>}</div>
      {isDir && !locked && as.length > 1 && <p className="sub">Los primeros de la lista son los cabezas de serie: el sorteo los reparte entre las series y salen los últimos.</p>}
      <div className="group">{as.map((a, i) => ed?.id === a.id ? (
        <form key={a.id} className="pe" style={{ paddingTop: 14 }} onSubmit={saveEdit}>
          <div className="cols wide">
            <input type="text" aria-label="Nombre" value={ed.name} onChange={e => setEd({ ...ed, name: e.target.value })} />
            <input type="text" aria-label="Club" placeholder="Club o ciudad" value={ed.club} onChange={e => setEd({ ...ed, club: e.target.value })} />
            <input type="text" aria-label="Subcategoría del rider" list="divs" placeholder="Subcategoría" value={ed.division} onChange={e => setEd({ ...ed, division: e.target.value })} />
            {rounds.length > 1 && <select aria-label="Ronda en la que entra" value={ed.entry_round} onChange={e => setEd({ ...ed, entry_round: Number(e.target.value) })}>
              {rounds.map(r => <option key={r.id} value={r.idx}>{r.idx ? `Entra directo en ${r.name}` : `Entra en ${r.name}`}</option>)}</select>}
          </div>
          <div className="bar" style={{ marginBottom: 0 }}><button className="btn y" type="submit">Guardar</button><button className="btn ghost" type="button" onClick={() => setEd(null)}>Cancelar</button></div>
        </form>
      ) : (
        <div key={a.id} className="item"><span className="av">{i + 1}</span><span className="tx"><b>{a.name}</b>{(a.club || a.division || a.entry_round > 0) && <span className="sub">{[a.club, a.division, a.entry_round > 0 && rounds.length > 1 && `Directo a ${rounds[Math.min(a.entry_round, rounds.length - 1)].name}`].filter(Boolean).join(' · ')}</span>}</span>
          {isDir && !locked && as.length > 1 && <button className="x" aria-label={`Subir ${a.name}`} disabled={!i} onClick={() => { const n = as.map(x => x.id); [n[i - 1], n[i]] = [n[i], n[i - 1]]; run(() => reorderAthletes(n)); }}><Icon n="up" /></button>}
          {isDir && <><button className="lnk" aria-label={`Editar ${a.name}`} onClick={() => setEd({ id: a.id, name: a.name, club: a.club ?? '', division: a.division ?? '', entry_round: Math.min(a.entry_round ?? 0, rounds.length - 1) })}>Editar</button>
            <button className="x" aria-label={`Quitar ${a.name}`} onClick={() => setDel(a.id)}><Icon n="close" /></button></>}</div>
      ))}</div>
      {del && <Confirm title={`¿Quitar a ${v.athleteName(del)}?`} text="Se borran también sus notas." ok="Quitar" onNo={() => setDel(null)} onYes={() => { const x = del; setDel(null); run(() => removeAthlete(x)); }} />}
    </>
  );
}

function RoundTable({ v, c }: { v: EventView; c: CategoryRow }) {
  const rounds = v.rounds(c.id);
  if (!v.heats(c.id).length) return <div className="empty card"><Icon n="list" />Aún no hay series.</div>;
  return <>{rounds.map(r => {
    const rows = v.roundRanking(c.id, r.idx);
    if (!rows.length) return null;
    const adv = r.idx < rounds.length - 1 ? r.advance : 0;
    // Con la ronda siguiente ya generada, clasifican los que están en ella; si no, los que marca el corte
    const next = v.heats(c.id).filter(h => v.roundIdx(h) === r.idx + 1).flatMap(h => v.heatAthletes(h.id));
    const cut: { sure: string[]; tied: string[] } = next.length ? { sure: next, tied: [] } : adv > 0 ? v.cutLine(c.id, r.idx, adv) : { sure: [], tied: [] };
    return (
      <div key={r.id}>
        <div className="sec"><h3>{r.name}</h3>{adv > 0 && <span className="sub">Pasan los {adv} primeros de la ronda</span>}</div>
        <div className="group">{rows.map(x => (
          <div key={x.athleteId} className={`rk${adv === 0 && x.hasScores ? ` p${x.roundPosition}` : ''}`}><div className="pos">{x.hasScores && !x.out ? x.roundPosition : '–'}</div>
            <div><b>{v.athleteName(x.athleteId)}</b>{x.tied && <Tie />}<div className="sub">{v.heatName(v.b.heats.find(h => h.id === x.heatId)!)}{cut.sure.includes(x.athleteId) && <> · <b className="ok">Clasifica</b></>}{cut.tied.includes(x.athleteId) && <> · <b>Empate en el corte</b></>}</div></div>
            <div className="tot"><Total r={x} /></div></div>
        ))}</div>
      </div>
    );
  })}</>;
}

function Result({ v, c }: { v: EventView; c: CategoryRow }) {
  const res = v.result(c.id);
  if (!res.length) return <div className="empty card"><Icon n="trophy" />Los resultados aparecen en cuanto haya notas.</div>;
  const rounds = v.rounds(c.id);
  const fin = v.finished(c.id);
  const divs = v.divisions(c.id);
  const list = (rows: typeof res) => (
    <div className="group">{rows.map(r => {
      const a = v.athlete(r.athleteId);
      return (
        <div key={r.athleteId} className={`rk${r.hasScores ? ` p${r.finalPosition}` : ''}`}><div className="pos">{(r.hasScores && r.finalPosition) || '–'}</div>
          <div>{a?.rider_id ? <Link className="rl" href={`/r/${a.rider_id}`}><b>{a.name}</b></Link> : <b>{a?.name}</b>}{r.tied && <Tie />}<div className="sub">{[a?.club, rounds[r.roundIdx]?.name].filter(Boolean).join(' · ')}</div></div>
          <div className="tot"><Total r={r} /></div></div>
      );
    })}</div>
  );
  return (
    <>
      <p className="sub">{fin ? v.b.event.results_at ? 'Resultado oficial publicado.' : 'Resultado final.' : 'Resultado provisional: la competición sigue en curso.'} Se ordena por la ronda más avanzada que alcanzó cada rider y después por nota.</p>
      {divs.length ? <>
        {divs.map(d => <section key={d ?? ''}><div className="sec"><h3>{d ?? 'Sin subcategoría'}</h3></div>{list(rankSubset(res.filter(r => v.division(r.athleteId) === d)))}</section>)}
        <div className="sec"><h3>Todos juntos</h3></div>
      </> : null}
      {list(res)}
    </>
  );
}

function FormatForm({ v, c }: { v: EventView; c: CategoryRow }) {
  const router = useRouter();
  const init = (): CategoryDraft => ({
    name: c.name, preset: c.preset, runs: c.runs, tricks: c.tricks, count_runs: c.count_runs, count_tricks: c.count_tricks, heat_minutes: c.heat_minutes, run_seconds: c.run_seconds,
    max_run: c.max_run == null ? null : Number(c.max_run), max_trick: c.max_trick == null ? null : Number(c.max_trick),
    rounds: v.rounds(c.id).map(r => ({
      id: r.id, name: r.name, heat_size: r.heat_size, advance: r.advance,
      format: r.runs == null ? null : { runs: r.runs, tricks: r.tricks!, count_runs: r.count_runs!, count_tricks: r.count_tricks! },
    })),
  });
  const [d, setD] = useState<CategoryDraft>(init);
  const [ask, setAsk] = useState(false);
  useEffect(() => { setD(init()); /* recarga si cambia la categoría */ }, [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const num = (k: keyof CategoryDraft) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: Number(e.target.value) });
  const setRound = (i: number, k: 'name' | 'heat_size' | 'advance', val: string) =>
    setD({ ...d, rounds: d.rounds.map((r, j) => j === i ? { ...r, [k]: k === 'name' ? val : Number(val) } : r) });
  const setFormat = (i: number, format: RoundFormat | null) => setD({ ...d, rounds: d.rounds.map((r, j) => j === i ? { ...r, format } : r) });
  const evMax = Number(v.b.event.max_score);
  const setMax = (k: 'max_run' | 'max_trick') => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value ? Number(e.target.value) : null });
  const locked = v.heats(c.id).length > 0;
  async function save() {
    if (!d.name.trim()) return run(async () => { throw new Error('Ponle nombre a la categoría.'); });
    const clamp = <T extends RoundFormat>(f: T): T => ({ ...f, count_runs: Math.min(f.count_runs, f.runs), count_tricks: Math.min(f.count_tricks, f.tricks) });
    const cat = clamp(d), rounds = d.rounds.map(r => ({ ...r, format: r.format && clamp(r.format) }));
    const bad = [cat, ...rounds.map(r => r.format)].some(f => f && f.count_runs + f.count_tricks < 1);
    if (bad) return run(async () => { throw new Error('Revisa el formato: tiene que contar al menos una nota.'); });
    await run(() => saveCategory(v, c, { ...cat, name: d.name.trim(), rounds }), 'Categoría guardada');
  }
  return (
    <>
      {locked && <div className="note">Ya hay sorteo. Cambiar el formato recalcula todas las notas; cambiar rondas solo afecta a las que aún no se han generado.</div>}
      <div className="card">
      <label className="f" htmlFor="cn">Nombre de la categoría</label>
      <input id="cn" type="text" value={d.name} onChange={e => setD({ ...d, name: e.target.value })} placeholder="Ej. Absoluta masculino" />
      <label className="f">Formato de puntuación</label>
      <div className="chips">{(Object.keys(PRESETS) as PresetKey[]).map(k => (
        <button key={k} className={`chip${d.preset === k ? ' on' : ''}`} onClick={() => { const p = PRESETS[k]; setD({ ...d, preset: k, runs: p.runs, tricks: p.tricks, count_runs: p.countRuns, count_tricks: p.countTricks }); }}>{PRESETS[k].name}</button>
      ))}</div>
      <div className="cols" style={{ marginTop: 12 }}>
        <div><label htmlFor="r">Runs</label><input id="r" type="number" min={0} max={10} value={d.runs} onChange={num('runs')} /></div>
        <div><label htmlFor="cr">Runs que cuentan</label><input id="cr" type="number" min={0} max={10} value={d.count_runs} onChange={num('count_runs')} /></div>
        <div><label htmlFor="t">Trucos</label><input id="t" type="number" min={0} max={10} value={d.tricks} onChange={num('tricks')} /></div>
        <div><label htmlFor="ct">Trucos que cuentan</label><input id="ct" type="number" min={0} max={10} value={d.count_tricks} onChange={num('count_tricks')} /></div>
        <div><label htmlFor="hm">Duración serie (min)</label><input id="hm" type="number" min={1} max={120} value={d.heat_minutes} onChange={num('heat_minutes')} /></div>
        <div><label htmlFor="rs">Duración run (segundos)</label><input id="rs" type="number" min={5} max={600} value={d.run_seconds ?? ''} placeholder="Sin límite" onChange={e => setD({ ...d, run_seconds: e.target.value ? Number(e.target.value) : null })} /></div>
      </div>
      <label className="f">Nota máxima</label>
      <p className="hint">Vacío, la del evento ({evMax}). Úsalo si las runs y los trucos se puntúan sobre escalas distintas.</p>
      <div className="cols">
        <div><label htmlFor="mr">De una run</label><input id="mr" type="number" min={1} value={d.max_run ?? ''} placeholder={String(evMax)} onChange={setMax('max_run')} /></div>
        <div><label htmlFor="mt">De un truco</label><input id="mt" type="number" min={1} value={d.max_trick ?? ''} placeholder={String(evMax)} onChange={setMax('max_trick')} /></div>
      </div>
      </div>
      <div className="sec"><h2>Rondas</h2></div>
      <div className="card">
      <p className="hint">De la primera a la final. «Pasan» es cuántos riders clasifican a la siguiente ronda según la tabla de la ronda.</p>
      {d.rounds.map((r, i) => (
        <div key={i} className="rnd">
          <div className="row" style={{ justifyContent: 'space-between' }}><b>Ronda {i + 1}</b>{d.rounds.length > 1 && <button className="x" aria-label="Quitar ronda" onClick={() => setD({ ...d, rounds: d.rounds.filter((_, j) => j !== i) })}><Icon n="close" /></button>}</div>
          <div className="cols">
            <div><label>Nombre</label><input type="text" aria-label={`Nombre de la ronda ${i + 1}`} value={r.name} onChange={e => setRound(i, 'name', e.target.value)} /></div>
            <div><label>Riders por serie</label><input type="number" aria-label={`Riders por serie, ronda ${i + 1}`} min={1} max={60} value={r.heat_size} onChange={e => setRound(i, 'heat_size', e.target.value)} /></div>
            {i < d.rounds.length - 1 && <div><label>Pasan</label><input type="number" aria-label={`Pasan de la ronda ${i + 1}`} min={1} max={99} value={r.advance} onChange={e => setRound(i, 'advance', e.target.value)} /></div>}
          </div>
          <label className="toggle">Formato distinto en esta ronda<input type="checkbox" checked={!!r.format} onChange={e => setFormat(i, e.target.checked ? { runs: d.runs, tricks: d.tricks, count_runs: d.count_runs, count_tricks: d.count_tricks } : null)} /></label>
          {r.format && <div className="cols">{([['runs', 'Runs'], ['count_runs', 'Runs que cuentan'], ['tricks', 'Trucos'], ['count_tricks', 'Trucos que cuentan']] as const).map(([k, label]) => (
            <div key={k}><label htmlFor={`${k}${i}`}>{label}</label><input id={`${k}${i}`} type="number" min={0} max={10} value={r.format![k]} onChange={e => setFormat(i, { ...r.format!, [k]: Number(e.target.value) })} /></div>
          ))}</div>}
        </div>
      ))}
      <button className="btn ghost full" onClick={() => setD({ ...d, rounds: [{ name: d.rounds.length === 1 ? 'Semifinal' : 'Clasificatoria', heat_size: 8, advance: 8, format: null }, ...d.rounds] })}><Icon n="plus" />Añadir ronda previa</button>
      </div>
      <div style={{ marginTop: 20 }}><button className="btn y full" onClick={save}>Guardar categoría</button></div>
      <button className="btn danger full" style={{ marginTop: 10 }} onClick={() => setAsk(true)}>Eliminar categoría</button>
      {ask && <Confirm title="¿Eliminar la categoría?" text="Se borran sus riders, series y notas." ok="Eliminar" onNo={() => setAsk(false)}
        onYes={async () => { setAsk(false); if (await run(() => deleteCategory(c.id))) router.push(`/e/${c.event_id}/categorias`); }} />}
    </>
  );
}

export default function Page() { return <Suspense><CategoryPage /></Suspense>; }
