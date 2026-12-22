// Expected values come from official worked amounts (cited per test) or are
// worked out by hand from the published tables, never copied from the engine.

import { describe, expect, it } from 'vitest';

import { TABLE_YEAR, calculateTaxableSSBenefits } from '@/data/tax-brackets';
import {
  getStateInvestmentTaxRate,
  getStateRetirementTaxRate,
  getStateTaxRate,
} from '@/data/state-taxes';
import { calculateFICA, estimateYearlyTax } from '@/engine/tax-engine';
import type { YearlyTaxInput } from '@/engine/tax-engine';

function taxOn(overrides: Partial<YearlyTaxInput>) {
  return estimateYearlyTax({
    wages: 0,
    spouseWages: 0,
    otherOrdinaryIncome: 0,
    traditionalWithdrawal: 0,
    socialSecurity: 0,
    ltcg: 0,
    preTaxContributions: 0,
    filingStatus: 'single',
    stateEffectiveRate: 0,
    age: 50,
    spouseAge: null,
    priceLevel: 1,
    ...overrides,
  });
}

describe('TABLE_YEAR', () => {
  it('is not behind the calendar: refresh the yearly tables if this fails', () => {
    expect(TABLE_YEAR).toBeGreaterThanOrEqual(new Date().getFullYear());
  });
});

describe('2027 federal income tax', () => {
  // Rev. Proc. 2026-35 prints the tax at each bracket edge ("$5,987.00 plus 22%")
  it.each([
    ['single', 16_600, 52_025, 5_987],
    ['single', 16_600, 208_325, 42_357],
    ['single', 16_600, 661_375, 199_237.75],
    ['married', 33_200, 104_050, 11_974],
    ['married', 33_200, 416_650, 84_714],
    ['married', 33_200, 793_650, 213_290.5],
    ['headOfHousehold', 24_925, 69_650, 7_993],
    ['headOfHousehold', 24_925, 264_550, 58_480],
    ['headOfHousehold', 24_925, 661_350, 197_360],
  ] as const)('%s, taxable income %d + %d', (filingStatus, deduction, taxable, expected) => {
    const tax = taxOn({ filingStatus, traditionalWithdrawal: deduction + taxable });
    expect(tax.federal).toBeCloseTo(expected, 2);
  });

  it('adds the 65+ deduction per person', () => {
    // 33,200 + 2 x 1,700 = 36,600
    const couple = { filingStatus: 'married', age: 66, spouseAge: 65 } as const;
    expect(taxOn({ ...couple, traditionalWithdrawal: 36_600 }).federal).toBe(0);
    expect(taxOn({ ...couple, traditionalWithdrawal: 36_700 }).federal).toBe(10);
  });

  it('indexes the tables to the price level', () => {
    expect(taxOn({ traditionalWithdrawal: (16_600 + 52_025) * 2, priceLevel: 2 }).federal).toBe(
      5_987 * 2,
    );
  });
});

describe('gains, dividends and interest', () => {
  it('taxes gains and qualified dividends together at 0% up to $51,050 of taxable income', () => {
    expect(taxOn({ ltcg: 40_000, qualifiedDividends: 27_650 }).total).toBe(0);
    expect(taxOn({ ltcg: 40_000, qualifiedDividends: 28_650 }).capitalGains).toBe(150);
  });

  it('taxes interest as ordinary income', () => {
    expect(taxOn({ interestIncome: 26_600 }).federal).toBe(1_000);
  });

  it('counts interest, dividends and gains as net investment income', () => {
    // AGI 260,000: the 60,000 excess is above the 45,000 of investment income
    const tax = taxOn({
      otherOrdinaryIncome: 215_000,
      interestIncome: 10_000,
      qualifiedDividends: 15_000,
      ltcg: 20_000,
    });
    expect(tax.niit).toBe(1_710);
  });

  it('taxes early Roth earnings as ordinary income', () => {
    expect(taxOn({ nonRetirementOrdinaryIncome: 26_600 }).federal).toBe(1_000);
  });
});

describe('child tax credit', () => {
  const couple = { filingStatus: 'married', spouseAge: 50 } as const;

  it('takes $2,300 per child off the income tax', () => {
    const wages = 33_200 + 104_050;
    expect(taxOn({ ...couple, wages, childrenUnder17: 2 }).federal).toBe(11_974 - 4_600);
  });

  it('phases out by $50 per $1,000 or part of it above $400,000', () => {
    const wages = 410_500; // 11 steps: 4,600 - 550 = 4,050
    const without = taxOn({ ...couple, wages }).federal;
    expect(without - taxOn({ ...couple, wages, childrenUnder17: 2 }).federal).toBeCloseTo(4_050, 2);
  });

  it('uses what ordinary tax leaves over against gains tax, with no refund without wages', () => {
    // 1,000 of ordinary tax plus 15% of 20,000 of gains
    const income = { otherOrdinaryIncome: 26_600, ltcg: 61_050 };
    const without = taxOn(income);
    expect(without.federal).toBe(1_000);
    expect(without.capitalGains).toBe(3_000);
    const one = taxOn({ ...income, childrenUnder17: 1 });
    expect(one.federal).toBe(0);
    expect(one.capitalGains).toBe(1_700);
    expect(taxOn({ ...income, childrenUnder17: 3 }).total).toBe(0);
  });

  it('refunds unused credit up to 15% of earnings above $2,500 and $1,800 per child', () => {
    const refund = (wages: number) => -taxOn({ ...couple, wages, childrenUnder17: 2 }).federal;
    expect(refund(2_500)).toBeCloseTo(0, 2);
    expect(refund(12_500)).toBe(1_500);
    expect(refund(30_000)).toBe(3_600);
    // 10% of 15,000 uses 1,500 of the 4,600, leaving 3,100 to refund
    expect(refund(33_200 + 15_000)).toBe(3_100);
  });
});

