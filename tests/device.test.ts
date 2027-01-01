import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCopies, readCopy, readWithCopy, saveCopy } from '../lib/device';

const login = (id: string | null) => vi.stubGlobal('localStorage', { getItem: () => (id ? JSON.stringify({ user: { id } }) : null) });
const online = (onLine: boolean) => vi.stubGlobal('navigator', { onLine });
beforeEach(() => {
  let m = new Map<string, Response>();
  vi.stubGlobal('caches', {
    open: async () => ({ put: async (k: string, r: Response) => { m.set(k, r); }, match: async (k: string) => m.get(k)?.clone() }),
    delete: async () => { m = new Map(); return true; },
  });
  login('ana'); online(true);
});

describe('copias para abrir sin conexión', () => {
  it('cada cuenta solo ve las suyas y al salir se borran', async () => {
    await saveCopy('e/1', { n: 1 });
    expect((await readCopy('e/1'))?.data).toEqual({ n: 1 });
    login('leo'); expect(await readCopy('e/1')).toBeNull();
    login(null); await saveCopy('e/2', {}, 'ana'); expect(await readCopy('e/2', 'ana')).toBeNull();
    login('ana'); await clearCopies(); expect(await readCopy('e/1')).toBeNull();
  });
  it('con buena conexión no enseña la copia', async () => {
    await saveCopy('k', 'vieja');
    const old = vi.fn();
    expect(await readWithCopy('k', async () => 'nueva', old)).toBe('nueva');
    expect(old).not.toHaveBeenCalled();
  });
  it('si falla, entrega la copia y avisa del fallo', async () => {
    await saveCopy('k', 'vieja');
    const old = vi.fn();
    await expect(readWithCopy('k', async () => { throw new Error('x'); }, old)).rejects.toThrow('x');
    expect(old.mock.calls[0][0].data).toBe('vieja');
  });
  it('sin red y sin copia lo dice sin esperar', async () => {
    online(false);
    const load = vi.fn();
    await expect(readWithCopy('k', load, vi.fn())).rejects.toThrow('Failed to fetch');
    expect(load).not.toHaveBeenCalled();
  });
});
