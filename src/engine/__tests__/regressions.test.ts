import { describe, expect, it } from 'vitest';

import { runFullSimulation } from '@/engine/projection';
import { runMonteCarloSimulation } from '@/engine/monte-carlo';
import { calculateFICA } from '@/engine/tax-engine';
import { createDefaultPlan } from '@/store/defaults';
import { normalizePlan } from '@/store/plan-store';

describe('projection correctness regressions', () => {
  it('uses a manual Social Security amount at the selected claiming age', () => {
    const plan = createDefaultPlan();
    plan.assumptions.simulationMethod = 'fixed';
    plan.personal.age = 62;
    plan.personal.lifeExpectancy = 62;
    plan.income.earnedIncome = 0;
    plan.income.socialSecurityAge = 62;
    plan.income.estimatedSSBenefit = 2_000;

    expect(runFullSimulation(plan).projections[0].socialSecurity).toBe(24_000);
  });

  it('defaults a spouse to claiming Social Security at 67', () => {
    const plan = createDefaultPlan();
    plan.assumptions.simulationMethod = 'fixed';
    plan.personal.age = 67;
    plan.personal.lifeExpectancy = 67;
    plan.personal.spouseAge = 67;
    plan.personal.spouseLifeExpectancy = 67;
    plan.income.spouseEarnedIncome = 80_000;
    plan.income.spouseSocialSecurityAge = null;

    expect(runFullSimulation(plan).projections[0].spouseSocialSecurity).toBeGreaterThan(0);
  });

  it('keeps spouse income and household working status until the spouse retires', () => {
    const plan = createDefaultPlan();
    plan.assumptions.simulationMethod = 'fixed';
    plan.personal.age = 60;
    plan.personal.lifeExpectancy = 60;
    plan.personal.spouseAge = 50;
    plan.personal.spouseLifeExpectancy = 50;
    plan.assumptions.targetRetirementAge = 60;
    plan.income.spouseRetirementAge = 65;
    plan.income.spouseEarnedIncome = 80_000;

    const year = runFullSimulation(plan).projections[0];
    expect(year.earnedIncome).toBe(0);
    expect(year.spouseEarnedIncome).toBe(80_000);
    expect(year.isRetired).toBe(false);
  });

  it('does not let a later inheritance erase an earlier funding failure', () => {
    const plan = createDefaultPlan();
    plan.assumptions.simulationMethod = 'fixed';
    plan.personal.age = 60;
    plan.personal.lifeExpectancy = 64;
    plan.assumptions.targetRetirementAge = 60;
    plan.income.earnedIncome = 0;
    plan.income.socialSecurityAge = 70;
    for (const key of Object.keys(plan.assets) as Array<keyof typeof plan.assets>) {
      if (typeof plan.assets[key] === 'number') {
        (plan.assets[key] as number) = 0;
      }
    }
    plan.inheritances = [{
      id: 'late', description: 'Late inheritance', amount: 1_000_000,
      expectedAge: 64, probability: 1, taxable: false, isRetirementAccount: false,
    }];

    const result = runFullSimulation(plan);
    expect(result.projections.some((year) => year.unfundedExpenses > 0)).toBe(true);
    expect(result.successRate).toBe(0);
  });

  it('reports a fully funded wealthy plan as successful', () => {
    const plan = createDefaultPlan();
    plan.assumptions.simulationMethod = 'fixed';
    plan.assets.taxableBrokerage = 10_000_000;
    const result = runFullSimulation(plan);
    expect(result.projections.filter((year) => year.unfundedExpenses > 0)).toEqual([]);
    expect(result.successRate).toBe(1);
  });

  it('keeps inherited retirement assets tax-deferred until withdrawal', () => {
    const plan = createDefaultPlan();
    plan.assumptions.simulationMethod = 'fixed';
    plan.personal.lifeExpectancy = plan.personal.age;
    plan.inheritances = [{
      id: 'ira', description: 'Inherited IRA', amount: 100_000,
      expectedAge: plan.personal.age, probability: 1, taxable: true,
      isRetirementAccount: true,
    }];

    const year = runFullSimulation(plan).projections[0];
    expect(year.traditionalBalance).toBeGreaterThan(plan.assets.traditional401k + 90_000);
  });

  it('applies self-employment payroll tax rates per worker', () => {
    const employeeTax = calculateFICA(100_000, 0, 'single', 1);
    const selfEmploymentTax = calculateFICA(100_000, 0, 'single', 1, true);
    expect(selfEmploymentTax).toBeGreaterThan(employeeTax * 1.8);
  });

  it('normalizes null and partial imported nested data', () => {
    const plan = normalizePlan({
      expenses: { categories: null } as never,
      children: [{ name: 'Partial child' } as never],
      income: { incomeChanges: [{ age: 50 } as never] } as never,
    });
    expect(plan.expenses.categories.length).toBeGreaterThan(0);
    expect(plan.children[0].collegeType).toBe('none');
    expect(plan.income.incomeChanges[0].newIncome).toBe(0);
  });

  it('uses annual glide-path allocations and stress return overrides in Monte Carlo', () => {
    const base = {
      numTrials: 1,
      numYears: 2,
      seed: 42,
      stockMean: 0.1,
      stockVol: 0,
      bondMean: 0,
      bondVol: 0,
      correlation: 0,
      initialPortfolio: 100,
      annualCashFlows: [0, 0],
    };

    const glide = runMonteCarloSimulation({ ...base, stockAllocation: [1, 0] });
    const constant = runMonteCarloSimulation({ ...base, stockAllocation: 1 });
    const stressed = runMonteCarloSimulation({
      ...base,
      stockAllocation: [1, 0],
      stockReturnOverrides: [-0.5, null],
    });

    expect(glide.medianEndingPortfolio).toBeCloseTo(110);
    expect(constant.medianEndingPortfolio).toBeCloseTo(121);
    expect(stressed.medianEndingPortfolio).toBeCloseTo(50);
  });
});
