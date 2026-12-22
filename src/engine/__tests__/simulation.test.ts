// ============================================================================
// The shared year-by-year simulation: properties that must hold for any plan,
// stress events, and funding regressions. Expected values are derived by hand
// or from an identity, not copied from engine output.
// ============================================================================

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  buildSchedule,
  runFullSimulation,
  runPlanMonteCarlo,
  simulatePlan,
} from '@/engine/projection';
import { STRESS_EVENT_PRESETS } from '@/engine/types';
import type { FirePlan, StressEvent } from '@/engine/types';
import { createDefaultPlan } from '@/store/defaults';

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-07-11T12:00:00Z'));
});

afterAll(() => {
  vi.useRealTimers();
});

const TRIALS = 400;
const STRATEGIES = ['constant', 'percentOfPortfolio', 'guardrails', 'vpw'] as const;

function makePlan(change: (plan: FirePlan) => void = () => {}): FirePlan {
  const plan = createDefaultPlan();
  plan.assumptions.monteCarloTrials = TRIALS;
  change(plan);
  return plan;
}

function clearAssets(plan: FirePlan) {
  Object.assign(plan.assets, {
    taxableBrokerage: 0, traditional401k: 0, traditionalIRA: 0, rothIRA: 0,
    rothContributions: 0, hsa: 0, cashSavings: 0, annual401kContribution: 0,
    annualRothContribution: 0, annualTaxableContribution: 0, annualHSAContribution: 0,
  });
}

function retire(plan: FirePlan, age: number) {
  clearAssets(plan);
  plan.personal.age = age;
  plan.assumptions.targetRetirementAge = age;
  plan.income.earnedIncome = 0;
}

function crash(change: Partial<StressEvent> = {}): StressEvent {
  return {
    id: 'crash', type: 'custom', name: 'Crash', description: '', marketDropPercent: -40,
    incomeLossPercent: 0, incomeLossDurationYears: 0, extraExpenseAnnual: 0,
    extraExpenseDurationYears: 0, inflationSpike: 0, recoveryYears: 4, startAge: 66,
    enabled: true, ...change,
  };
}

function inherit(change: Partial<FirePlan['inheritances'][number]> = {}) {
  return {
    id: 'inheritance', description: 'Inheritance', amount: 1_000_000, expectedAge: 66,
    probability: 1, taxable: false, isRetirementAccount: false, ...change,
  };
}

const PLANS: Record<string, FirePlan> = {
  'default, retiring at 60': makePlan(),
  'saver with little so far': makePlan((plan) => {
    clearAssets(plan);
    plan.personal.age = 30;
    plan.assets.annual401kContribution = 24_500;
    plan.assumptions.targetRetirementAge = 65;
  }),
  'retired at 62 on taxable and Roth': makePlan((plan) => {
    retire(plan, 62);
    plan.income.estimatedSSBenefit = 2_500;
    plan.assets.taxableBrokerage = 1_200_000;
    plan.assets.rothIRA = 600_000;
  }),
  'married, retired at 66 on traditional': makePlan((plan) => {
    retire(plan, 66);
    plan.personal.filingStatus = 'married';
    plan.personal.spouseAge = 64;
    plan.personal.spouseLifeExpectancy = 92;
    plan.income.estimatedSSBenefit = 2_800;
    plan.income.spouseSSBenefit = 1_200;
    plan.assets.traditional401k = 1_600_000;
    plan.assets.cashSavings = 150_000;
  }),
};

function successRate(plan: FirePlan): number {
  return runPlanMonteCarlo(buildSchedule(plan)).successRate;
}

