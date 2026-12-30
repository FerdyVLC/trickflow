'use client';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEvent } from '@/lib/hooks';
import type { EventView } from '@/lib/derive';
import { ENTRY_LABEL, ageOn, ageText, fitsAge, refDate, regState, when } from '@/lib/registration';
import { asksSpanishId, cancelRegistration, registerRider, registrationStatus, type RegistrationDraft } from '@/lib/actions';
import { Confirm, EventHeader, EventTabs, Loading, run, toast } from '@/components/ui';
import { Icon } from '@/components/icons';
import type { RegistrationStatus } from '@/lib/types';

/** Formulario público. Con ?c=código enseña esa inscripción y permite cancelarla. */
function Register() {
  const { id } = useParams<{ id: string }>();
  const token = useSearchParams().get('c');
  const { view: v, error } = useEvent(id);
  if (!v) return <Loading error={error} />;
  const st = regState(v.b.event), ev = v.b.event;
  return (
    <>
      <EventHeader v={v} error={error} title={token ? 'Tu inscripción' : 'Inscripción'} back={`/e/${id}`} />
      <main className="wrap">
        {!token && <SavedList id={id} />}
        {token ? <Mine v={v} token={token} open={st === 'open'} />
          : st === 'open' ? <Form v={v} />
            : <div className="empty card"><Icon n="calendar" /><h3>{st === 'soon' ? 'La inscripción aún no está abierta' : 'La inscripción está cerrada'}</h3>{st === 'soon' ? `Se abre el ${when(ev.reg_opens_at!)}.` : 'Si tienes dudas, habla con la organización.'}</div>}
      </main>
      <EventTabs v={v} active="" />
    </>
  );
}

const EMPTY: RegistrationDraft = { name: '', club: '', birth: '', email: '', phone: '', guardian: '', consent: false, cats: [], answers: {}, spanish_id: null };
/** Quien apunta a varios riders no vuelve a escribir sus datos de contacto. */
let contact: Partial<RegistrationDraft> = {};

/** Inscripciones enviadas desde este navegador, por si se pierde el enlace. */
interface Saved { token: string; name: string }
const savedKey = (id: string) => `trickflow:inscripciones:${id}`;
function readSaved(id: string): Saved[] { try { return JSON.parse(localStorage.getItem(savedKey(id)) ?? '[]'); } catch { return []; } }
function save(id: string, s: Saved) { try { localStorage.setItem(savedKey(id), JSON.stringify([...readSaved(id), s])); } catch { /* sin almacenamiento, queda el enlace */ } }

function SavedList({ id }: { id: string }) {
  const [list, setList] = useState<Saved[]>([]);
  useEffect(() => setList(readSaved(id)), [id]);
  if (!list.length) return null;
  return <><div className="sec"><h2>Enviadas desde aquí</h2></div>
    <div className="group" style={{ marginBottom: 20 }}>{list.map(s => <Link key={s.token} className="item" href={`/e/${id}/inscripcion?c=${s.token}`}><span className="tx"><b>{s.name}</b><span className="sub">Ver o cancelar</span></span><Icon n="next" /></Link>)}</div></>;
}

