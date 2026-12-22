// ============================================================================
// One test per rule the year-by-year simulation applies to a plan. Most plans
// here have no inflation, no market return and no state tax, so the expected
// numbers can be worked out by hand from the 2027 tables:
//   standard deduction $16,600 (single), then 10% to $12,800 and 12% above.
// ============================================================================

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { XorShift128 } from '@/engine/monte-carlo';
import { buildSchedule, runFullSimulation, simulatePlan } from '@/engine/projection';
import { STRESS_EVENT_PRESETS } from '@/engine/types';
import type { Assets, Child, FirePlan, Inheritance, YearProjection } from '@/engine/types';
import { createDefaultPlan } from '@/store/defaults';

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-07-11T12:00:00Z'));
});

afterAll(() => {
  vi.useRealTimers();
});

const NO_ASSETS: Partial<Assets> = {
  taxableBrokerage: 0, taxableCostBasisPercent: 1, traditional401k: 0, traditionalIRA: 0,
  rothIRA: 0, rothContributions: 0, hsa: 0, cashSavings: 0, annual401kContribution: 0,
  annualRothContribution: 0, annualTaxableContribution: 0, annualHSAContribution: 0,
};

/** Single, working until 65, with nothing but the $60,000 salary. */
function worker(age: number, change: (plan: FirePlan) => void = () => {}): FirePlan {
  const plan = createDefaultPlan();
  plan.personal.age = age;
  plan.personal.stateEffectiveTaxRate = 0;
  plan.personal.stateRetirementTaxRate = 0;
  plan.income.earnedIncome = 60_000;
  plan.income.annualRaisePercent = 0;
  Object.assign(plan.assets, NO_ASSETS);
  plan.expenses.categories = [];
  plan.housing.ownsHome = false;
  Object.assign(plan.assumptions, {
    simulationMethod: 'fixed', targetRetirementAge: 65, inflationRate: 0,
    healthcareInflationRate: 0, nominalReturnRate: 0, stockAllocation: 1,
  });
  change(plan);
  return plan;
}

/** Retired today, with no income and no healthcare costs unless changed. */
function retiree(age: number, spending: number, change: (plan: FirePlan) => void = () => {}) {
  return worker(age, (plan) => {
    plan.income.earnedIncome = 0;
    plan.assumptions.targetRetirementAge = age;
    plan.expenses.retirementSpendingOverride = spending;
    plan.expenses.retirementHealthcareOverride = 0;
    change(plan);
  });
}

function marry(plan: FirePlan, spouseAge: number, spouseEarnedIncome = 0) {
  plan.personal.filingStatus = 'married';
  plan.personal.spouseAge = spouseAge;
  plan.personal.spouseLifeExpectancy = 95;
  plan.income.spouseEarnedIncome = spouseEarnedIncome;
}

function rowsByAge(plan: FirePlan): Map<number, YearProjection> {
  return new Map(runFullSimulation(plan).projections.map((row) => [row.age, row]));
}

const firstRow = (plan: FirePlan) => runFullSimulation(plan).projections[0];

function inheritance(change: Partial<Inheritance>): Inheritance {
  return {
    id: 'i', description: 'Inheritance', amount: 100_000, expectedAge: 50, probability: 1,
    taxable: false, isRetirementAccount: false, ...change,
  };
}

function child(change: Partial<Child>): Child {
  return {
    id: 'c', name: 'Kid', age: 10, collegeType: 'none', balance529: 0, annual529Contribution: 0,
    gradSchoolHelp: 0, rentSubsidy: 0, carHelp: 0, weddingHelp: 0, downPaymentHelp: 0,
    supportStartAge: 22, supportEndAge: 24, ...change,
  };
}

describe('investment income', () => {
  const investor = (oneOff = 0) => retiree(50, 0, (plan) => {
    plan.assets.taxableBrokerage = 1_000_000;
    plan.assets.taxableCostBasisPercent = 0.5;
    plan.assets.cashSavings = 100_000;
    plan.assumptions.stockAllocation = 0.5;
    if (oneOff > 0) {
      plan.oneOffExpenses = [{
        id: 'o', name: 'Boat', category: 'other', amount: oneOff, age: 51,
        recurring: false, inflationAdjusted: false,
      }];
    }
  });

  it('taxes interest as ordinary income and dividends at gains rates', () => {
    // 4% of $500k in bonds and of $100k in cash; 1.5% of $500k in stocks
    const row = firstRow(investor());
    expect(row.ordinaryIncome).toBe(24_000);
    expect(row.longTermCapitalGains).toBe(7_500);
    // 10% of 24,000 - 16,600; the dividends fall in the 0% bracket
    expect(row.totalTax).toBe(740);
    // Part of the 2% total return on the account, not on top of it
    expect(row.portfolioGrowth).toBe(Math.round(1_000_000 * 0.02 + (100_000 - 740) * 0.04));
  });

  it('adds reinvested interest and dividends to the cost basis', () => {
    const { projections } = runFullSimulation(investor(200_000));
    const [, second] = projections;
    // Basis after a year: $500k + $20k + $7.5k of the $1.02M account
    const fromTaxable = -second.portfolioWithdrawals - projections[0].cashBalance;
    const realized = second.longTermCapitalGains - 1_020_000 * 0.5 * 0.015;
    expect(realized / fromTaxable).toBeCloseTo(1 - 527_500 / 1_020_000, 4);
  });
});