// Thousands of trials per test: allow for a busy machine
describe('properties of the simulation', { timeout: 60_000 }, () => {
  const marketPresets = Object.entries(STRESS_EVENT_PRESETS).filter(
    ([, preset]) => preset.marketDropPercent < 0,
  );

  // Guardrails are left out on purpose: a crash makes them cut living expenses
  // for good, and a plan that spends less can be easier to fund.
  for (const strategy of ['constant', 'percentOfPortfolio', 'vpw'] as const) {
    it.each(Object.keys(PLANS))(`a crash never raises success (${strategy}): %s`, (name) => {
      const plan = structuredClone(PLANS[name]);
      plan.assumptions.withdrawalStrategy = strategy;
      const base = successRate(plan);
      for (const [key, preset] of marketPresets) {
        for (const yearsAway of [0, 5, 15, 25]) {
          const event = { ...preset, id: key, enabled: true, startAge: plan.personal.age + yearsAway };
          const stressed = successRate({ ...plan, stressEvents: [event] });
          expect(stressed, `${key} in ${yearsAway} years`).toBeLessThanOrEqual(base);
        }
      }
    });
  }

  it('a second, overlapping crash never raises success or the median', () => {
    const plan = makePlan((p) => {
      clearAssets(p);
      p.income.earnedIncome = 350_000;
      p.assets.annualRothContribution = 1_000_000; // all savings go here, so taxes stay the same
      p.assumptions.monteCarloTrials = 200;
      p.expenses.retirementSpendingPercent = 140;
    });
    const run = (stressEvents: StressEvent[]) => {
      const { successRate: success, percentilePortfolios } = runPlanMonteCarlo(
        buildSchedule({ ...plan, stressEvents }),
      );
      return { success, median: percentilePortfolios[19].p50 }; // the last working year
    };
    for (const [firstAge, firstDrop, firstRecovery] of [[42, -10, 5], [45, -40, 4], [50, -55, 10]]) {
      const first = crash({
        id: 'first', startAge: firstAge, marketDropPercent: firstDrop, recoveryYears: firstRecovery,
      });
      const alone = run([first]);
      for (const startAge of [firstAge - 2, firstAge, firstAge + 1, firstAge + 3]) {
        for (const recoveryYears of [2, 5, 10]) {
          const both = run([first, crash({ id: 'second', startAge, recoveryYears })]);
          const label = `${firstDrop}% at ${firstAge}, then -40% at ${startAge} over ${recoveryYears}`;
          expect(both.success, label).toBeLessThanOrEqual(alone.success);
          expect(both.median, label).toBeLessThanOrEqual(alone.median);
        }
      }
    }
  });

  it.each(Object.keys(PLANS))('more savings never lower success: %s', (name) => {
    for (const withdrawalStrategy of ['constant', 'percentOfPortfolio', 'vpw'] as const) {
      const plan = structuredClone(PLANS[name]);
      plan.assumptions.withdrawalStrategy = withdrawalStrategy;
      const base = successRate(plan);
      for (const account of ['taxableBrokerage', 'traditional401k', 'rothIRA', 'cashSavings'] as const) {
        const richer = structuredClone(plan);
        richer.assets[account] += 150_000;
        expect(successRate(richer), `${withdrawalStrategy}, ${account}`).toBeGreaterThanOrEqual(base);
      }
    }
  });

  it.each(STRATEGIES)('zero-volatility Monte Carlo equals the fixed projection (%s)', (strategy) => {
    for (const source of Object.values(PLANS)) {
      const plan = structuredClone(source);
      plan.assumptions.withdrawalStrategy = strategy;
      plan.assumptions.simulationMethod = 'fixed';
      plan.assumptions.monteCarloTrials = 2;
      plan.assumptions.useGlidePath = true;
      plan.stressEvents = [crash({ startAge: plan.personal.age + 3 })];
      plan.inheritances = [inherit({ amount: 200_000, expectedAge: plan.personal.age + 5 })];

      const fixed = runFullSimulation(plan);
      const trials = runPlanMonteCarlo(buildSchedule(plan), { stock: 0, bond: 0 });
      expect(trials.successRate).toBe(fixed.successRate);
      trials.percentilePortfolios.forEach((p, i) => {
        expect(p.year).toBe(fixed.projections[i].year);
        expect(Math.abs(p.p10 - fixed.projections[i].portfolioEnd)).toBeLessThanOrEqual(1);
        expect(p.p90).toBe(p.p10);
      });
    }
  });

  it('does not depend on the order of overlapping stress events', () => {
    const plan = makePlan();
    const events = [
      { ...STRESS_EVENT_PRESETS.greatDepression, id: 'a', enabled: true, startAge: 58 },
      { ...STRESS_EVENT_PRESETS.stagflation, id: 'b', enabled: true, startAge: 60 },
      { ...STRESS_EVENT_PRESETS.recession2008, id: 'c', enabled: true, startAge: 60 },
    ];
    const forward = runPlanMonteCarlo(buildSchedule({ ...plan, stressEvents: events }));
    const reversed = runPlanMonteCarlo(
      buildSchedule({ ...plan, stressEvents: [...events].reverse() }),
    );
    expect(reversed.successRate).toBe(forward.successRate);
    reversed.percentilePortfolios.forEach((p, i) => {
      expect(Math.abs(p.p50 - forward.percentilePortfolios[i].p50)).toBeLessThanOrEqual(1);
    });
  });
});