function Form({ v }: { v: EventView }) {
  const router = useRouter();
  const ev = v.b.event;
  const [d, setD] = useState<RegistrationDraft>({ ...EMPTY, ...contact });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dni, setDni] = useState<boolean | null>(null);
  useEffect(() => { asksSpanishId(ev.id).then(setDni, e => setErr((e as Error).message)); }, [ev.id]);
  const set = (p: Partial<RegistrationDraft>) => { setD(x => ({ ...x, ...p })); setErr(null); };
  const txt = (k: 'name' | 'club' | 'birth' | 'email' | 'phone' | 'guardian') => (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: e.target.value });
  const ref = refDate(ev);
  const age = ageOn(d.birth, ref, ev.reg_age_year), minor = (ageOn(d.birth, ref) ?? 18) < 18;
  const cats = v.categories().map(c => {
    const left = c.capacity == null ? null : c.capacity - v.athletes(c.id).length;
    const drawn = v.heats(c.id).length > 0;
    return { c, why: drawn ? 'Sorteo ya hecho' : !fitsAge(c, age) ? 'No corresponde por edad' : null, left };
  });
  const picked = d.cats.filter(id => cats.some(x => x.c.id === id && !x.why));
  const max = ev.reg_max_categories;
  const toggle = (id: string) => set({ cats: picked.includes(id) ? picked.filter(x => x !== id) : max === 1 ? [id] : [...picked, id] });
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!picked.length) { setErr('Elige al menos una categoría.'); return; }
    setBusy(true);
    try {
      const token = await registerRider(ev.id, { ...d, guardian: minor ? d.guardian : '', cats: picked });
      save(ev.id, { token, name: d.name.trim() });
      contact = { email: d.email, phone: d.phone, guardian: d.guardian, club: d.club };
      router.push(`/e/${ev.id}/inscripcion?c=${token}`);
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <form onSubmit={send}>
      {ev.reg_closes_at && <p className="sub">Plazo hasta el {when(ev.reg_closes_at)}.</p>}
      {ev.reg_info && <div className="card info" style={{ marginBottom: 16 }}>{ev.reg_info}</div>}
      <div className="card">
        <label className="f" htmlFor="rn">Nombre y apellidos del rider</label>
        <input id="rn" type="text" required minLength={2} maxLength={100} autoComplete="name" value={d.name} onChange={txt('name')} />
        <label className="f" htmlFor="rb">Fecha de nacimiento</label>
        <input id="rb" type="date" required max={new Date().toLocaleDateString('sv')} value={d.birth} onChange={txt('birth')} />
        <label className="f" htmlFor="rc">Club o ciudad (opcional)</label>
        <input id="rc" type="text" maxLength={100} value={d.club} onChange={txt('club')} />
        {dni && <fieldset className="yesno"><legend>¿Tiene DNI español?</legend>
          <div className="row">{[true, false].map(x => <label key={String(x)}><input type="radio" name="dni" required checked={d.spanish_id === x} onChange={() => set({ spanish_id: x })} />{x ? 'Sí' : 'No'}</label>)}</div>
          <p className="hint" style={{ margin: '4px 0 0' }}>En el ranking oficial solo puntúa quien lo tiene. En el de la competición, todos. No hace falta el número.</p>
          {minor && <div className="note" role="status"><b>Los menores españoles también necesitan el DNI.</b> Si aún no lo tiene, hay que tramitarlo antes de apuntarse.</div>}</fieldset>}
      </div>
      <div className="sec"><h2>Categorías</h2>{max != null && <span className="sub">Máximo {max}</span>}</div>
      <div className="group">{cats.map(({ c, why, left }) => {
        const on = picked.includes(c.id), full = max != null && max > 1 && picked.length >= max && !on;
        return <label key={c.id} className={`pick${why ? ' off' : ''}`}>
          <span><b>{c.name}</b><span className="sub">{[why ?? ageText(c), !why && left != null && (left > 0 ? `${left === 1 ? 'Queda 1 plaza' : `Quedan ${left} plazas`}` : 'Completa: entras en lista de espera')].filter(Boolean).join(' · ')}</span></span>
          <input type="checkbox" checked={on} disabled={!!why || full} onChange={() => toggle(c.id)} /></label>;
      })}</div>
      {!cats.length && <p className="sub">El evento aún no tiene categorías.</p>}
      <div className="sec"><h2>Contacto</h2></div>
      <div className="card">
        {minor && <><label className="f" htmlFor="rg">Madre, padre o tutor</label>
          <input id="rg" type="text" required maxLength={100} value={d.guardian} onChange={txt('guardian')} /></>}
        <label className="f" htmlFor="re">Email</label>
        <input id="re" type="email" required maxLength={200} autoComplete="email" value={d.email} onChange={txt('email')} />
        <p className="hint" style={{ margin: '6px 0 0' }}>Aquí te llega la confirmación y el enlace para cancelar.</p>
        <label className="f" htmlFor="rp">Teléfono (opcional)</label>
        <input id="rp" type="text" inputMode="tel" maxLength={40} autoComplete="tel" value={d.phone} onChange={txt('phone')} />
        {(ev.reg_fields ?? []).map(f => <div key={f.id}><label className="f" htmlFor={`x${f.id}`}>{f.label}{!f.required && ' (opcional)'}</label>
          <input id={`x${f.id}`} type="text" required={f.required} maxLength={500} value={d.answers[f.id] ?? ''} onChange={e => set({ answers: { ...d.answers, [f.id]: e.target.value } })} /></div>)}
      </div>
      <label className="check"><input type="checkbox" required checked={d.consent} onChange={e => set({ consent: e.target.checked })} />
        <span>{minor ? 'Soy su madre, padre o tutor y acepto' : 'Acepto'} que la organización use estos datos para gestionar la inscripción. El nombre, el club y los resultados serán públicos; el resto solo lo ve la organización.</span></label>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn y full" type="submit" disabled={busy || dni === null}>{busy ? 'Enviando…' : 'Enviar inscripción'}</button>
    </form>
  );
}