describe('taxes', () => {
  it('taxes retirement income at the state retirement rate', () => {
    const plan = retiree(66, 50_000, (p) => {
      p.assets.traditionalIRA = 1_000_000;
      p.personal.stateEffectiveTaxRate = 0.1;
      p.personal.stateRetirementTaxRate = 0.03;
    });
    const row = firstRow(plan);
    expect(row.stateTax).toBe(Math.round(-row.portfolioWithdrawals * 0.03));
  });

  it('looks the state retirement rate up by age unless one is entered', () => {
    const rates = (entered: number | null) =>
      buildSchedule(retiree(61, 0, (p) => {
        p.personal.stateOfResidence = 'Georgia';
        p.personal.stateRetirementTaxRate = entered;
      })).years.slice(0, 2).map((y) => y.taxInput.stateRetirementRate);
    expect(rates(null)).toEqual([0.037, 0]); // Georgia exempts it from 62
    expect(rates(0.02)).toEqual([0.02, 0.02]);
  });

  it('gives the child tax credit until the year a child turns 17', () => {
    const plan = worker(40, (p) => {
      p.children = [child({ age: 15 })];
    });
    const rows = rowsByAge(plan);
    expect(rows.get(42)!.federalTax - rows.get(41)!.federalTax).toBe(2_300);
  });

  it('deducts only the pre-tax contributions the household can afford', () => {
    const plan = worker(40, (p) => {
      p.assets.annual401kContribution = 20_000;
      p.expenses.categories = [{ name: 'Living', annual: 45_000 }];
    });
    const row = firstRow(plan);
    // With x contributed: 60,000 - 4,590 FICA - 45,000 - x = 10% of 12,800 + 12% of
    // (43,400 - x - 12,800), so 0.88x = 10,410 - 1,280 - 3,672
    expect(row.portfolioContributions).toBe(Math.round(5_458 / 0.88));
    expect(row.ordinaryIncome).toBe(60_000 - row.portfolioContributions);
    expect(row.taxableBalance).toBe(0);

    plan.expenses.categories = [{ name: 'Living', annual: 55_000 }];
    plan.assets.cashSavings = 50_000;
    const overspent = firstRow(plan);
    expect(overspent.portfolioContributions).toBe(0);
    expect(overspent.ordinaryIncome).toBe(62_000); // wages and $2,000 of interest
  });

  it('taxes a retiree\'s investment income at a moderate-income state rate', () => {
    // $4,000 of interest on cash and 1.5% dividends on $1M
    const stateTax = (retirementRate: number | null, state = 'California') =>
      firstRow(retiree(60, 0, (p) => {
        p.personal.stateOfResidence = state;
        p.personal.stateEffectiveTaxRate = 0.065;
        p.personal.stateRetirementTaxRate = retirementRate;
        p.assets.cashSavings = 100_000;
        p.assets.taxableBrokerage = 1_000_000;
      })).stateTax;
    expect(stateTax(null)).toBe(437); // 2.3% of 19,000
    expect(stateTax(null, 'Illinois')).toBe(931); // 4.9%: only retirement income is exempt
    expect(stateTax(0.01)).toBe(190); // an entered rate covers all income
  });

  it('keeps the working-years state rate while anyone works', () => {
    const plan = worker(64, (p) => {
      p.personal.stateEffectiveTaxRate = 0.05;
      p.personal.stateRetirementTaxRate = 0.02;
      p.assets.cashSavings = 100_000;
    });
    expect(firstRow(plan).stateTax).toBe(64_000 * 0.05);
  });

  it('counts a taxable inheritance as ordinary income', () => {
    const row = firstRow(retiree(50, 0, (p) => {
      p.personal.stateRetirementTaxRate = 0.05;
      p.inheritances = [inheritance({ taxable: true })];
    }));
    expect(row.ordinaryIncome).toBe(100_000);
    // 5% of the inheritance and of 1.5% dividends on it
    expect(row.stateTax).toBe(5_075);
  });
});

