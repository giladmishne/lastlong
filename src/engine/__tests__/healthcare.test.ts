import { describe, expect, it } from 'vitest';

import { isMedicaidExpansionState, projectedHealthcareCost } from '@/engine/healthcare';
import type { HealthcareOptions } from '@/engine/healthcare';

const FPL_1 = 15_960;
const FULL_PREMIUM_AT_40 = 703 * 12; // KFF 2027 national benchmark
const OOP_AT_40 = 2_500;

const singleCost = (age: number, income: number, options?: HealthcareOptions) =>
  projectedHealthcareCost(age, null, income, 1, 'single', 1, 1, options);

describe('ACA premiums', () => {
  it('follows the federal age curve: age 64 costs 3 / 1.278 of age 40', () => {
    expect(singleCost(40, 200_000) - OOP_AT_40).toBeCloseTo(FULL_PREMIUM_AT_40, 6);
    expect(singleCost(64, 200_000) - 5_500).toBeCloseTo((FULL_PREMIUM_AT_40 * 3) / 1.278, 6);
  });

  it('caps the premium at the 2027 applicable percentages (Rev. Proc. 2026-26)', () => {
    const premium = (fplShare: number) => singleCost(60, FPL_1 * fplShare) - 5_500;
    expect(premium(1.5)).toBeCloseTo(FPL_1 * 1.5 * 0.043, 6);
    expect(premium(2)).toBeCloseTo(FPL_1 * 2 * 0.0678, 6);
    expect(premium(2.75)).toBeCloseTo(FPL_1 * 2.75 * 0.0944, 6); // midway 8.66%-10.22%
    expect(premium(4)).toBeCloseTo(FPL_1 * 4 * 0.1022, 6);
  });

  it('drops the subsidy entirely above 400% FPL', () => {
    expect(singleCost(60, FPL_1 * 4 + 100) - 5_500).toBeCloseTo(
      (FULL_PREMIUM_AT_40 * 2.714) / 1.278,
      6,
    );
  });
});

describe('low incomes', () => {
  const premium = (fplShare: number, options?: HealthcareOptions) =>
    singleCost(40, FPL_1 * fplShare, options) - OOP_AT_40;

  it('treats income under 100% FPL as Medicaid by default', () => {
    expect(premium(0.9)).toBeCloseTo(FULL_PREMIUM_AT_40 * 0.1, 6);
    expect(premium(1.2)).toBeCloseTo(FPL_1 * 1.2 * 0.0215, 6);
  });

  it('charges full price when Medicaid is not assumed', () => {
    expect(premium(0.9, { assumeMedicaid: false })).toBeCloseTo(FULL_PREMIUM_AT_40, 6);
    expect(premium(1.2, { assumeMedicaid: false })).toBeCloseTo(FULL_PREMIUM_AT_40, 6);
    expect(premium(1.4, { assumeMedicaid: false })).toBeLessThan(FPL_1 * 1.4 * 0.043);
  });

  it('starts the subsidy at 100% FPL in states without the Medicaid expansion', () => {
    const options = { assumeMedicaid: false, isExpansionState: isMedicaidExpansionState('Texas') };
    expect(premium(1.2, options)).toBeCloseTo(FPL_1 * 1.2 * 0.0215, 6);
    expect(isMedicaidExpansionState('CA')).toBe(true);
  });
});

describe('children', () => {
  it('adds a premium per child, for at most three under 21', () => {
    const cost = (childAges: number[]) => singleCost(40, 1_000_000, { childAges });
    const child = (FULL_PREMIUM_AT_40 * 0.765) / 1.278 + 700;
    expect(cost([5]) - cost([])).toBeCloseTo(child, 6);
    expect(cost([5, 6, 7, 8]) - cost([5, 6, 7])).toBeCloseTo(700, 6);
    expect(cost([30])).toBe(cost([]));
  });

  it('covers children after both parents are on Medicare', () => {
    const cost = (childAges: number[]) =>
      projectedHealthcareCost(66, 67, 150_000, 3, 'married', 1, 1, { childAges });
    expect(cost([24])).toBeGreaterThan(cost([]) + 6_000);
  });
});

describe('Medicare', () => {
  it('adds the IRMAA surcharge from the separate look-back income', () => {
    // 2027 tier 1 above $112,000: $83.70 Part B + $15.40 Part D a month
    const base = singleCost(70, 50_000);
    expect(singleCost(70, 50_000, { irmaaIncome: 112_000 })).toBe(base);
    expect(singleCost(70, 50_000, { irmaaIncome: 112_001 }) - base).toBeCloseTo(99.1 * 12, 6);
  });

  it('starts the top IRMAA tier at exactly $500,000', () => {
    // $460.60 + $88.30 a month below it, $502.40 + $96.40 from it
    const base = singleCost(70, 50_000);
    expect(singleCost(70, 50_000, { irmaaIncome: 499_999 }) - base).toBeCloseTo(548.9 * 12, 6);
    expect(singleCost(70, 50_000, { irmaaIncome: 500_000 }) - base).toBeCloseTo(598.8 * 12, 6);
  });
});
