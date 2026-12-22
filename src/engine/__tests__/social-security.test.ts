// Expected values come from SSA rules and worked examples (cited per test).

import { describe, expect, it } from 'vitest';

import {
  calculatePIA,
  estimateAnnualPIA,
  estimateSSBenefitFromRecord,
  getAgeAdjustmentFactor,
  getEarningsTestWithholding,
  getSpousalTopUp,
  getSurvivorBenefit,
} from '@/engine/social-security';

const BORN_1965 = 1965; // full retirement age 67

describe('PIA', () => {
  it('applies the 2027 bend points and rounds down to a dime', () => {
    // 90% x 1,000
    expect(calculatePIA(12_000)).toBe(900);
    // 90% x 1,340 + 32% x 3,660 = 1,206 + 1,171.20
    expect(calculatePIA(60_000)).toBe(2_377.2);
    // 1,206 + 32% x 6,737 (2,155.84) + 15% x 1,923 (288.45) = 3,650.29
    expect(calculatePIA(120_000)).toBe(3_650.2);
  });

  it('ignores earnings above the wage base', () => {
    expect(calculatePIA(500_000)).toBe(calculatePIA(192_300));
  });
});

describe('getAgeAdjustmentFactor (SSA: 70% at 62 and 124% at 70 for FRA 67)', () => {
  it('matches the published percentages', () => {
    expect(getAgeAdjustmentFactor(62, BORN_1965)).toBeCloseTo(0.7, 10);
    expect(getAgeAdjustmentFactor(64, BORN_1965)).toBeCloseTo(0.8, 10);
    expect(getAgeAdjustmentFactor(67, BORN_1965)).toBe(1);
    expect(getAgeAdjustmentFactor(70, BORN_1965)).toBeCloseTo(1.24, 10);
  });
});

describe('earnings record', () => {
  it('counts years short of 35 as zero', () => {
    // 20 years at 105,000 average to 60,000 over 35 years
    const record = { yearsWorked: 20, averagePastEarnings: 105_000, futureEarnings: [] };
    expect(estimateAnnualPIA(record)).toBeCloseTo(2_377.2 * 12, 6);
  });

  it('keeps only the highest 35 years, whether past or future', () => {
    // 30 years at 40,000 and 10 at 145,000: (10 x 145,000 + 25 x 40,000) / 35 = 70,000
    const record = {
      yearsWorked: 30,
      averagePastEarnings: 40_000,
      futureEarnings: Array(10).fill(145_000),
    };
    // 1,206 + 32% x (5,833.33 - 1,340) = 2,643.86
    expect(estimateAnnualPIA(record)).toBeCloseTo(2_643.8 * 12, 6);
  });

  it('caps each year at the wage base', () => {
    const at = (earnings: number) =>
      estimateAnnualPIA({ yearsWorked: 15, averagePastEarnings: earnings, futureEarnings: [earnings] });
    expect(at(400_000)).toBe(at(192_300));
  });

  it('pays someone who has already stopped working', () => {
    const record = { yearsWorked: 35, averagePastEarnings: 60_000, futureEarnings: [] };
    expect(estimateSSBenefitFromRecord(record, 62, BORN_1965)).toBeCloseTo(2_377.2 * 12 * 0.7, 6);
  });

  it('needs ten years of work', () => {
    const record = { yearsWorked: 7, averagePastEarnings: 60_000, futureEarnings: [60_000, 60_000] };
    expect(estimateAnnualPIA(record)).toBe(0);
    expect(estimateAnnualPIA({ ...record, yearsWorked: 8 })).toBeGreaterThan(0);
  });

  it('does not change the earnings passed in', () => {
    const futureEarnings = Object.freeze([10_000, 90_000, 50_000]);
    estimateAnnualPIA({ yearsWorked: 10, averagePastEarnings: 60_000, futureEarnings });
    expect(futureEarnings).toEqual([10_000, 90_000, 50_000]);
  });
});

describe('getSpousalTopUp', () => {
  it('matches the SSA example: $1,600 PIA, 36 months early pays $600', () => {
    expect(getSpousalTopUp(1_600 * 12, 0, 64, BORN_1965)).toBeCloseTo(600 * 12, 6);
  });

  it('pays 32.5% of the PIA at 62 and no more than 50% after full retirement age', () => {
    expect(getSpousalTopUp(1_600 * 12, 0, 62, BORN_1965)).toBeCloseTo(1_600 * 12 * 0.325, 6);
    expect(getSpousalTopUp(1_600 * 12, 0, 70, BORN_1965)).toBe(800 * 12);
  });

  it('only fills the gap above the spouse\'s own PIA', () => {
    expect(getSpousalTopUp(30_000, 10_000, 67, BORN_1965)).toBe(5_000);
    expect(getSpousalTopUp(30_000, 16_000, 67, BORN_1965)).toBe(0);
  });

  it('pays nothing before 62', () => {
    expect(getSpousalTopUp(30_000, 0, 61, BORN_1965)).toBe(0);
  });
});

describe('getSurvivorBenefit', () => {
  const survivor = (deceasedClaimingAge: number, ageAtDeath: number, startAge: number) =>
    getSurvivorBenefit(10_000, deceasedClaimingAge, ageAtDeath, BORN_1965, startAge, BORN_1965);

  it('pays 71.5% at 60, 100% at full retirement age and nothing before 60', () => {
    expect(survivor(67, 67, 59)).toBe(0);
    expect(survivor(67, 67, 60)).toBeCloseTo(7_150, 6);
    expect(survivor(67, 67, 67)).toBe(10_000);
  });

  it('floors the effect of the deceased claiming early at 82.5% of the PIA', () => {
    expect(survivor(62, 80, 78)).toBeCloseTo(8_250, 6);
    expect(survivor(66, 80, 78)).toBeCloseTo(9_333.33, 1);
  });

  it('passes on delayed credits', () => {
    expect(survivor(70, 80, 78)).toBeCloseTo(12_400, 6);
  });

  it('pays when the worker died before claiming', () => {
    expect(survivor(70, 55, 67)).toBe(10_000);
    expect(survivor(70, 68, 67)).toBeCloseTo(10_800, 6);
  });
});

describe('getEarningsTestWithholding', () => {
  it('withholds $1 for every $2 over $25,560 before full retirement age', () => {
    expect(getEarningsTestWithholding(24_000, 35_560, 63, BORN_1965, 1)).toBe(5_000);
    expect(getEarningsTestWithholding(24_000, 25_560, 63, BORN_1965, 1)).toBe(0);
    expect(getEarningsTestWithholding(24_000, 71_120, 63, BORN_1965, 2)).toBe(10_000);
  });

  it('never withholds more than the benefit, and stops at full retirement age', () => {
    expect(getEarningsTestWithholding(24_000, 200_000, 63, BORN_1965, 1)).toBe(24_000);
    expect(getEarningsTestWithholding(24_000, 200_000, 67, BORN_1965, 1)).toBe(0);
  });
});