describe('healthcare', () => {
  it('charges the entered category while anyone works, then the retirement amount', () => {
    const plan = worker(63, (p) => {
      p.expenses.categories = [{ name: 'Healthcare', annual: 4_000, inflationRate: 0.1 }];
      p.expenses.retirementHealthcareOverride = 10_000;
      p.assumptions.healthcareInflationRate = 0.05;
    });
    const rows = rowsByAge(plan);
    expect(rows.get(63)!.healthcare).toBe(4_000);
    expect(rows.get(64)!.healthcare).toBe(4_400);
    expect(rows.get(65)!.healthcare).toBe(11_025);
    expect(rows.get(65)!.livingExpenses).toBe(0);
  });

  // 60-year-old, single: $15,960 poverty level, $17,915 full premium, $5,500 out of pocket
  const FULL_PREMIUM = (703 * 12 * 2.714) / 1.278;
  const earlyRetiree = (spending: number, change: (plan: FirePlan) => void = () => {}) =>
    retiree(60, spending, (p) => {
      p.personal.lifeExpectancy = 60;
      p.expenses.retirementHealthcareOverride = null;
      p.assets.traditionalIRA = 1_000_000;
      change(p);
    });

  it('bases the ACA premium on the income of the same year', () => {
    const row = firstRow(earlyRetiree(35_000));
    const magi = -row.portfolioWithdrawals; // 300-400% of the poverty level
    expect(magi).toBeGreaterThan(3 * 15_960);
    expect(row.healthcare).toBeCloseTo(5_500 + magi * 0.1022, -1);
    expect(row.unfundedExpenses).toBe(0);
    expect(row.portfolioContributions).toBe(0);
  });

  it('settles on one side of the 400% cliff, without a shortfall or a surplus', () => {
    let priorHealthcare = 0;
    const sides = new Set<string>();
    for (let spending = 40_000; spending <= 60_000; spending += 250) {
      const row = firstRow(earlyRetiree(spending));
      const magi = -row.portfolioWithdrawals;
      const overCliff = magi > 4 * 15_960;
      sides.add(String(overCliff));
      const premium = overCliff ? FULL_PREMIUM : magi * 0.1022;
      expect(Math.abs(row.healthcare - 5_500 - premium), `${spending}`).toBeLessThanOrEqual(1);
      expect(row.healthcare).toBeGreaterThanOrEqual(priorHealthcare);
      expect(row.unfundedExpenses).toBe(0);
      expect(row.portfolioContributions).toBeLessThanOrEqual(1);
      priorHealthcare = row.healthcare;
    }
    expect(sides.size).toBe(2);
  });

  it('charges the full price below 138% of the poverty level unless Medicaid is assumed', () => {
    const lowIncome = (assumeMedicaid: boolean) => firstRow(earlyRetiree(0, (p) => {
      p.assets.traditionalIRA = 0;
      p.assets.rothIRA = 1_000_000;
      p.assumptions.assumeMedicaid = assumeMedicaid;
    }));
    expect(lowIncome(false).healthcare).toBe(Math.round(5_500 + FULL_PREMIUM));
    expect(lowIncome(true).healthcare).toBe(Math.round(5_500 + FULL_PREMIUM * 0.1));
  });

  it('keeps the rest invested when paying the full price brings income into the subsidy range', () => {
    // $5,500 plus a subsidized premium is under $22,025 (138%), the full price is over
    const row = firstRow(earlyRetiree(5_000));
    const magi = -row.portfolioWithdrawals;
    expect(magi).toBeGreaterThan(1.38 * 15_960);
    expect(row.healthcare).toBeLessThan(5_500 + magi * 0.09);
    expect(row.unfundedExpenses).toBe(0);
    expect(row.portfolioContributions).toBeGreaterThan(10_000);
  });

  it('sets Medicare surcharges from the income of two years earlier', () => {
    const plan = retiree(68, 0, (p) => {
      p.expenses.retirementHealthcareOverride = null;
      p.assets.traditionalIRA = 1_000_000;
      p.oneOffExpenses = [{
        id: 'o', name: 'Gift', category: 'other', amount: 90_000, age: 69,
        recurring: false, inflationAdjusted: false,
      }];
    });
    const rows = rowsByAge(plan);
    // Over $112,000 of income at 69: $83.70 + $15.40 a month at 71
    expect(rows.get(69)!.ordinaryIncome).toBeGreaterThan(112_000);
    expect(rows.get(70)!.healthcare).toBe(rows.get(69)!.healthcare);
    expect(rows.get(71)!.healthcare - rows.get(70)!.healthcare).toBeCloseTo(99.1 * 12, -1);
    expect(rows.get(72)!.healthcare).toBe(rows.get(70)!.healthcare);
  });

  it('covers children in the modeled cost', () => {
    const withChild = (age: number) => firstRow(earlyRetiree(300_000, (p) => {
      p.children = [child({ age })];
    })).healthcare;
    // $700 out of pocket and 0.765 / 1.278 of the age-40 premium
    expect(withChild(5) - withChild(30)).toBeCloseTo(700 + (703 * 12 * 0.765) / 1.278, -1);
  });
});