function Mine({ v, token, open }: { v: EventView; token: string; open: boolean }) {
  const [s, setS] = useState<RegistrationStatus | null | undefined>(undefined);
  const [ask, setAsk] = useState<string | null>(null);
  const load = useCallback(() => registrationStatus(token).then(setS, () => setS(null)), [token]);
  useEffect(() => { load(); }, [load]);
  if (s === undefined) return <div className="sk" style={{ height: 190 }} />;
  if (!s || s.event_id !== v.b.event.id) return <div className="empty card"><Icon n="user" /><h3>No encontramos esta inscripción</h3>Comprueba que el enlace está completo o habla con la organización.</div>;
  async function share() {
    const url = window.location.href;
    try { if (navigator.share) await navigator.share({ title: `Inscripción de ${s!.name}`, url }); else { await navigator.clipboard.writeText(url); toast('Enlace copiado'); } }
    catch (e) { if ((e as Error).name !== 'AbortError') toast('No se pudo copiar el enlace', true); }
  }
  const text = { confirmed: 'Tiene plaza.', pending: 'La organización tiene que confirmarla. Te avisamos por email.', waitlist: '', cancelled: 'Ya no compite en esta categoría.' };
  return (
    <>
      <h2>{s.name}</h2>
      <div className="group" style={{ marginTop: 12 }}>{s.entries.map(x => (
        <div key={x.category_id} className="item"><span className="tx"><b>{x.category}</b><span className="sub">{x.status === 'waitlist' ? `Puesto ${x.place} de la lista de espera. ${v.b.event.reg_approval ? 'Te avisamos por email si la organización le da plaza.' : 'Si queda plaza, entra solo y te avisamos por email.'}` : text[x.status]}</span></span>
          <span className={`st${x.status === 'cancelled' ? ' done' : ''}`}>{ENTRY_LABEL[x.status]}</span>
          {x.status !== 'cancelled' && !x.drawn && <button className="lnk" aria-label={`Cancelar ${x.category}`} onClick={() => setAsk(x.category_id)}>Cancelar</button>}</div>
      ))}</div>
      <div className="note" style={{ marginTop: 16 }}><b>Guarda este enlace.</b> Sirve para ver o cancelar la inscripción desde cualquier móvil. También te lo mandamos por email; si no lo ves, mira en el correo no deseado. No lo publiques: quien lo tenga puede cancelarla.</div>
      <div className="bar"><button className="btn y" onClick={share}><Icon n="share" />Guardar enlace</button>
        {open && <Link className="btn ghost" href={`/e/${v.b.event.id}/inscripcion`}>Apuntar a otro rider</Link>}</div>
      {v.b.event.reg_info && <div className="card info">{v.b.event.reg_info}</div>}
      {ask && <Confirm title="¿Cancelar la inscripción?" text="Pierde su plaza. Para volver tendría que apuntarse otra vez, si quedan plazas." ok="Cancelar inscripción" onNo={() => setAsk(null)}
        onYes={async () => { const c = ask; setAsk(null); await run(() => cancelRegistration(token, c), 'Inscripción cancelada'); load(); }} />}
    </>
  );
}

export default function Page() { return <Suspense><Register /></Suspense>; }
