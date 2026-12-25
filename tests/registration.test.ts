import { describe, expect, it } from 'vitest';
import { ageOn, ageText, fitsAge, fromLocalInput, regState, toLocalInput } from '../lib/registration';

describe('plazo', () => {
  const now = Date.parse('2027-03-10T12:00:00Z');
  const e = (reg_open: boolean, a: string | null, b: string | null) => regState({ reg_open, reg_opens_at: a, reg_closes_at: b }, now);
  it('apagada, próxima, abierta y cerrada', () => {
    expect(e(false, null, null)).toBe('off');
    expect(e(true, null, null)).toBe('open');
    expect(e(true, '2027-03-11T00:00:00Z', null)).toBe('soon');
    expect(e(true, '2027-03-01T00:00:00Z', '2027-03-10T12:00:00Z')).toBe('closed');
  });
});

describe('edad', () => {
  it('el día del evento o la que cumple en el año', () => {
    expect(ageOn('2010-06-02', '2027-06-01')).toBe(16);
    expect(ageOn('2010-06-01', '2027-06-01')).toBe(17);
    expect(ageOn('2010-12-31', '2027-06-01', true)).toBe(17);
    expect(ageOn('', '2027-06-01')).toBeNull();
  });
  it('límites por categoría, incluidos', () => {
    const u14 = { min_age: null, max_age: 13 }, m = { min_age: 14, max_age: 18 };
    expect([fitsAge(u14, 13), fitsAge(u14, 14), fitsAge(m, 14), fitsAge(m, 19), fitsAge(m, null)]).toEqual([true, false, true, false, true]);
    expect([ageText(u14), ageText(m), ageText({ min_age: null, max_age: null })]).toEqual(['Hasta 13 años', 'De 14 a 18 años', '']);
  });
});

it('las fechas van y vuelven del formulario', () => {
  expect(toLocalInput(fromLocalInput('2027-03-01T09:30'))).toBe('2027-03-01T09:30');
  expect([fromLocalInput(''), toLocalInput(null)]).toEqual([null, '']);
});
