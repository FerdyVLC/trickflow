// Redacta los emails automáticos y decide qué hacer con la respuesta de Resend. Sin red, para poder probarlo.
import type { EntryStatus, Role } from './types';

/** Lo que entrega claim_emails (supabase/migrations/0012_emails.sql). */
export interface QueuedEmail {
  id: string; kind: 'invite' | 'member' | 'registration' | 'place'; to: string; name: string | null; role: Role | null; token: string | null; category: string | null;
  event: { id: string; name: string; starts_on: string | null; place: string | null; info: string | null };
  entries: { category: string; status: EntryStatus; place: number | null }[] | null;
}
export interface Mail { subject: string; html: string; text: string }

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const line = (s: string) => s.replace(/\s+/g, ' ').trim();
/** En la inscripción cualquiera escribe el nombre y el email: un nombre con un enlace dentro no se manda. */
export const riderName = (s: string | null) => (!s || /[/@]|www\.|\w\.[a-z]{2,}/.test(s) ? 'el rider' : line(s));
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const ROLE: Record<Role, string> = { judge: 'juez del panel', head_judge: 'juez principal', director: 'director' };
const STATUS: Record<EntryStatus, string> = { confirmed: 'tiene plaza', pending: 'pendiente de que la organización la confirme', waitlist: 'en lista de espera', cancelled: 'cancelada' };

type Block = string | { list: string[] } | { info: string };

export function render(m: QueuedEmail, site: string): Mail {
  const ev = line(m.event.name), url = `${site}/e/${m.event.id}`;
  const about = [m.event.starts_on && day(m.event.starts_on), m.event.place && line(m.event.place)].filter(Boolean).join(' · ');
  if (m.kind === 'invite' || m.kind === 'member') {
    const role = ROLE[m.role ?? 'judge'], next = `/e/${m.event.id}/${m.role === 'director' ? 'gestion' : 'juez'}`, isNew = m.kind === 'invite';
    return build(site, {
      subject: `Te han invitado como ${role} en ${ev}`, title: `Eres ${role} en ${ev}`, about,
      body: [`Hola${m.name ? `, ${line(m.name)}` : ''}:`, `La organización de ${ev} te ha invitado como ${role}.`,
        isNew ? `Crea tu cuenta con este mismo email, ${m.to}. Con otro no entrarías en el evento.` : `Ya tienes cuenta en TrickFlow: entra con este email, ${m.to}.`,
        'Hazlo antes del día de la competición para comprobar que todo funciona.'],
      button: isNew ? 'Crear mi cuenta' : 'Entrar en el evento', href: isNew ? `${site}/login?alta=1&next=${encodeURIComponent(next)}` : site + next,
      foot: 'Si no esperabas esta invitación, puedes ignorar este email.',
    });
  }
  const who = riderName(m.name), Who = who[0].toUpperCase() + who.slice(1), href = `${url}/inscripcion?c=${m.token}`;
  const foot = 'El enlace es privado: quien lo tenga puede cancelar la inscripción. Este email se envía solo; si tienes dudas, habla con la organización. Si no has hecho esta inscripción, cancélala desde el enlace.';
  if (m.kind === 'place') return build(site, {
    subject: `${Who} tiene plaza en ${ev}`, title: `${Who} tiene plaza`, about,
    body: [`La plaza de ${who} en ${line(m.category ?? '')} está confirmada.`, 'Si al final no puede competir, cancélala desde el enlace para que entre otro rider.'],
    button: 'Ver la inscripción', href, foot,
  });
  const list = m.entries ?? [], waits = list.some(x => x.status === 'waitlist' || x.status === 'pending');
  const ok = list.length > 0 && list.every(x => x.status === 'confirmed');
  return build(site, {
    subject: ok ? `Inscripción confirmada: ${who} en ${ev}` : `Inscripción recibida: ${who} en ${ev}`, title: ok ? 'Inscripción confirmada' : 'Inscripción recibida', about,
    body: [`Esta es la inscripción de ${who} en ${ev}:`,
      { list: list.map(x => `${line(x.category)}: ${STATUS[x.status]}${x.status === 'waitlist' && x.place ? `, puesto ${x.place}` : ''}`) },
      ...(waits ? ['Si consigue plaza, te avisaremos por email.'] : []),
      ...(m.event.info ? [{ info: m.event.info.trim() }] : []),
      'Guarda este email: con el enlace puedes ver la inscripción o cancelarla.'],
    button: 'Ver o cancelar la inscripción', href, foot,
  });
}