describe('stress events', () => {
  // A trillion dollars in a Roth: yearly costs vanish next to it and nothing is
  // taxed, so the portfolio is the product of the yearly growth factors.
  const WEALTH = 1e12;
  function growthPath(events: StressEvent[], stockReturns: number[], stockAllocation = 1) {
    const plan = makePlan((p) => {
      retire(p, 66);
      p.personal.lifeExpectancy = 65 + stockReturns.length;
      p.assets.rothIRA = WEALTH;
      p.assumptions.stockAllocation = stockAllocation;
      p.stressEvents = events;
    });
    const portfolioByYear = new Float64Array(stockReturns.length);
    simulatePlan(
      buildSchedule(plan),
      { stock: stockReturns, bond: stockReturns.map(() => 0) },
      [],
      { portfolioByYear },
    );
    return Array.from(portfolioByYear, (value) => value / WEALTH);
  }

  function expectPath(actual: number[], expected: number[]) {
    expect(actual).toHaveLength(expected.length);
    actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 5));
  }

  it('applies a drop and its recovery on top of each sampled return', () => {
    // -40% recovering over 4 years: levels 0.6, 0.7, 0.8, 0.9, 1 times the market
    expectPath(growthPath([crash()], [0.1, -0.2, 0.3, 0, 0.05]), [
      1.1 * 0.6,
      1.1 * 0.8 * 0.7,
      1.1 * 0.8 * 1.3 * 0.8,
      1.1 * 0.8 * 1.3 * 0.9,
      1.1 * 0.8 * 1.3 * 1.05,
    ]);
  });

  it('compounds overlapping events', () => {
    const events = [crash({ id: 'a' }), crash({ id: 'b', marketDropPercent: -50, recoveryYears: 2 })];
    expectPath(growthPath(events, [0, 0, 0, 0, 0]), [0.6 * 0.5, 0.7 * 0.75, 0.8, 0.9, 1]);
  });

  it('hits only the stock share, and keeps a drop without recovery', () => {
    expectPath(growthPath([crash({ recoveryYears: 0 })], [0, 0], 0.5), [0.8, 0.8]);
    expectPath(growthPath([crash()], [0, 0, 0, 0, 0], 0.5), [0.8, 0.85, 0.9, 0.95, 1]);
  });

  it('ignores a crash that started before today', () => {
    expectPath(growthPath([crash({ startAge: 64 })], [0, 0, 0]), [1, 1, 1]);
  });

  it.each([40, 50])('adds a spike from age %i to both inflation rates for at most five years', (startAge) => {
    const plan = makePlan((p) => {
      p.stressEvents = [crash({ startAge, inflationSpike: 0.06, recoveryYears: 10 })];
    });
    const { years } = buildSchedule(plan);
    years.slice(0, 20).forEach((y, i) => {
      const spike = y.age >= startAge && y.age < startAge + 5 ? 0.06 : 0;
      const next = years[i + 1];
      expect(next.priceIndex / y.priceIndex).toBeCloseTo(1.03 + spike, 10);
      expect(
        next.retiredHealthcare.healthcarePriceLevel / y.retiredHealthcare.healthcarePriceLevel,
      ).toBeCloseTo(1.055 + spike, 10);
    });
  });

  it('applies a one-year spike that starts now', () => {
    const plan = makePlan((p) => {
      p.stressEvents = [crash({ startAge: 40, inflationSpike: 0.06, recoveryYears: 0 })];
    });
    const { years } = buildSchedule(plan);
    expect(years[1].priceIndex).toBeCloseTo(1.09, 10);
    expect(years[2].priceIndex).toBeCloseTo(1.09 * 1.03, 10);
  });

  it('gives money invested after a crash none of an overlapping recovery', () => {
    // All savings go into stocks that return 0%, in a Roth so taxes stay the same
    const endAfterSixYears = (events: StressEvent[]) => {
      const plan = makePlan((p) => {
        clearAssets(p);
        p.assets.annualRothContribution = 1_000_000;
        p.income.earnedIncome = 400_000;
        p.assumptions.stockAllocation = 1;
        p.stressEvents = events;
      });
      const portfolioByYear = new Float64Array(56);
      const flat = Array(56).fill(0);
      simulatePlan(buildSchedule(plan), { stock: flat, bond: flat }, [], { portfolioByYear });
      return portfolioByYear[5];
    };
    const later = crash({ id: 'later', startAge: 42, marketDropPercent: -10, recoveryYears: 5 });
    const now = crash({ id: 'now', startAge: 40, marketDropPercent: -40, recoveryYears: 5 });
    expect(endAfterSixYears([later, now])).toBeLessThan(endAfterSixYears([later]));
    expect(endAfterSixYears([now])).toBeLessThan(endAfterSixYears([]));
  });

  it('does not tax the rebound of a taxable account back to what was paid for it', () => {
    const plan = makePlan((p) => {
      retire(p, 66);
      p.assets.taxableBrokerage = 2_000_000;
      p.assets.taxableCostBasisPercent = 1;
      p.assumptions.stockAllocation = 1;
      p.assumptions.nominalReturnRate = 0;
      p.assumptions.simulationMethod = 'fixed';
      p.stressEvents = [crash()];
    });
    const { projections } = runFullSimulation(plan);
    // Only the 1.5% dividends are taxed, no realized gains
    for (const p of projections) {
      expect(p.longTermCapitalGains).toBeLessThanOrEqual(p.portfolioStart * 0.015 + 1);
    }
  });
});

