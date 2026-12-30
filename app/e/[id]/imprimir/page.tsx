'use client';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useEvent, useSession } from '@/lib/hooks';
import { fmt2, hm, type EventView } from '@/lib/derive';
import { OUT_LABEL, formatCode, maxFor, rideLabels, type ResultRow } from '@/lib/scoring';
import { download, fileName, resultsCsv, ridersCsv, scoresCsv } from '@/lib/export';
import { EventHeader, EventTabs, Loading, toast } from '@/components/ui';
import { RANKING_TITLE, type Ranking } from '@/lib/official';
import { when } from '@/lib/registration';
import { Icon } from '@/components/icons';
import type { CategoryRow } from '@/lib/types';

const DOCS = { crono: 'Cronograma', series: 'Sorteo', hojas: 'Hojas de jueces', resultados: 'Resultados' } as const;
type Doc = keyof typeof DOCS;

export default function Print() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const { view: v, error } = useEvent(id);
  const [doc, setDoc] = useState<Doc>('resultados');
  const [cat, setCat] = useState('');
  if (!v) return <Loading error={error} />;
  const staff = v.roleOf(user?.id) !== null;
  const cats = v.categories().filter(c => !cat || c.id === cat);
  const save = (what: string, text: string) => { download(fileName(v.b.event.name, what), text); toast('Archivo descargado'); };
  return (
    <>
      <EventHeader v={v} error={error} title="Imprimir y exportar" back={`/e/${id}/gestion`} />
      <main className="wrap">
        <div className="noprint">
          <h2>Imprimir o guardar en PDF</h2>
          <div className="chips" style={{ marginTop: 12 }}>{(Object.keys(DOCS) as Doc[]).map(d => <button key={d} className={`chip${doc === d ? ' on' : ''}`} aria-pressed={doc === d} onClick={() => setDoc(d)}>{DOCS[d]}</button>)}</div>
          {doc !== 'crono' && <><label className="f" htmlFor="pc">Categoría</label>
            <select id="pc" value={cat} onChange={e => setCat(e.target.value)}><option value="">Todas</option>{v.categories().map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></>}
          <div className="bar"><button className="btn y" onClick={() => window.print()}>Imprimir o guardar en PDF</button></div>
          <div className="sec"><h2>Descargar para Excel</h2></div>
          <div className="group">
            {([['Resultados', 'Puesto y total de cada rider, también con la competición a medias', 'resultados', resultsCsv], ['Riders', 'Lista de inscritos por categoría', 'riders', ridersCsv],
              ...(staff ? [['Todas las notas', 'La nota de cada juez en cada ride', 'notas', scoresCsv]] : [])] as [string, string, string, (v: EventView) => string][]).map(([name, sub, file, make]) => (
              <button key={file} className="item" onClick={() => save(file, make(v))}><span className="av"><Icon n="download" /></span><span className="tx"><b>{name}</b><span className="sub">{sub}</span></span></button>
            ))}
          </div>
          <div className="sec"><h2>Vista previa</h2></div>
        </div>
        <article className="paper">
          {doc === 'crono' && <><Head v={v} title="Cronograma" /><Crono v={v} /></>}
          {doc === 'series' && cats.map(c => <section key={c.id} className="pg"><Head v={v} title={c.name} sub="Sorteo" /><Series v={v} c={c} /></section>)}
          {doc === 'hojas' && cats.flatMap(c => v.heats(c.id).map(h => <section key={h.id} className="pg"><Sheet v={v} c={c} hid={h.id} /></section>))}
          {doc === 'hojas' && !cats.some(c => v.heats(c.id).length) && <p>Genera antes el sorteo.</p>}
          {doc === 'resultados' && cats.flatMap(c => v.rankings.map(k => <section key={c.id + k} className="pg"><Head v={v} title={v.rankings.length > 1 ? `${c.name} · ${RANKING_TITLE[k]}` : c.name} sub={v.finished(c.id) ? 'Resultado final' : v.heats(c.id).length ? `Resultado provisional · ${when(new Date().toISOString())}` : 'Resultados'} /><Results v={v} c={c} k={k} /></section>))}
        </article>
      </main>
      <EventTabs v={v} active="gestion" />
    </>
  );
}

function Head({ v, title, sub }: { v: EventView; title: string; sub?: string }) {
  const e = v.b.event;
  return <header><p>{[e.name, e.starts_on && v.dayLabel(0), e.place].filter(Boolean).join(' · ')}</p><h2>{title}</h2>{sub && <p>{sub}</p>}</header>;
}