describe('Social Security', () => {
  // $60,000 over 35 years is a PIA of $2,377.20 a month (social-security.test.ts)
  const FULL_PIA = 2_377.2 * 12;

  it('counts only years worked: retiring at 50 leaves 28 of 35', () => {
    const rows = rowsByAge(worker(40, (p) => {
      p.assumptions.targetRetirementAge = 50;
    }));
    // $48,000 average, $4,000 a month: 90% of 1,340 + 32% of 2,660 = 2,057.20
    expect(rows.get(66)!.socialSecurity).toBe(0);
    expect(rows.get(67)!.socialSecurity).toBeCloseTo(2_057.2 * 12, 0);
  });

  it('pays a retiree from the entered work history', () => {
    const row = rowsByAge(retiree(66, 0, (p) => {
      p.income.yearsWorked = 35;
      p.income.averagePastEarnings = 60_000;
    })).get(67)!;
    expect(row.socialSecurity).toBeCloseTo(FULL_PIA, 0);
  });

  it('follows real raises, income changes and lost income', () => {
    const benefit = (change: (p: FirePlan) => void) => rowsByAge(worker(50, (p) => {
      p.income.yearsWorked = 0;
      p.assumptions.targetRetirementAge = 67;
      change(p);
    })).get(67)!.socialSecurity;
    const flat = benefit(() => {}); // 17 years at $60,000
    // 1,206 + 32% of (60,000 x 17 / 35 / 12 - 1,340)
    expect(flat / 12).toBeCloseTo(1_206 + 0.32 * (2_428.57 - 1_340), 0);
    // Half the pay from 60 on: 13.5 full years
    const halved = benefit((p) => {
      p.income.incomeChanges = [{ age: 60, newIncome: 30_000, description: 'Part time' }];
    });
    expect(halved / 12).toBeCloseTo(1_206 + 0.32 * (1_928.57 - 1_340), 0);
    // Three years without income: 14 years
    const lost = benefit((p) => {
      p.stressEvents = [{
        ...STRESS_EVENT_PRESETS.aiDisruption, id: 's', startAge: 55, enabled: true,
        marketDropPercent: 0, inflationSpike: 0, extraExpenseAnnual: 0,
      }];
    });
    expect(lost / 12).toBeCloseTo(1_206 + 0.32 * (2_000 - 1_340), 0);
    // Raises that only match inflation change nothing in today's dollars
    const indexed = buildSchedule(worker(50, (p) => {
      p.income.yearsWorked = 0;
      p.assumptions.targetRetirementAge = 67;
      p.income.annualRaisePercent = 0.03;
      p.assumptions.inflationRate = 0.03;
    })).years[17];
    expect(indexed.ss.primary / indexed.priceIndex).toBeCloseTo(flat, 0);
  });

  it('tops up either spouse to half of the other\'s PIA once both have claimed', () => {
    const couple = (primaryEarns: boolean) => rowsByAge(retiree(66, 0, (p) => {
      marry(p, 64);
      p.income.yearsWorked = p.income.spouseYearsWorked = 35;
      p.income.averagePastEarnings = primaryEarns ? 60_000 : 0;
      p.income.spouseAveragePastEarnings = primaryEarns ? 0 : 60_000;
    }));
    const primaryEarner = couple(true);
    expect(primaryEarner.get(67)!.socialSecurity).toBeCloseTo(FULL_PIA, 0);
    expect(primaryEarner.get(68)!.spouseSocialSecurity).toBe(0); // 66, claims at 67
    expect(primaryEarner.get(69)!.spouseSocialSecurity).toBeCloseTo(FULL_PIA / 2, 0);
    const spouseEarner = couple(false);
    expect(spouseEarner.get(68)!.socialSecurity).toBe(0); // the spouse has not claimed
    expect(spouseEarner.get(69)!.socialSecurity).toBeCloseTo(FULL_PIA / 2, 0);
  });

  it('pays the survivor the larger benefit, not both', () => {
    const rows = rowsByAge(retiree(66, 0, (p) => {
      marry(p, 66);
      p.personal.lifeExpectancy = 70;
      p.income.yearsWorked = p.income.spouseYearsWorked = 35;
      p.income.averagePastEarnings = 60_000;
      p.income.spouseAveragePastEarnings = 40_000;
    }));
    // $3,333.33 a month: 1,206 + 32% of 1,993.33 = 1,843.86
    expect(rows.get(70)!.spouseSocialSecurity).toBeCloseTo(1_843.8 * 12, 0);
    expect(rows.get(71)!.socialSecurity).toBe(0);
    expect(rows.get(71)!.spouseSocialSecurity).toBeCloseTo(FULL_PIA, 0);
  });

  it('withholds benefits from early claimers who work and restores them at 67', () => {
    const claimAt62 = (earnedIncome: number) => rowsByAge(worker(62, (p) => {
      p.income.earnedIncome = earnedIncome;
      p.income.socialSecurityAge = 62;
      p.income.estimatedSSBenefit = 2_000;
      p.assumptions.targetRetirementAge = 70;
    }));
    // Half of the wages above $25,560
    expect(claimAt62(35_560).get(62)!.socialSecurity).toBe(19_000);
    // All five years withheld: as if first claimed at 67, without the 30% reduction
    const highEarner = claimAt62(100_000);
    expect(highEarner.get(66)!.socialSecurity).toBe(0);
    expect(highEarner.get(67)!.socialSecurity).toBeCloseTo(24_000 / 0.7, 0);
  });

  it('derives the PIA behind an entered benefit for the spouse\'s top-up', () => {
    const row = rowsByAge(retiree(66, 0, (p) => {
      marry(p, 66);
      p.income.socialSecurityAge = 62;
      p.income.estimatedSSBenefit = 1_400; // 70% of 2,000
    })).get(67)!;
    expect(row.socialSecurity).toBe(16_800);
    expect(row.spouseSocialSecurity).toBe(12_000);
  });
});

