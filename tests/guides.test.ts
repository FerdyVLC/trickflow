import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GUIDES, guide, parts } from '../lib/guides';

const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(`${d}/${f.name}`) : /\.tsx$/.test(f.name) && !d.startsWith('app/recursos') ? [`${d}/${f.name}`] : []));
const ui = [...files('app'), ...files('components'), 'lib/scoring.ts'].map(f => readFileSync(f, 'utf8')).join('\n');
const texts = GUIDES.flatMap(g => g.sections.flatMap(s => [...(s.steps ?? []).map(x => x.text), ...(s.points ?? [])]));
/** Textos que la app compone al vuelo o rótulos propios de la guía, que terminan en dos puntos. */
const BUILT = ['0 a 10', '0 a 100', 'R1', 'R2', 'T1', 'Generar Final', 'Generar', 'Aprobar'];

describe('guías', () => {
  it('nombran botones y pestañas que existen en la app', () => {
    const names = texts.flatMap(t => parts(t)).filter(p => p.b && !p.t.endsWith(':')).map(p => p.t);
    expect(names.length).toBeGreaterThan(50);
    expect([...new Set(names)].filter(n => !BUILT.includes(n) && !ui.includes(n))).toEqual([]);
  });
  it('enlazan guías que existen, sin repetir dirección', () => {
    expect(GUIDES.flatMap(g => g.next).filter(n => !guide(n))).toEqual([]);
    expect(new Set(GUIDES.map(g => g.slug)).size).toBe(GUIDES.length);
  });
  it('las medias de las tablas del ensayo son correctas', () => {
    const rows = guide('ensayo')!.sections.flatMap(s => s.table?.rows ?? []).filter(r => r[2] !== 'DNS');
    expect(rows).toHaveLength(11);
    for (const r of rows) expect((Number(r[2]) + Number(r[3])) / 2).toBe(Number(r[4]));
  });
  it('separa resaltados y enlaces', () => {
    expect(parts('Pulsa **Guardar** en [Ligas](/rankings).')).toEqual([{ t: 'Pulsa ' }, { t: 'Guardar', b: true }, { t: ' en ' }, { t: 'Ligas', href: '/rankings' }, { t: '.' }]);
  });
});