function Crono({ v }: { v: EventView }) {
  const blocks = v.agenda(), many = v.tracks.length > 1;
  return <>{[...new Set(blocks.map(b => b.day))].sort((a, b) => a - b).map(d => (
    <div key={d}><h3 className="cap">{v.dayLabel(d)}</h3>
      <table><thead><tr><th>Hora</th>{many && <th>Pista</th>}<th>Categoría</th><th>Serie</th><th>Riders</th></tr></thead>
        <tbody>{blocks.filter(b => b.day === d).sort((a, b) => a.start - b.start).flatMap(b => {
          const r = v.b.rounds.find(x => x.id === b.round), c = r && v.category(r.category_id);
          const lines = b.heats.length ? b.heats.map(x => { const h = v.b.heats.find(z => z.id === x.id)!; return { k: x.id, t: x.start, s: v.heatName(h), n: String(v.heatAthletes(h.id).length) }; })
            : [{ k: b.key, t: b.start, s: r ? `${r.name} (por sortear)` : `${b.min} min`, n: '' }];
          return lines.map(l => <tr key={l.k}><td>{hm(l.t)}</td>{many && <td>{v.trackName(b.track)}</td>}<td>{c?.name ?? b.title}</td><td>{l.s}</td><td>{l.n}</td></tr>);
        })}</tbody></table></div>
  ))}</>;
}

function Series({ v, c }: { v: EventView; c: CategoryRow }) {
  const hs = v.heats(c.id);
  if (!hs.length) return <p>Sin sorteo.</p>;
  const div = v.divisions(c.id).length > 0;
  return <>{hs.map(h => <div key={h.id} className="keep"><h3>{v.heatName(h)}</h3>
    <table><thead><tr><th className="n">Salida</th><th>Rider</th><th>Club</th>{div && <th>Subcategoría</th>}</tr></thead>
      <tbody>{v.heatAthletes(h.id).map((a, i) => <tr key={a}><td className="n">{i + 1}</td><td>{v.athleteName(a)}</td><td>{v.athlete(a)?.club}</td>{div && <td>{v.division(a)}</td>}</tr>)}</tbody></table></div>)}</>;
}

/** Hoja en blanco para puntuar a mano si falla internet. */
function Sheet({ v, c, hid }: { v: EventView; c: CategoryRow; hid: string }) {
  const h = v.b.heats.find(x => x.id === hid)!, f = v.heatFormat(h), labels = rideLabels(f), outs = v.outs(hid);
  const max = [f.runs && `run de 0 a ${maxFor(v.rules, f, 'R')}`, f.tricks && `truco de 0 a ${maxFor(v.rules, f, 'T')}`].filter(Boolean).join(', ');
  return <>
    <Head v={v} title={c.name} sub={`${v.heatName(h)} · ${formatCode(f)} · ${max}`} />
    <p className="judge">Juez: <span /></p>
    <table className="blank"><thead><tr><th className="n">Salida</th><th>Rider</th>{labels.map(l => <th key={l.i}>{l.label}</th>)}</tr></thead>
      <tbody>{v.heatAthletes(hid).map((a, i) => <tr key={a}><td className="n">{i + 1}</td><td>{v.b.event.hide_names ? `Rider ${i + 1}` : v.athleteName(a)}</td>{labels.map(l => <td key={l.i}>{outs[a] ? OUT_LABEL[outs[a]!] : ''}</td>)}</tr>)}</tbody></table>
  </>;
}

function Results({ v, c, k }: { v: EventView; c: CategoryRow; k: Ranking }) {
  const res = v.ranking(k, c.id), divs = v.divisions(c.id), rounds = v.rounds(c.id);
  if (!res.length) return <p>{k === 'oficial' && v.standing(c.id).length ? 'Ningún rider de esta categoría está en el ranking oficial.' : 'Sin resultados todavía.'}</p>;
  const table = (rows: ResultRow[]) => (
    <table><thead><tr><th className="n">Puesto</th><th>Rider</th><th>Club</th><th>Ronda</th><th className="n">Total</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.athleteId}><td className="n">{r.finalPosition || '–'}</td><td>{v.athleteName(r.athleteId)}{r.tied && ' (empate)'}</td><td>{v.athlete(r.athleteId)?.club}</td><td>{rounds[r.roundIdx]?.name}</td>
        <td className="n">{r.out ? OUT_LABEL[r.out] : r.hasScores ? fmt2(r.total) : '–'}</td></tr>)}</tbody></table>);
  if (!divs.length) return table(res);
  return <>{divs.filter(d => v.ranking(k, c.id, d).length).map(d => <div key={d ?? ''} className="keep"><h3>{d ?? 'Sin subcategoría'}</h3>{table(v.ranking(k, c.id, d))}</div>)}</>;
}