describe('withdrawals', () => {
  it('spends Roth contributions before penalized traditional money', () => {
    const row = firstRow(retiree(50, 40_000, (p) => {
      p.assets.traditional401k = 100_000;
      p.assets.rothIRA = 100_000;
      p.assets.rothContributions = 60_000;
    }));
    expect(row.totalTax).toBe(0);
    expect(row.traditionalBalance).toBe(100_000);
    expect(row.rothBalance).toBe(60_000);
  });

  it('taxes and penalizes early Roth earnings', () => {
    const row = firstRow(retiree(50, 30_000, (p) => {
      p.assets.rothIRA = 200_000;
      p.assets.rothContributions = 10_000;
    }));
    // W = 30,000 + 10% x (W - 10,000) + 10% x (W - 10,000 - 16,600)
    expect(-row.portfolioWithdrawals).toBe(32_925);
    expect(row.ordinaryIncome).toBe(22_925);
  });

  it('applies the Rule of 55 to 401(k) money only', () => {
    const withdrawn = (retiredAt: number, account: 'traditional401k' | 'traditionalIRA') =>
      -rowsByAge(retiree(56, 40_000, (p) => {
        p.assumptions.targetRetirementAge = retiredAt;
        p.assets[account] = 500_000;
      })).get(56)!.portfolioWithdrawals;
    // W = 40,000 + 1,280 + 12% x (W - 29,400), plus 10% x W when penalized
    const free = Math.round(37_752 / 0.88);
    const penalized = Math.round(37_752 / 0.78);
    expect(withdrawn(55, 'traditional401k')).toBe(free);
    expect(withdrawn(54, 'traditional401k')).toBe(penalized);
    expect(withdrawn(55, 'traditionalIRA')).toBe(penalized);
  });

  it('pays qualified healthcare from the HSA tax-free, before 65 too', () => {
    const row = firstRow(retiree(60, 30_000, (p) => {
      p.expenses.retirementHealthcareOverride = null;
      p.assets.hsa = 50_000;
      p.assets.traditionalIRA = 500_000;
    }));
    // $5,500 out of pocket comes from the HSA; the ACA premium does not
    expect(row.hsaBalance).toBe(44_500);
    expect(row.ordinaryIncome).toBe(500_000 - row.traditionalBalance);
    expect(row.unfundedExpenses).toBe(0);
  });

  it('taxes other HSA use, with a 20% penalty before 65', () => {
    const spend = (age: number) => firstRow(retiree(age, 10_000, (p) => {
      p.assets.hsa = 100_000;
    }));
    expect(spend(70).ordinaryIncome).toBe(10_000);
    expect(spend(70).totalTax).toBe(0);
    expect(spend(60).ordinaryIncome).toBe(12_500); // W = 10,000 + 20% x W
    expect(spend(60).totalTax).toBe(2_500);
  });
});

