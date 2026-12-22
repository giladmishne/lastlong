// ============================================================================
// Withdrawal strategies (D1): deterministic semantics + per-trial Monte Carlo.
//
// Strategies govern the DISCRETIONARY living-expense bucket in retirement
// (YearProjection.livingExpenses); healthcare, housing, taxes, etc. stay as
// modeled. See projection.ts "WITHDRAWAL STRATEGY (D1)".
// ============================================================================

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runFullSimulation } from '@/engine/projection';
import type { FirePlan, StressEvent, YearProjection } from '@/engine/types';
import { createDefaultPlan } from '@/store/defaults';

// Freeze time like projection.test.ts: the engine derives the start year and
// birth years from new Date().
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-07-11T12:00:00Z'));
});

afterAll(() => {
  vi.useRealTimers();
});

// Small synthetic plan: already retired at 66, single, $1M taxable at 100%
// cost basis (so LTCG taxes stay ~0), no SS/pension/housing/children -> the
// only flows are discretionary living expenses, healthcare, and taxes.
function retiredPlan(): FirePlan {
  const plan = createDefaultPlan();
  plan.assumptions.simulationMethod = 'fixed';
  plan.assumptions.targetRetirementAge = 60;
  plan.personal.age = 66;
  plan.personal.lifeExpectancy = 85;
  plan.income.earnedIncome = 0; // auto-calculated SS benefit is 0 too
  plan.assets.taxableBrokerage = 1_000_000;
  plan.assets.taxableCostBasisPercent = 1;
  plan.assets.traditional401k = 0;
  plan.assets.traditionalIRA = 0;
  plan.assets.rothIRA = 0;
  plan.assets.rothContributions = 0;
  plan.assets.hsa = 0;
  plan.assets.cashSavings = 0;
  plan.assets.annual401kContribution = 0;
  plan.assets.annualRothContribution = 0;
  plan.assets.annualTaxableContribution = 0;
  plan.assets.annualHSAContribution = 0;
  plan.expenses.categories = [{ name: 'Living', annual: 40_000 }];
  plan.expenses.totalAnnual = 40_000;
  plan.expenses.retirementSpendingPercent = 100;
  plan.housing.ownsHome = false;
  return plan;
}

function permanentCrash(startAge: number, marketDropPercent: number): StressEvent {
  return {
    id: 'crash',
    type: 'recession',
    name: 'Crash',
    description: '',
    marketDropPercent,
    incomeLossPercent: 0,
    incomeLossDurationYears: 0,
    extraExpenseAnnual: 0,
    extraExpenseDurationYears: 0,
    inflationSpike: 0,
    recoveryYears: 0, // permanent drop: no catch-up returns
    startAge,
    enabled: true,
  };
}

// Discretionary spending in today's dollars (uses the stress-aware index)
function realDiscretionary(p: YearProjection): number {
  return p.livingExpenses / p.priceIndex;
}

