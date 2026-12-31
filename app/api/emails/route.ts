import { createClient } from '@supabase/supabase-js';
import { SITE_URL, SUPABASE_KEY, SUPABASE_URL } from '@/lib/config';
import { deliver, type QueuedEmail } from '@/lib/emails';

export const maxDuration = 60;
const FROM = process.env.EMAIL_FROM || 'TrickFlow <trickflow@onelovefreestyle.com>';

/** La llama la base de datos cuando hay emails en cola, con su clave. No recibe a quién escribir: eso solo sale de la cola. */
export async function POST(req: Request) {
  const k = req.headers.get('x-email-key') ?? '', key = process.env.RESEND_API_KEY;
  if (!/^[0-9a-f-]{36}$/i.test(k)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  // Sin clave de Resend no se coge nada: los emails esperan en la cola
  if (!key) return Response.json({ error: 'not_configured' }, { status: 503 });
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc('claim_emails', { k });
  if (error) return Response.json({ error: 'refused' }, { status: 403 });
  const sent = await deliver(data as QueuedEmail[], {
    from: FROM, site: SITE_URL, pause: 150,
    post: async (body, id) => {
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': id }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
      const j = await r.json().catch(() => ({})) as { name?: string };
      if (!r.ok) console.error('Resend', r.status, j.name);
      return { status: r.status, code: j.name ?? '' };
    },
    finish: async (i, o, err) => { const { error } = await sb.rpc('finish_email', { k, i, res: o.res, err, wait_min: o.wait }); if (error) console.error('finish_email', error.message); },
  });
  return Response.json({ sent });
}