describe('inherited retirement accounts', () => {
  it('pay out in ten equal parts from the next year, without a penalty', () => {
    const rows = rowsByAge(retiree(48, 0, (p) => {
      p.inheritances = [inheritance({ isRetirementAccount: true })];
    }));
    expect(rows.get(50)!.traditionalBalance).toBe(100_000);
    expect(rows.get(50)!.ordinaryIncome).toBe(0);
    for (let age = 51; age <= 60; age++) {
      expect(rows.get(age)!.traditionalBalance).toBe((60 - age) * 10_000);
      expect(rows.get(age)!.portfolioWithdrawals).toBe(-10_000);
      expect(rows.get(age)!.totalTax).toBe(0); // below the standard deduction
    }
  });

  it('can be drawn faster when needed, before penalized accounts', () => {
    const row = rowsByAge(retiree(50, 14_000, (p) => {
      p.assets.cashSavings = 14_000;
      p.assets.traditionalIRA = 100_000;
      p.inheritances = [
        inheritance({ id: 'a', isRetirementAccount: true }),
        inheritance({ id: 'b', isRetirementAccount: true, amount: 50_000 }),
      ];
    })).get(51)!;
    // $15,000 is due anyway; $1,000 of it stays invested
    expect(row.portfolioWithdrawals).toBe(-15_000);
    expect(row.traditionalBalance).toBe(235_000);
    expect(row.taxableBalance).toBe(1_000);
  });

  it('use the survivor\'s age for RMDs and early withdrawals after a death', () => {
    const rows = rowsByAge(retiree(78, 20_000, (p) => {
      marry(p, 57);
      p.personal.lifeExpectancy = 80;
      p.assumptions.targetRetirementAge = 54;
      p.assets.traditionalIRA = 1_000_000;
    }));
    expect(rows.get(80)!.portfolioWithdrawals).toBeLessThan(-40_000); // RMD at 80
    expect(rows.get(81)!.spouseAge).toBe(60);
    expect(rows.get(81)!.portfolioWithdrawals).toBeGreaterThan(-25_000); // 60: no RMD, no penalty

    const younger = rowsByAge(retiree(70, 20_000, (p) => {
      marry(p, 52);
      p.personal.lifeExpectancy = 70;
      p.assets.traditionalIRA = 1_000_000;
    }));
    // 53 after the death: W = 20,000 + 10% x W + 10% x (W - 16,600)
    expect(younger.get(70)!.portfolioWithdrawals).toBe(-20_000);
    expect(younger.get(71)!.portfolioWithdrawals).toBe(-22_925);
  });
});

describe('amounts in today\'s dollars', () => {
  it('raises inheritances, downsize proceeds and income changes with prices', () => {
    const plan = worker(40, (p) => {
      p.assumptions.inflationRate = 0.03;
      p.income.annualRaisePercent = 0.05;
      p.income.incomeChanges = [{ age: 50, newIncome: 80_000, description: 'Promotion to $80k' }];
      p.inheritances = [inheritance({ expectedAge: 50 })];
      Object.assign(p.housing, {
        ownsHome: true, planToDownsize: true, downsizeAge: 50, downsizeProceedsNet: 200_000,
      });
    });
    const index = 1.03 ** 10;
    const rows = rowsByAge(plan);
    expect(rows.get(50)!.inheritanceReceived).toBe(Math.round(100_000 * index));
    expect(rows.get(50)!.lumpSumAdditions).toBe(Math.round(300_000 * index));
    expect(rows.get(50)!.earnedIncome).toBe(Math.round(80_000 * index));
    expect(rows.get(52)!.earnedIncome).toBe(Math.round(80_000 * index * 1.05 ** 2));

    // Event text ends with the amount in the dollars of that year
    const lastAmount = (text: string) => {
      const event = rows.get(50)!.events.find((e) => e.includes(text))!;
      return event.match(/\$[\d,]+/g)!.at(-1);
    };
    expect(lastAmount('Income changed')).toBe('$107,513'); // 80,000 x 1.3439
    expect(lastAmount('Inheritance')).toBe('$134,392');
    expect(lastAmount('Downsized')).toBe('$268,783');
  });
});

describe('housing', () => {
  it('charges rent in full, whatever the retirement spending or strategy', () => {
    const rows = rowsByAge(worker(63, (p) => {
      p.housing.annualRent = 24_000;
      p.assets.cashSavings = 1_000_000;
      p.assumptions.inflationRate = 0.03;
      p.assumptions.withdrawalStrategy = 'vpw';
      p.expenses.retirementSpendingPercent = 50;
    }));
    expect(rows.get(63)!.housing).toBe(24_000);
    expect(rows.get(70)!.housing).toBe(Math.round(24_000 * 1.03 ** 7));
  });

  it('ends the mortgage and shrinks upkeep on downsizing, for owners only', () => {
    const plan = worker(40, (p) => {
      Object.assign(p.housing, {
        ownsHome: true, homeValue: 500_000, propertyTaxRate: 0.01, homeInsurance: 2_000,
        maintenanceAnnual: 8_000, monthlyMortgagePayment: 1_000, mortgageYearsLeft: 20,
        planToDownsize: true, downsizeAge: 45, downsizeHomeValue: 300_000,
        downsizeProceedsNet: 100_000,
      });
    });
    const rows = rowsByAge(plan);
    expect(rows.get(44)!.housing).toBe(5_000 + 10_000 + 12_000);
    expect(rows.get(45)!.housing).toBe(3_000 + 6_000);
    expect(rows.get(60)!.events).not.toContain('Mortgage paid off');

    plan.housing.ownsHome = false;
    expect(rowsByAge(plan).get(45)!.lumpSumAdditions).toBe(0);
  });
});

