import { describe, expect, it } from 'vitest';
import { deliver, outcome, render, riderName, type Outcome, type QueuedEmail } from '../lib/emails';

const SITE = 'https://app.test';
const base: QueuedEmail = { id: 'm1', kind: 'registration', to: 'a@b.es', name: 'Ana Ruiz', role: null, token: 'tok', category: null, entries: [{ category: 'Open', status: 'confirmed', place: null }],
  event: { id: 'ev', name: 'Copa <Turia>', starts_on: '2027-03-06', place: 'València', info: null } };
const mail = (p: Partial<QueuedEmail>) => render({ ...base, ...p }, SITE);

describe('textos', () => {
  it('invitación: con cuenta entra, sin cuenta la crea y vuelve al evento', () => {
    const a = mail({ kind: 'invite', role: 'judge', name: 'Leo' }), b = mail({ kind: 'member', role: 'head_judge' }), c = mail({ kind: 'member', role: 'director' });
    expect(a.subject).toBe('Te han invitado como juez del panel en Copa <Turia>');
    expect(a.text).toContain('https://app.test/login?alta=1&next=%2Fe%2Fev%2Fjuez');
    expect(b.text).toContain('Entrar en el evento: https://app.test/e/ev/juez');
    expect(c.text).toContain('https://app.test/e/ev/gestion');
  });
  it('inscripción: confirmada o recibida, según sus categorías', () => {
    expect(mail({}).subject).toBe('Inscripción confirmada: Ana Ruiz en Copa <Turia>');
    expect(mail({}).text).toContain('sábado, 6 de marzo de 2027 · València');
    expect(mail({}).text).not.toContain('consigue plaza');
    const w = mail({ entries: [{ category: 'Open', status: 'confirmed', place: null }, { category: 'U16', status: 'waitlist', place: 2 }], event: { ...base.event, info: 'Trae casco\nPaga allí' } });
    expect(w.subject).toMatch(/^Inscripción recibida/);
    expect(w.text).toContain('- U16: en lista de espera, puesto 2');
    expect(w.html).toContain('Trae casco<br>Paga allí');
    expect(w.text).toContain('https://app.test/e/ev/inscripcion?c=tok');
  });
  it('plaza conseguida', () => expect(mail({ kind: 'place', category: 'Open' }).text).toContain('La plaza de Ana Ruiz en Open está confirmada.'));
  it('lo que escribe la gente no se convierte en código ni en enlaces', () => {
    expect(mail({}).html).toContain('Copa &#60;Turia&#62;');
    expect(mail({}).html).not.toContain('<Turia>');
    expect(['Gana en http://x.io', 'premio.com', 'a@b.c', null].map(riderName)).toEqual(Array(4).fill('el rider'));
    expect(['J. Pérez', 'Ana M.ª Ruiz', "D'Angelo Jr."].map(riderName)).toEqual(['J. Pérez', 'Ana M.ª Ruiz', "D'Angelo Jr."]);
    expect(mail({ kind: 'place', name: 'x.com', category: 'Open' }).subject).toBe('El rider tiene plaza en Copa <Turia>');
    expect(mail({ event: { ...base.event, name: 'A\nBcc: x' } }).subject).not.toContain('\n');
  });
});

describe('envío', () => {
  it('distingue lo que tiene arreglo', () => {
    const noon = Date.parse('2027-03-06T12:00:00Z');
    expect(outcome(200, '').res).toBe('sent');
    expect(outcome(409, 'invalid_idempotent_request').res).toBe('sent');
    expect(outcome(409, 'concurrent_idempotent_requests').res).toBe('retry');
    expect(outcome(429, 'daily_quota_exceeded', noon)).toEqual({ res: 'hold', wait: 721, stop: true });
    expect(outcome(403, 'validation_error')).toMatchObject({ res: 'hold', stop: true });
    expect(outcome(422, 'invalid_parameter').res).toBe('failed');
    expect(outcome(500, '').res).toBe('retry');
  });
  const go = async (answers: (number | Error)[]) => {
    const done: [string, Outcome['res']][] = [], posted: string[] = [];
    const sent = await deliver(answers.map((_, i) => ({ ...base, id: `m${i}` })), { from: 'x', site: SITE,
      post: async (_b, id) => { posted.push(id); const a = answers[posted.length - 1]; if (a instanceof Error) throw a; return { status: a, code: '' }; },
      finish: async (id, o) => { done.push([id, o.res]); } });
    return { sent, done, posted };
  };
  it('un fallo suelto no frena a los demás', async () => {
    expect(await go([200, new Error('red'), 422, 200])).toEqual({ sent: 2, posted: ['m0', 'm1', 'm2', 'm3'], done: [['m0', 'sent'], ['m1', 'retry'], ['m2', 'failed'], ['m3', 'sent']] });
  });
  it('si falla la cuenta, los demás vuelven a la cola sin intentarlo', async () => {
    expect(await go([200, 401, 200])).toEqual({ sent: 1, posted: ['m0', 'm1'], done: [['m0', 'sent'], ['m1', 'hold'], ['m2', 'hold']] });
  });
});