describe('funding', () => {
  function expectFullyFunded(plan: FirePlan) {
    plan.assumptions.simulationMethod = 'fixed';
    const { projections, successRate: success } = runFullSimulation(plan);
    expect(projections.filter((p) => p.unfundedExpenses > 0)).toEqual([]);
    expect(success).toBe(1);
    // Money in = money out, so the withdrawal really covers the tax it causes
    for (const p of projections) {
      const moneyIn = p.totalIncome - p.inheritanceReceived;
      const moneyOut = p.totalExpenses + p.totalTax + p.portfolioContributions;
      expect(Math.abs(moneyIn - moneyOut)).toBeLessThanOrEqual(4); // rounded fields
    }
  }

  it('solves the withdrawal when most of each extra dollar goes to tax', () => {
    expectFullyFunded(makePlan((plan) => {
      retire(plan, 60);
      plan.assets.traditional401k = 60_000_000;
      plan.expenses.retirementSpendingOverride = 1_000_000;
      plan.personal.stateEffectiveTaxRate = 0.4;
      plan.assumptions.withdrawalStrategy = 'percentOfPortfolio';
      plan.assumptions.withdrawalRate = 0.02;
    }));
  });

  it('withdraws to pay the tax on a taxable inheritance while working', () => {
    expectFullyFunded(makePlan((plan) => {
      plan.assets.taxableBrokerage = 5_000_000;
      plan.inheritances = [inherit({ amount: 500_000, expectedAge: 45, taxable: true })];
    }));
  });

  it('gives cash the cash return and no market risk in Monte Carlo', () => {
    const plan = makePlan((p) => {
      retire(p, 66);
      p.assets.cashSavings = 5_000_000;
    });
    const { projections, monteCarloResults } = runFullSimulation(plan);
    monteCarloResults!.percentilePortfolios.forEach((p, i) => {
      const row = projections[i];
      expect(p.p10).toBe(p.p90);
      expect(Math.abs(p.p50 - (row.portfolioStart + row.portfolioWithdrawals) * 1.04)).toBeLessThan(3);
    });
  });

  it('draws inheritances per trial, and uses the expected value in fixed mode', () => {
    // Nothing but the inheritance pays for this retirement
    const plan = makePlan((p) => {
      retire(p, 66);
      p.assumptions.monteCarloTrials = 2_000;
      p.inheritances = [inherit({ amount: 50_000_000, probability: 0.3 })];
    });
    const { projections, successRate: success } = runFullSimulation(plan);
    expect(Math.abs(success - 0.3)).toBeLessThan(0.03); // 3 standard errors
    expect(projections[0].inheritanceReceived).toBe(15_000_000);
  });

  it('keeps market paths unchanged when an inheritance is added', () => {
    const plan = makePlan();
    const unlikely = { ...plan, inheritances: [inherit({ probability: 0 })] };
    expect(runPlanMonteCarlo(buildSchedule(unlikely))).toEqual(
      runPlanMonteCarlo(buildSchedule(plan)),
    );
  });

  it.each(STRATEGIES)('measures financial independence on baseline spending (%s)', (strategy) => {
    // $20k living + healthcare against 4% of $5M
    const plan = makePlan((p) => {
      retire(p, 66);
      p.assets.rothIRA = 5_000_000;
      p.housing.ownsHome = false;
      p.expenses.categories = [{ name: 'Living', annual: 20_000 }];
      p.assumptions.withdrawalStrategy = strategy;
      p.assumptions.simulationMethod = 'fixed';
    });
    expect(runFullSimulation(plan).fireAge).toBe(66);
  });
});

