import { describe, expect, it } from 'vitest';
import { addNote, pendingNotices, putNote, sendNote, withPending, type DbError, type Draft, type Pending, type Server } from '../lib/outbox';
import type { EventBundle } from '../lib/types';

const d = (value: number | null, p: Partial<Draft> = {}): Draft => ({ event_id: 'e', heat_id: 'h', athlete_id: 'a', ride: 0, judge_id: 'j', value, label: 'Leo, R1', heat: 'Open, Final', ...p });
const net: DbError = { message: 'TypeError: Failed to fetch', status: 0 };
const closed: DbError = { message: 'La serie no está en marcha', code: 'P0001', status: 400 };
/** Servidor de mentira con una sola nota. */
function fake(value: number | null, error: DbError | null = null) {
  const s = { value, error, reads: 0, writes: 0 };
  const server: Server = {
    async read() { s.reads++; return s.error && !s.error.code ? { value: null, error: s.error } : { value: s.value, error: null }; },
    async write(n) { s.writes++; if (!s.error) s.value = n.value; return s.error; },
  };
  return { s, server };
}
const one = (value: number | null, known: (number | null)[], p: Partial<Pending> = {}): Pending => ({ ...d(value), at: 0, known, tries: 1, state: 'waiting', ...p });

describe('notas guardadas en el móvil', () => {
  it('una corrección sustituye a la anterior y recuerda lo que pudo llegar', () => {
    const l = addNote(addNote([], d(80), null, 1), d(85), 80, 2);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ value: 85, at: 2, known: [null, 80], tries: 0, state: 'waiting' });
  });
  it('el juez ve sus notas pendientes encima de las del servidor', () => {
    const b = { event: { id: 'e' }, scores: putNote([], { ...d(70) }) } as unknown as EventBundle;
    expect(withPending(b, addNote([], d(85), 70, 1)).scores.map(s => s.value)).toEqual([85]);
    expect(withPending(b, addNote([], d(null), 70, 1)).scores).toEqual([]);
    expect(withPending(b, [one(85, [70], { state: 'refused' })]).scores.map(s => s.value)).toEqual([70]);
    expect(withPending(b, addNote([], d(85, { event_id: 'otro' }), 70, 1))).toBe(b);
  });
  it('con conexión la envía directamente', async () => {
    const { s, server } = fake(null);
    expect(await sendNote(one(80, [null], { tries: 0 }), server, 100)).toEqual({ kind: 'sent' });
    expect(s).toMatchObject({ value: 80, reads: 0, writes: 1 });
  });
  it('sin conexión espera y después la envía', async () => {
    const { s, server } = fake(null, net);
    expect(await sendNote(one(80, [null]), server)).toEqual({ kind: 'retry', all: true });
    s.error = null;
    expect(await sendNote(one(80, [null]), server)).toEqual({ kind: 'sent' });
    expect(s.value).toBe(80);
  });
  it('si la primera llegó pero se perdió la respuesta, no se confunde', async () => {
    const same = fake(80);
    expect(await sendNote(one(80, [null]), same.server)).toEqual({ kind: 'sent' });
    expect(same.s.writes).toBe(0);
    const fixed = fake(80);
    expect(await sendNote(one(85, [null, 80]), fixed.server)).toEqual({ kind: 'sent' });
    expect(fixed.s.value).toBe(85);
  });
  it('no pisa la nota que ha puesto el juez principal', async () => {
    const { s, server } = fake(90);
    expect(await sendNote(one(80, [null]), server)).toMatchObject({ kind: 'keep', state: 'refused', why: 'el juez principal ya ha puesto un 90,0' });
    expect(s.value).toBe(90);
  });
  it('con la serie cerrada la conserva, y sale si la reabren', async () => {
    const { s, server } = fake(null, closed);
    expect(await sendNote(one(80, [null]), server)).toMatchObject({ kind: 'keep', state: 'closed' });
    s.error = null;
    expect(await sendNote(one(80, [null], { state: 'closed' }), server)).toEqual({ kind: 'sent' });
  });
  it('un fallo del servidor en una nota no frena a las demás; una sesión caducada, sí', async () => {
    expect(await sendNote(one(80, [null]), fake(null, { message: 'x', status: 503 }).server)).toEqual({ kind: 'retry', all: false });
    expect(await sendNote(one(80, [null]), fake(null, { message: 'JWT expired', status: 401 }).server)).toEqual({ kind: 'retry', all: true });
  });
  it('avisa de lo que sigue en el móvil', () => {
    const text = (l: Pending[]) => pendingNotices(l, () => undefined).map(n => n.text);
    expect(text(addNote([], d(80), null, 1))).toEqual([]);
    expect(text([one(80, [null])])[0]).toContain('1 nota está guardada en este móvil');
    expect(text([one(80, [null], { state: 'closed' }), one(7.5, [null], { state: 'closed', athlete_id: 'b', label: 'Mia, R1' })])).toEqual(['Open, Final se cerró antes de que llegaran 2 notas tuyas: Leo, R1 80,0 · Mia, R1 7,5.']);
  });
});