describe('deterministic withdrawal strategies', () => {
  it('percentOfPortfolio: discretionary tracks withdrawalRate x start-of-year balance', () => {
    const plan = retiredPlan();
    plan.assumptions.withdrawalStrategy = 'percentOfPortfolio';
    plan.assumptions.withdrawalRate = 0.04;

    const { projections } = runFullSimulation(plan);
    expect(projections.length).toBe(20);
    for (const p of projections) {
      expect(Math.abs(p.livingExpenses - 0.04 * p.portfolioStart)).toBeLessThanOrEqual(2);
    }
  });

  it('guardrails: cuts discretionary 10% after a crash pushes the rate above the band', () => {
    const plan = retiredPlan();
    plan.assumptions.withdrawalStrategy = 'guardrails';
    plan.stressEvents = [permanentCrash(70, -50)];

    const { projections } = runFullSimulation(plan);
    const byAge = new Map(projections.map((p) => [p.age, p]));

    // Before the crash the rate stays inside the band: discretionary is only
    // inflation-adjusted (constant in real terms, within $1 rounding noise)
    const real66 = realDiscretionary(byAge.get(66)!);
    const real70 = realDiscretionary(byAge.get(70)!);
    expect(Math.abs(real70 - real66)).toBeLessThan(1);

    // The year after the 50% drop, the would-be rate exceeds 1.2x initial ->
    // 10% cut relative to the inflation-adjusted prior year
    const real71 = realDiscretionary(byAge.get(71)!);
    expect(real71 / real70).toBeCloseTo(0.9, 3);
  });

  it('guardrails: raises discretionary 10% after strong growth drops the rate below the band', () => {
    const plan = retiredPlan();
    plan.assumptions.withdrawalStrategy = 'guardrails';
    plan.assumptions.nominalReturnRate = 0.12; // boom: rate falls below 0.8x initial
    plan.personal.lifeExpectancy = 95;

    const { projections } = runFullSimulation(plan);
    const ratios = projections
      .slice(1)
      .map((p, i) => realDiscretionary(p) / realDiscretionary(projections[i]));
    expect(ratios.some((r) => Math.abs(r - 1.1) < 0.001)).toBe(true);
    // and it never cuts in a pure boom
    expect(ratios.every((r) => r > 0.999)).toBe(true);
  });

  it('guardrails: a one-off cost in the first retirement year does not disable cuts', () => {
    const plan = retiredPlan();
    plan.assumptions.withdrawalStrategy = 'guardrails';
    plan.oneOffExpenses = [{
      id: 'roof', name: 'Roof', category: 'homeRenovation', amount: 100_000,
      age: 66, recurring: false, inflationAdjusted: false,
    }];
    plan.stressEvents = [permanentCrash(70, -50)];

    const byAge = new Map(runFullSimulation(plan).projections.map((p) => [p.age, p]));
    expect(realDiscretionary(byAge.get(71)!)).toBeLessThan(
      0.95 * realDiscretionary(byAge.get(66)!),
    );
  });

  it('guardrails: required distributions do not cut spending', () => {
    // A pension covers nearly everything, so RMDs from a large IRA are far more
    // than is needed, and their tax and Medicare surcharges exceed the spending
    // the portfolio has to cover
    const spending = (change: (plan: FirePlan) => void) => {
      const plan = retiredPlan();
      plan.personal.age = 65;
      plan.personal.lifeExpectancy = 95;
      plan.income.pension = 50_000;
      plan.income.pensionStartAge = 65;
      plan.assets.taxableBrokerage = 0;
      plan.expenses.retirementSpendingOverride = 50_000;
      plan.assumptions.withdrawalStrategy = 'guardrails';
      plan.assumptions.stockAllocation = 1;
      change(plan);
      const { projections } = runFullSimulation(plan);
      expect(projections.at(-1)!.portfolioEnd).toBeGreaterThan(5_000_000);
      return projections.map(realDiscretionary);
    };
    for (const healthcare of [6_000, null]) {
      const lowest = Math.min(...spending((plan) => {
        plan.assets.traditionalIRA = 2_000_000;
        plan.expenses.retirementHealthcareOverride = healthcare;
      }));
      expect(lowest).toBeGreaterThan(49_999);
    }
    // The same for ten-year payouts from an inherited account
    const inherited = spending((plan) => {
      plan.assets.rothIRA = plan.assets.rothContributions = 2_000_000;
      plan.expenses.retirementHealthcareOverride = 6_000;
      plan.inheritances = [{
        id: 'i', description: 'IRA', amount: 2_000_000, expectedAge: 66,
        probability: 1, taxable: false, isRetirementAccount: true,
      }];
    });
    expect(Math.min(...inherited)).toBeGreaterThan(49_999);
  });

  it('vpw: draws a rising share of the portfolio and empties it by endAge', () => {
    const plan = retiredPlan();
    plan.assumptions.withdrawalStrategy = 'vpw';

    const { projections } = runFullSimulation(plan);
    const shares = projections.map((p) => -p.portfolioWithdrawals / p.portfolioStart);
    for (let i = 1; i < shares.length; i++) {
      expect(shares[i]).toBeGreaterThan(shares[i - 1]);
    }

    // First share: annuity-due over 20 years at the real return of a 75/25
    // blend of 7% stocks and 4% bonds with 3% inflation
    const real = (1 + 0.75 * 0.07 + 0.25 * 0.04) / 1.03 - 1;
    let annuityDue = 0;
    for (let k = 0; k < 20; k++) annuityDue += Math.pow(1 + real, -k);
    expect(shares[0]).toBeCloseTo(1 / annuityDue, 4);

    const last = projections[projections.length - 1];
    expect(last.portfolioEnd).toBeLessThanOrEqual(2);
  });

  it('vpw: pays housing, healthcare and taxes before living expenses in the final year', () => {
    const plan = retiredPlan();
    plan.assumptions.withdrawalStrategy = 'vpw';
    plan.housing.ownsHome = true;
    plan.assets.traditional401k = 1_000_000; // the last withdrawal is heavily taxed

    const { projections, successRate } = runFullSimulation(plan);
    expect(projections.filter((p) => p.unfundedExpenses > 0)).toEqual([]);
    expect(successRate).toBe(1);

    const last = projections[projections.length - 1];
    expect(last.housing).toBeGreaterThan(0);
    expect(last.totalTax).toBeGreaterThan(0);
    expect(last.livingExpenses).toBeGreaterThan(0);
    const spent = last.livingExpenses + last.housing + last.healthcare + last.totalTax;
    expect(Math.abs(spent - last.portfolioStart)).toBeLessThanOrEqual(3);
  });

  it('never spends a negative amount when fixed needs exceed the vpw draw', () => {
    const plan = retiredPlan();
    plan.assumptions.withdrawalStrategy = 'vpw';
    plan.assets.taxableBrokerage = 50_000;
    for (const p of runFullSimulation(plan).projections) {
      expect(p.livingExpenses).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('Monte Carlo withdrawal strategies (per-trial)', () => {
  it('is same-seed reproducible for every balance-dependent strategy', () => {
    for (const strategy of ['percentOfPortfolio', 'guardrails', 'vpw'] as const) {
      const plan = retiredPlan();
      plan.assumptions.simulationMethod = 'monteCarlo';
      plan.assumptions.monteCarloTrials = 500;
      plan.assumptions.withdrawalStrategy = strategy;

      const first = runFullSimulation(plan);
      const second = runFullSimulation(plan);
      expect(second.monteCarloResults).toEqual(first.monteCarloResults);

      // Percentile rows stay aligned with the projection's calendar years
      const mc = first.monteCarloResults!;
      expect(mc.percentilePortfolios).toHaveLength(first.projections.length);
      expect(mc.percentilePortfolios[0].year).toBe(first.projections[0].year);
    }
  });

  it('adaptive spending improves success vs constant on a marginal plan', () => {
    const base = retiredPlan();
    base.assumptions.simulationMethod = 'monteCarlo';
    base.assumptions.monteCarloTrials = 2_000;
    base.expenses.categories = [{ name: 'Living', annual: 55_000 }]; // ~6%+ total outflow
    base.expenses.totalAnnual = 55_000;
    base.assumptions.withdrawalRate = 0.055;

    const constantPlan = structuredClone(base);
    constantPlan.assumptions.withdrawalStrategy = 'constant';
    const adaptivePlan = structuredClone(base);
    adaptivePlan.assumptions.withdrawalStrategy = 'percentOfPortfolio';

    const constant = runFullSimulation(constantPlan);
    const adaptive = runFullSimulation(adaptivePlan);

    // The plan must actually be marginal for the comparison to mean anything
    expect(constant.successRate).toBeLessThan(0.95);
    expect(adaptive.successRate).toBeGreaterThan(constant.successRate);
  });

  it('taxes each trial on its own withdrawals: $3M taxable with vpw is nearly always funded', () => {
    const plan = retiredPlan();
    plan.personal.age = 60;
    plan.personal.lifeExpectancy = 95;
    plan.housing.ownsHome = true;
    plan.assets.taxableBrokerage = 3_000_000;
    plan.assets.taxableCostBasisPercent = 0.6;
    plan.assumptions.simulationMethod = 'monteCarlo';
    plan.assumptions.monteCarloTrials = 500;
    plan.assumptions.withdrawalStrategy = 'vpw';
    expect(runFullSimulation(plan).successRate).toBeGreaterThan(0.95);
  });

  it('guardrails keep working when a lump sum lands in the first retirement year', () => {
    const plan = retiredPlan();
    plan.assumptions.simulationMethod = 'monteCarlo';
    plan.assumptions.monteCarloTrials = 1_000;
    plan.expenses.categories = [{ name: 'Living', annual: 70_000 }];
    plan.inheritances = [{
      id: 'i', description: 'Lump sum', amount: 100_000, expectedAge: 66,
      probability: 1, taxable: false, isRetirementAccount: false,
    }];
    const constant = runFullSimulation(plan).successRate;
    plan.assumptions.withdrawalStrategy = 'guardrails';
    expect(runFullSimulation(plan).successRate).toBeGreaterThan(constant + 0.1);
  });
});