describe('plan ages that are already in the past', () => {
  function scheduleFor(change: (plan: FirePlan) => void) {
    return buildSchedule(makePlan((plan) => {
      plan.personal.age = 60;
      plan.assumptions.targetRetirementAge = 65;
      change(plan);
    })).years;
  }

  it('ignores a past income change but applies one dated today', () => {
    const incomes = (age: number) =>
      scheduleFor((plan) => {
        plan.income.incomeChanges = [{ age, newIncome: 50_000, description: 'New job' }];
      }).slice(0, 2).map((y) => y.income.primary);
    expect(incomes(55)).toEqual([150_000, 150_000 * 1.03]);
    expect(incomes(60)).toEqual([50_000, 50_000 * 1.03]);
  });

  it('treats a past downsize as done: no proceeds and the entered home value', () => {
    const downsizeAt = (age: number) => (plan: FirePlan) => {
      plan.housing.planToDownsize = true;
      plan.housing.downsizeAge = age;
      plan.housing.downsizeProceedsNet = 200_000;
    };
    // 1.2% tax on the $500k home, $2k insurance, $8k upkeep; 60% of it for a $300k home
    const past = scheduleFor(downsizeAt(58));
    expect(past[0].housing).toBeCloseTo(16_000, 6);
    expect(past.every((y) => y.downsizeProceeds === 0)).toBe(true);
    const today = scheduleFor(downsizeAt(60));
    expect(today[0].housing).toBeCloseTo(9_600, 6);
    expect(today[0].downsizeProceeds).toBe(200_000);
  });

  it('keeps only the open part of a past stress event, without a market rebound', () => {
    const years = scheduleFor((plan) => {
      plan.stressEvents = [crash({
        startAge: 58, recoveryYears: 5, incomeLossPercent: -50, incomeLossDurationYears: 3,
        extraExpenseAnnual: 10_000, extraExpenseDurationYears: 2, inflationSpike: 0.02,
      })];
    });
    // Income loss covers 58-60, extra costs 58-59, inflation 58-62 (prices up to 63)
    expect(years[0].income.primary).toBe(75_000);
    expect(years[1].income.primary).toBeCloseTo(154_500, 6);
    expect(years[0].stressEventCosts).toBe(0);
    expect(years[3].priceIndex).toBeCloseTo(1.05 ** 3, 10);
    expect(years[4].priceIndex).toBeCloseTo(1.05 ** 3 * 1.03, 10);
    for (const y of years) {
      expect(y.stockShock).toEqual({ permanentFactor: 1, drops: [], recoveries: [] });
    }
  });

  it('counts retirement and the glide path from the stored retirement age', () => {
    const years = scheduleFor((plan) => {
      plan.assumptions.targetRetirementAge = 50;
      plan.assumptions.useGlidePath = true; // 75% to 50% stocks over 20 years
    });
    expect(years[0].isRetired).toBe(true);
    expect(years[0].income.primary).toBe(0);
    expect(years[0].stockAllocation).toBeCloseTo(0.625, 10);
    expect(years[10].stockAllocation).toBeCloseTo(0.5, 10);
    expect(years.flatMap((y) => y.events).filter((e) => e.includes('retired'))).toEqual([]);
  });
});