describe('Social Security in taxable income and MAGI', () => {
  it('matches the IRS Publication 915 examples', () => {
    expect(calculateTaxableSSBenefits(5_980, 28_990, 'single')).toBe(2_990);
    expect(calculateTaxableSSBenefits(10_000, 40_500, 'married')).toBe(6_275);
  });

  it('adds untaxed benefits to ACA MAGI but not to IRMAA MAGI', () => {
    const tax = taxOn({ traditionalWithdrawal: 28_990, socialSecurity: 5_980 });
    expect(tax.taxableSocialSecurity).toBe(2_990);
    expect(tax.irmaaMagi).toBe(31_980);
    expect(tax.acaMagi).toBe(34_970);
  });
});

describe('payroll tax', () => {
  it('caps Social Security tax at the $192,300 wage base for each worker', () => {
    // 6.2% x 192,300 + 1.45% x 240,000 = 11,922.60 + 3,480
    expect(calculateFICA(240_000, 0, 'married', 1)).toBeCloseTo(15_402.6, 2);
    expect(calculateFICA(120_000, 120_000, 'married', 1)).toBeCloseTo(240_000 * 0.0765, 2);
  });
});

describe('state tax', () => {
  it('leaves out Social Security and applies the retirement rate to retirement income', () => {
    const tax = taxOn({
      wages: 10_000,
      interestIncome: 1_000,
      qualifiedDividends: 2_000,
      ltcg: 7_000,
      traditionalWithdrawal: 30_000,
      otherOrdinaryIncome: 20_000,
      socialSecurity: 25_000,
      stateEffectiveRate: 0.05,
      stateRetirementRate: 0.02,
    });
    expect(tax.state).toBe(20_000 * 0.05 + 50_000 * 0.02);
  });

  it('uses one rate when no retirement rate is given', () => {
    expect(taxOn({ traditionalWithdrawal: 30_000, stateEffectiveRate: 0.05 }).state).toBe(1_500);
  });

  it('exempts retirement income where the state does', () => {
    for (const state of ['IL', 'PA', 'MS', 'IA', 'TX', 'FL', 'Washington', 'Illinois']) {
      expect(getStateRetirementTaxRate(state)).toBe(0);
    }
    expect(getStateTaxRate('Illinois')).toBeGreaterThan(0.04);
  });

  it('is close to the real California tax on $70,000 of distributions', () => {
    // FTB 2025 schedules, 67+: single 70,000 - 5,540 = 64,460 taxable ->
    // 110.79 + 303.70 + 607.52 + 965.40 + 553.44 = 2,540.85, less 2 x 153 credits.
    // Couple: 58,920 taxable -> 221.58 + 607.40 + 255.68 = 1,084.66, less 4 x 153.
    const average = (2_540.85 - 306 + (1_084.66 - 612)) / 2 / 70_000;
    expect(getStateRetirementTaxRate('California')).toBeCloseTo(average, 3);
  });

  it('applies the higher rate before the state\'s qualifying age', () => {
    expect(getStateRetirementTaxRate('Georgia', 61)).toBe(0.037);
    expect(getStateRetirementTaxRate('Georgia', 62)).toBe(0);
    expect(getStateRetirementTaxRate('MS', 45)).toBeGreaterThan(0.02);
    expect(getStateRetirementTaxRate('IL', 45)).toBe(0); // exempt at any age
    expect(getStateRetirementTaxRate('NC', 45)).toBe(getStateRetirementTaxRate('NC'));
  });

  it('taxes investment income without the exclusions for retirement income', () => {
    expect(getStateInvestmentTaxRate('California')).toBe(0.023); // the rate before 65
    expect(getStateInvestmentTaxRate('NC')).toBe(getStateRetirementTaxRate('NC'));
    expect(getStateInvestmentTaxRate('IL')).toBe(0.049); // flat 4.95%, less an exemption
    expect(getStateInvestmentTaxRate('Pennsylvania')).toBe(0.031);
    expect(getStateInvestmentTaxRate('TX')).toBe(0);
    for (const state of ['MS', 'IA', 'CT', 'KY', 'OK', 'GA', 'MI']) {
      expect(getStateInvestmentTaxRate(state)).toBeGreaterThan(getStateRetirementTaxRate(state));
      expect(getStateInvestmentTaxRate(state)).toBeLessThanOrEqual(getStateTaxRate(state));
    }
  });

  it('returns 0 for unknown states', () => {
    expect(getStateTaxRate('Elsewhere')).toBe(0);
    expect(getStateInvestmentTaxRate('Elsewhere')).toBe(0);
    expect(getStateRetirementTaxRate('')).toBe(0);
  });
});