function build(site: string, d: { subject: string; title: string; about: string; body: Block[]; button: string; href: string; foot: string }): Mail {
  const text = [d.title, d.about, ...d.body.map(b => (typeof b === 'string' ? b : 'list' in b ? b.list.map(x => `- ${x}`).join('\n') : `Información de la organización:\n${b.info}`)), `${d.button}: ${d.href}`, d.foot, `TrickFlow · ${site}`].filter(Boolean).join('\n\n');
  const p = 'margin:0 0 14px;font-size:16px;line-height:1.5';
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(d.subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#eef1ef;color:#17201c;font-family:Rubik,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 14px;font-size:20px;font-weight:700;font-style:italic">TrickFlow</td></tr>
<tr><td style="background:#ffffff;border-radius:16px;padding:26px 24px">
<h1 style="margin:0 0 6px;font-size:24px;line-height:1.2">${esc(d.title)}</h1>
${d.about ? `<p style="margin:0 0 18px;font-size:14px;color:#55635c">${esc(d.about)}</p>` : ''}
${d.body.map(b => (typeof b === 'string' ? `<p style="${p}">${esc(b)}</p>`
    : 'list' in b ? `<ul style="margin:0 0 14px;padding-left:20px;font-size:16px;line-height:1.6">${b.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
      : `<div style="margin:0 0 14px;padding:14px 16px;background:#eef1ef;border-radius:12px;font-size:15px;line-height:1.5"><b>Información de la organización</b><br>${esc(b.info).replace(/\r?\n/g, '<br>')}</div>`)).join('\n')}
<p style="margin:22px 0 4px"><a href="${esc(d.href)}" style="display:inline-block;background:#0f7a4c;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:13px 22px;border-radius:12px">${esc(d.button)}</a></p>
</td></tr><tr><td style="padding:16px 8px;font-size:13px;line-height:1.5;color:#55635c">${esc(d.foot)}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: line(d.subject).slice(0, 200), html, text };
}

export interface Outcome { res: 'sent' | 'failed' | 'retry' | 'hold'; wait: number; stop: boolean }
/** Códigos de Resend: https://resend.com/docs/api-reference/errors */
export function outcome(status: number, code: string, now = Date.now()): Outcome {
  if (status >= 200 && status < 300) return { res: 'sent', wait: 0, stop: false };
  // Misma clave con otro texto: el primer intento sí salió y no nos llegó la respuesta
  if (code === 'invalid_idempotent_request') return { res: 'sent', wait: 0, stop: false };
  // Cupo del día: vuelve a empezar a medianoche UTC
  if (code === 'daily_quota_exceeded') return { res: 'hold', wait: Math.ceil((86_400_000 - (now % 86_400_000)) / 60_000) + 1, stop: true };
  // Clave, dominio o cupo del mes: no es culpa del email y falla para todos
  if (code === 'monthly_quota_exceeded' || status === 401 || status === 403) return { res: 'hold', wait: 60, stop: true };
  if (status === 429) return { res: 'hold', wait: 1, stop: true };
  if (status === 400 || status === 422) return { res: 'failed', wait: 0, stop: false };
  return { res: 'retry', wait: 0, stop: false };
}

type Post = (body: Record<string, unknown>, idempotencyKey: string) => Promise<{ status: number; code: string }>;
type Finish = (id: string, o: Outcome, error: string | null) => Promise<void>;
/** Manda los emails uno a uno. Si el problema es de la cuenta, devuelve los demás a la cola sin intentarlo. */
export async function deliver(list: QueuedEmail[], o: { from: string; site: string; post: Post; finish: Finish; pause?: number }) {
  let stop: { o: Outcome; error: string } | null = null, sent = 0;
  for (const m of list) {
    if (stop) { await o.finish(m.id, stop.o, stop.error); continue; }
    let r: Outcome, error: string | null = null;
    try {
      const { status, code } = await o.post({ from: o.from, to: [m.to], ...render(m, o.site) }, m.id);
      r = outcome(status, code);
      if (r.res !== 'sent') error = `${status} ${code}`;
    } catch (e) { r = { res: 'retry', wait: 0, stop: false }; error = (e as Error).message; }
    if (r.stop) stop = { o: r, error: error! };
    if (r.res === 'sent') sent++;
    await o.finish(m.id, r, error);
    if (o.pause) await new Promise(f => setTimeout(f, o.pause));
  }
  return sent;
}
