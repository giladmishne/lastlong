import { describe, expect, it } from 'vitest';
import { commitNumber, parseNumber } from '../numbers';

describe('parseNumber', () => {
  it.each([
    ['1234.56', 1234.56],
    ['$1,234.56', 1234.56],
    ['1,234,567', 1234567],
    ['1500,000', 1500000],
    ['15,00', 1500],
    ['1,500k', 1500000],
    ['150k', 150000],
    ['1.5M', 1500000],
    ['1.1m', 1100000],
    ['$ 2.5 K', 2500],
    ['7%', 7],
    ['.5', 0.5],
    ['12.', 12],
    ['-3', -3],
    ['0', 0],
  ])('reads %s as %d', (raw, expected) => {
    expect(parseNumber(raw)).toBe(expected);
  });

  it.each(['', 'abc', '1.2.3', ',5', '1,5M', '150kk', '10 thousand', '1e6', '--5', '.'])(
    'rejects %j',
    (raw) => {
      expect(parseNumber(raw)).toBeNull();
    },
  );

  it('rejects a long malformed amount quickly', () => {
    const start = performance.now();
    expect(parseNumber(`${'1,000'.repeat(10_000)}x`)).toBeNull();
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('commitNumber', () => {
  const age = { min: 18, max: 100, integer: true };

  it('keeps a value within bounds without a note', () => {
    expect(commitNumber('42', age)).toEqual({ value: 42, note: null });
  });

  it('clamps to the bounds and says so', () => {
    expect(commitNumber('4', age)).toEqual({ value: 18, note: 'Raised to the minimum, 18.' });
    expect(commitNumber('400', age)).toEqual({ value: 100, note: 'Lowered to the maximum, 100.' });
  });

  it('rounds integer fields only', () => {
    expect(commitNumber('42.6', age).value).toBe(43);
    expect(commitNumber('1234.56', { min: 0, max: Infinity }).value).toBe(1234.56);
  });

  it('keeps the previous value for unreadable text', () => {
    const result = commitNumber('abc', age);
    expect(result.value).toBeUndefined();
    expect(result.note).toMatch(/kept the previous value/);
  });

  it('uses the empty value only where one is given', () => {
    expect(commitNumber(' ', { ...age, emptyValue: null })).toEqual({ value: null, note: null });
    expect(commitNumber('', { ...age, emptyValue: 0 })).toEqual({ value: 0, note: null });
    expect(commitNumber('', age).value).toBeUndefined();
  });
});