describe('household retirement', () => {
  it('counts a spouse without earned income as retired', () => {
    const retired = (spouseIncome: number) => firstRow(retiree(60, 0, (p) => {
      marry(p, 50, spouseIncome);
    })).isRetired;
    expect(retired(0)).toBe(true);
    expect(retired(50_000)).toBe(false);
  });

  it('retires the household when its only worker dies', () => {
    const rows = rowsByAge(worker(50, (p) => {
      marry(p, 50);
      p.personal.lifeExpectancy = 55;
    }));
    expect(rows.get(55)!.isRetired).toBe(false);
    expect(rows.get(56)!.isRetired).toBe(true);
  });
});

describe('financial independence', () => {
  it('counts retirement spending, not working-years spending, from the start', () => {
    const fireAge = (change: (plan: FirePlan) => void) => runFullSimulation(worker(40, (p) => {
      p.income.earnedIncome = 200_000;
      p.assumptions.targetRetirementAge = 55;
      p.assets.taxableBrokerage = 1_100_000;
      p.expenses.categories = [{ name: 'Living', annual: 100_000 }];
      p.expenses.retirementHealthcareOverride = 0;
      change(p);
    })).fireAge;
    // At 4%: $40,000 needs $1.0M, $100,000 needs $2.5M
    expect(fireAge((p) => { p.expenses.retirementSpendingOverride = 40_000; })).toBe(40);
    expect(fireAge((p) => { p.expenses.retirementSpendingPercent = 40; })).toBe(40);
    expect(fireAge(() => {})).not.toBe(40);
  });
});

describe('children', () => {
  it('saves the entered 529 amount until college, from available cash only', () => {
    const plan = worker(40, (p) => {
      p.children = [child({ age: 15, collegeType: 'inStatePublic', annual529Contribution: 3_000 })];
      p.assumptions.inflationRate = 0.03;
    });
    const rows = rowsByAge(plan);
    expect([40, 41, 42, 43].map((age) => rows.get(age)!.contributions529)).toEqual([
      3_000, 3_090, Math.round(3_000 * 1.03 ** 2), 0,
    ]);
    // Three contributions with 6% growth pay the first $28,000 x 1.03^3 bill
    const saved = 3_000 * 1.06 ** 3 + 3_090 * 1.06 ** 2 + 3_000 * 1.03 ** 2 * 1.06;
    expect(rows.get(43)!.educationFromPocket).toBeCloseTo(28_000 * 1.03 ** 3 - saved, -1);

    plan.expenses.categories = [{ name: 'Living', annual: 60_000 }];
    plan.assets.cashSavings = 100_000;
    expect(firstRow(plan).contributions529).toBe(0);
  });

  it('returns unused 529 money to the portfolio after college', () => {
    const rows = rowsByAge(retiree(50, 0, (p) => {
      p.children = [child({ age: 21, collegeType: 'inStatePublic', balance529: 100_000 })];
    }));
    expect(rows.get(50)!.lumpSumAdditions).toBe(0);
    expect(rows.get(51)!.lumpSumAdditions).toBe(Math.round(72_000 * 1.06));
    expect(rows.get(51)!.taxableBalance).toBe(Math.round(72_000 * 1.06));
    expect(rows.get(52)!.lumpSumAdditions).toBe(0);
  });

  it('names unnamed children by their position in event text', () => {
    const rows = rowsByAge(worker(40, (p) => {
      p.children = [
        child({ id: 'a', name: '', age: 17, collegeType: 'inStatePublic', carHelp: 5_000 }),
        child({ id: 'b', name: '', age: 17, collegeType: 'inStatePublic' }),
        child({ id: 'c', name: 'Kim', age: 17, collegeType: 'inStatePublic' }),
      ];
    }));
    expect(rows.get(41)!.events).toEqual([
      'Child 1 in college', 'Child 2 in college', 'Kim in college',
    ]);
    expect(rows.get(46)!.events).toContain('Child 1: car help $5,000');
  });

  it('pays wedding help at 28 even when support has ended', () => {
    const rows = rowsByAge(worker(40, (p) => {
      p.children = [child({ age: 20, weddingHelp: 20_000, supportEndAge: 24 })];
    }));
    expect(rows.get(48)!.childSupport).toBe(20_000);
  });
});

// ---------------------------------------------------------------------------
// Money conservation over randomly drawn plans and markets
// ---------------------------------------------------------------------------

