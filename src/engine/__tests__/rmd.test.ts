// Unit tests for the RMD helpers (stable, hand-computed expected values).

import { describe, expect, it } from 'vitest';

import {
  calculateRMD,
  getDistributionPeriod,
  getInheritedAccountPayout,
  getRMDStartAge,
} from '@/engine/rmd';

describe('getRMDStartAge', () => {
  it('is 72 for those born 1950 or earlier', () => {
    expect(getRMDStartAge(1950)).toBe(72);
  });

  it('is 73 for those born 1951-1959', () => {
    expect(getRMDStartAge(1951)).toBe(73);
    expect(getRMDStartAge(1959)).toBe(73);
  });

  it('is 75 for those born 1960 or later', () => {
    expect(getRMDStartAge(1960)).toBe(75);
    expect(getRMDStartAge(1990)).toBe(75);
  });
});

describe('getDistributionPeriod (IRS Uniform Lifetime Table)', () => {
  it('returns 0 below age 72 (no RMD)', () => {
    expect(getDistributionPeriod(71)).toBe(0);
  });

  it('returns the table divisor for known ages', () => {
    expect(getDistributionPeriod(72)).toBe(27.4);
    expect(getDistributionPeriod(73)).toBe(26.5);
    expect(getDistributionPeriod(75)).toBe(24.6);
    expect(getDistributionPeriod(80)).toBe(20.2);
    expect(getDistributionPeriod(120)).toBe(2.0);
  });

  it('caps at 2.0 beyond age 120', () => {
    expect(getDistributionPeriod(121)).toBe(2.0);
  });
});

describe('calculateRMD', () => {
  it('is 0 before the start age for the birth cohort', () => {
    // Born 1960 -> start age 75, so no RMD at 74 even though divisor exists
    expect(calculateRMD(74, 1_000_000, 1960)).toBe(0);
  });

  it('is 0 with no traditional balance', () => {
    expect(calculateRMD(80, 0, 1950)).toBe(0);
  });

  it('divides the balance by the age divisor, rounded to cents', () => {
    // 1,000,000 / 26.5 = 37,735.849... -> 37,735.85
    expect(calculateRMD(73, 1_000_000, 1955)).toBe(37_735.85);
    // 1,000,000 / 24.6 = 40,650.406... -> 40,650.41
    expect(calculateRMD(75, 1_000_000, 1960)).toBe(40_650.41);
    // 500,000 / 20.2 = 24,752.475... -> 24,752.48
    expect(calculateRMD(80, 500_000, 1950)).toBe(24_752.48);
  });
});

describe('getInheritedAccountPayout (10-year rule)', () => {
  it('pays nothing in the year of inheritance', () => {
    expect(getInheritedAccountPayout(100_000, 0)).toBe(0);
  });

  it('pays ten level amounts and empties the account in year 10', () => {
    let balance = 100_000;
    for (let year = 1; year <= 10; year++) {
      const payout = getInheritedAccountPayout(balance, year);
      expect(payout).toBeCloseTo(10_000, 6);
      balance -= payout;
    }
    expect(balance).toBeCloseTo(0, 6);
  });

  it('pays out anything left after year 10', () => {
    expect(getInheritedAccountPayout(500, 12)).toBe(500);
  });
});