describe('money conservation', () => {
  function randomPlan(rng: XorShift128): FirePlan {
    const plan = createDefaultPlan();
    const upTo = (max: number) => (rng.next() < 0.3 ? 0 : rng.next() * max);
    const chance = (p: number) => rng.next() < p;
    const years = (min: number, max: number) => min + Math.floor(rng.next() * (max - min + 1));
    const { personal, income, assets, assumptions, housing } = plan;

    personal.age = years(25, 74);
    personal.lifeExpectancy = years(75, 100);
    if (chance(0.5)) {
      marry(plan, years(25, 74), upTo(150_000));
      personal.spouseLifeExpectancy = years(75, 100);
    }
    income.earnedIncome = upTo(250_000);
    income.averagePastEarnings = upTo(120_000);
    income.socialSecurityAge = years(62, 70);
    income.pension = upTo(30_000);
    Object.assign(assets, {
      taxableBrokerage: upTo(1.5e6), taxableCostBasisPercent: rng.next(),
      traditional401k: upTo(1e6), traditionalIRA: upTo(1e6), rothIRA: upTo(6e5),
      rothContributions: upTo(3e5), hsa: upTo(1e5), cashSavings: upTo(3e5),
    });
    assumptions.targetRetirementAge = years(45, 70);
    assumptions.withdrawalStrategy =
      (['constant', 'percentOfPortfolio', 'guardrails', 'vpw'] as const)[years(0, 3)];
    assumptions.assumeMedicaid = chance(0.5);
    assumptions.useGlidePath = chance(0.3);
    housing.ownsHome = chance(0.5);
    housing.annualRent = upTo(40_000);
    housing.planToDownsize = chance(0.3);
    housing.downsizeAge = personal.age + years(0, 20);
    housing.downsizeProceedsNet = upTo(300_000);
    plan.children = Array.from({ length: years(0, 2) }, (_, i) => child({
      id: `c${i}`, age: years(0, 24), collegeType: chance(0.7) ? 'private' : 'none',
      balance529: upTo(80_000), annual529Contribution: upTo(8_000), weddingHelp: upTo(20_000),
      rentSubsidy: upTo(30_000),
    }));
    plan.inheritances = Array.from({ length: years(0, 2) }, (_, i) => inheritance({
      id: `i${i}`, amount: upTo(500_000), expectedAge: personal.age + years(0, 25),
      taxable: chance(0.4), isRetirementAccount: chance(0.5),
    }));
    plan.stressEvents = Object.values(STRESS_EVENT_PRESETS)
      .filter(() => chance(0.2))
      .map((preset, i) => ({
        ...preset, id: `s${i}`, enabled: true, startAge: personal.age + years(0, 30),
      }));
    return plan;
  }

  it('accounts for every dollar, and only reports a shortfall when nothing is left', () => {
    const rng = new XorShift128(1);
    const near = (a: number, b: number, tolerance: number, label: string) => {
      if (!(Math.abs(a - b) <= tolerance)) expect.fail(`${label}: ${a} vs ${b}`);
    };
    for (let n = 0; n < 400; n++) {
      const schedule = buildSchedule(randomPlan(rng));
      const market = {
        stock: schedule.years.map(() => 0.07 + 0.17 * rng.nextGaussian()),
        bond: schedule.years.map(() => 0.04 + 0.06 * rng.nextGaussian()),
      };
      const rows: YearProjection[] = [];
      simulatePlan(schedule, market, schedule.plan.inheritances.map(() => 1), { rows });

      rows.forEach((r, i) => {
        const label = `plan ${n}, age ${r.age}`;
        // Cash flow: rounding of up to a dozen fields
        near(
          r.totalIncome - r.inheritanceReceived + r.unfundedExpenses,
          r.totalExpenses + r.totalTax + r.portfolioContributions + r.contributions529,
          4, `${label}, cash`,
        );
        // Portfolio: start + flows + growth = end = next start = sum of accounts
        near(
          r.portfolioStart + r.lumpSumAdditions + r.portfolioContributions +
            r.portfolioWithdrawals + r.portfolioGrowth,
          r.portfolioEnd, 4, `${label}, portfolio`,
        );
        if (i > 0) near(rows[i - 1].portfolioEnd, r.portfolioStart, 1, `${label}, carry-over`);
        const balances = [
          r.taxableBalance, r.traditionalBalance, r.rothBalance, r.hsaBalance, r.cashBalance,
        ];
        near(balances.reduce((a, b) => a + b), r.portfolioEnd, 3, `${label}, accounts`);
        near(Math.min(0, ...balances), 0, 0, `${label}, negative balance`);
        if (r.unfundedExpenses > 0) near(r.portfolioEnd, 0, 1, `${label}, unspent money`);
      });
    }
  });
});
