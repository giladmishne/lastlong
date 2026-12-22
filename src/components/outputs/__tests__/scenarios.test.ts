import { describe, expect, it } from 'vitest';
import { runFullSimulation } from '../../../engine/projection';
import type { FirePlan, YearProjection } from '../../../engine/types';
import { createDefaultPlan } from '../../../store/defaults';
import { buildAdvice } from '../advice';
import { buildScenarios, summarizeOutcome, type ScenarioOutcome } from '../scenarios';

const kinds = (plan: FirePlan) => buildScenarios(plan).map((s) => s.id);
const find = (plan: FirePlan, id: string) => buildScenarios(plan).find((s) => s.id === id)!;

function couple(): FirePlan {
  const plan = createDefaultPlan();
  plan.personal.filingStatus = 'married';
  plan.personal.spouseAge = 38;
  plan.personal.spouseLifeExpectancy = 95;
  plan.income.spouseEarnedIncome = 80_000;
  plan.income.spouseSocialSecurityAge = 67;
  return plan;
}

describe('buildScenarios', () => {
  it('starts with the current plan and gives every run the same trial count', () => {
    const scenarios = buildScenarios(createDefaultPlan());
    expect(scenarios.map((s) => s.id)).toEqual([
      'baseline', 'retire2', 'retire5', 'retire-2', 'retire-5',
      'spendLess', 'spendMore', 'claimAt70', 'conservativeReturns',
    ]);
    expect(new Set(scenarios.map((s) => s.plan.assumptions.monteCarloTrials))).toEqual(new Set([2_000]));
  });

  it('never changes the plan it is given', () => {
    const plan = couple();
    const before = structuredClone(plan);
    buildScenarios(plan);
    expect(plan).toEqual(before);
  });

  it('offers no retirement change to people who have already retired', () => {
    const past = createDefaultPlan();
    past.personal.age = 66;
    past.assumptions.targetRetirementAge = 60; // retired six years ago
    expect(kinds(past).filter((id) => id.startsWith('retire'))).toEqual([]);

    // Not earning, whatever the retirement age still says
    const notEarning = createDefaultPlan();
    notEarning.income.earnedIncome = 0;
    expect(kinds(notEarning).filter((id) => id.startsWith('retire'))).toEqual([]);
  });

  it('never moves retirement into the past', () => {
    const plan = createDefaultPlan();
    plan.personal.age = 57;
    expect(kinds(plan)).toContain('retire-2');
    expect(kinds(plan)).not.toContain('retire-5');
  });

  it('still offers working longer to someone set to retire this year', () => {
    const plan = createDefaultPlan();
    plan.personal.age = 60;
    expect(kinds(plan).filter((id) => id.startsWith('retire'))).toEqual(['retire2', 'retire5']);
    expect(find(plan, 'retire2').plan.assumptions.targetRetirementAge).toBe(62);

    const spouseOnly = couple();
    spouseOnly.personal.age = 66;
    spouseOnly.personal.spouseAge = 60;
    spouseOnly.income.spouseRetirementAge = 60;
    expect(find(spouseOnly, 'retire2').label).toBe('Spouse retires 2 years later');
  });

  it("leaves one person's date alone when only the other's can move", () => {
    const plan = couple();
    plan.personal.spouseAge = 59; // retires with the primary's setting, at 60
    const { label, plan: changed } = find(plan, 'retire-2');
    expect(label).toBe('Retire 2 years earlier');
    expect(changed.assumptions.targetRetirementAge).toBe(58);
    expect(changed.income.spouseRetirementAge).toBe(60);
  });

  it('moves only the spouse when only the spouse still works', () => {
    const plan = couple();
    plan.personal.age = 62; // retired two years ago
    plan.income.spouseRetirementAge = 58;
    const { label, detail, plan: changed } = find(plan, 'retire2');
    expect([label, detail]).toEqual(['Spouse retires 2 years later', 'at 60']);
    expect(changed.income.spouseRetirementAge).toBe(60);
    expect(changed.assumptions.targetRetirementAge).toBe(60);
  });

  it('moves both when both work', () => {
    const { detail, plan } = find(couple(), 'retire5');
    expect(detail).toBe('you at 65, spouse at 65');
    expect(plan.assumptions.targetRetirementAge).toBe(65);
    expect(plan.income.spouseRetirementAge).toBe(65);
  });

  it('cuts living costs but not healthcare', () => {
    const plan = createDefaultPlan();
    plan.expenses.retirementSpendingOverride = 60_000;
    const { expenses } = find(plan, 'spendLess').plan;
    const annual = (name: string) => expenses.categories.find((c) => c.name === name)!.annual;
    expect(annual('Groceries & Household')).toBeCloseTo(16_200);
    expect(annual('Healthcare')).toBe(4_000);
    expect(expenses.totalAnnual).toBeCloseTo(expenses.categories.reduce((s, c) => s + c.annual, 0));
    expect(expenses.retirementSpendingOverride).toBeCloseTo(54_000);
  });

  it('changes what the withdrawal strategy actually uses', () => {
    const plan = createDefaultPlan();
    plan.assumptions.withdrawalStrategy = 'percentOfPortfolio';
    expect(find(plan, 'spendLess').plan.assumptions.withdrawalRate).toBeCloseTo(0.036);

    // A retired VPW user has no spending setting to change
    plan.assumptions.withdrawalStrategy = 'vpw';
    plan.personal.age = 66;
    plan.assumptions.targetRetirementAge = 66;
    expect(kinds(plan)).not.toContain('spendLess');
  });

  it('raises an entered Social Security benefit for waiting, and skips people already claiming', () => {
    const plan = createDefaultPlan();
    plan.income.estimatedSSBenefit = 3_000;
    const { income } = find(plan, 'claimAt70').plan;
    expect(income.socialSecurityAge).toBe(70);
    expect(income.estimatedSSBenefit).toBeCloseTo(3_720); // 24% more than at 67

    plan.personal.age = 68;
    expect(kinds(plan)).not.toContain('claimAt70');
  });

  it('delays only a spouse with a benefit of their own', () => {
    const plan = couple();
    expect(find(plan, 'claimAt70').label).toBe('Both claim Social Security at 70');

    plan.income.spouseEarnedIncome = 0;
    const { label, plan: changed } = find(plan, 'claimAt70');
    expect(label).toBe('Claim Social Security at 70');
    expect(changed.income.spouseSocialSecurityAge).toBe(67);

    plan.income.spouseAveragePastEarnings = 50_000;
    expect(find(plan, 'claimAt70').label).toContain('Both');
    plan.income.spouseSSBenefit = 0;
    expect(find(plan, 'claimAt70').label).toBe('Claim Social Security at 70');
  });

  it('says that conservative returns also lower bonds', () => {
    expect(find(createDefaultPlan(), 'conservativeReturns').detail).toBe(
      'stocks return 5% a year instead of 7%, bonds 3% instead of 4%',
    );
  });

  it('skips conservative returns when the plan already uses them', () => {
    const plan = createDefaultPlan();
    plan.assumptions.useConservativeReturns = true;
    expect(kinds(plan)).not.toContain('conservativeReturns');
  });

  it('moves results in the expected direction in real runs', () => {
    const rates = Object.fromEntries(
      buildScenarios(createDefaultPlan()).map((s) => [
        s.id,
        summarizeOutcome(runFullSimulation(s.plan)).successRate,
      ]),
    );
    expect(rates.retire5).toBeGreaterThan(rates.retire2);
    expect(rates.retire2).toBeGreaterThan(rates.baseline);
    expect(rates['retire-2']).toBeLessThan(rates.baseline);
    expect(rates.spendLess).toBeGreaterThan(rates.baseline);
    expect(rates.spendMore).toBeLessThan(rates.baseline);
    expect(rates.conservativeReturns).toBeLessThan(rates.baseline);
  });
});

describe('buildAdvice', () => {
  const scenarios = buildScenarios(createDefaultPlan());
  const outcomes = (
    values: Record<string, number>,
    toOutcome: (value: number) => Partial<ScenarioOutcome>,
  ) =>
    scenarios.map(({ id }): ScenarioOutcome => ({
      successRate: 0,
      firstUnfunded: null,
      endingPortfolio: 0,
      endingPriceIndex: 1,
      ...toOutcome(values[id] ?? values.baseline),
    }));
  const rates = (values: Record<string, number>) => outcomes(values, (successRate) => ({ successRate }));
  const ages = (values: Record<string, number>) =>
    outcomes(values, (age) => ({
      firstUnfunded: Number.isFinite(age) ? ({ age, spouseAge: null } as YearProjection) : null,
    }));

  it('ranks changes and picks the mildest that is enough', () => {
    const { items, closing } = buildAdvice(
      scenarios,
      rates({ baseline: 0.6, retire2: 0.82, retire5: 0.95, spendLess: 0.7, claimAt70: 0.61 }),
      true,
    );
    expect(items).toEqual([
      'Retire 2 years later (at 62): the chance your money lasts rises about 22 points, to 82%.',
      'Spend 10% less (on living costs, not housing or healthcare): the chance your money lasts rises about 10 points, to 70%.',
    ]);
    expect(closing).toBeNull();
  });

  it('suggests combining when nothing is enough', () => {
    const { items, closing } = buildAdvice(
      scenarios,
      rates({ baseline: 0.3, retire2: 0.4, retire5: 0.6 }),
      true,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toContain('5 years later');
    expect(closing).toContain('combining');
  });

  it('says so when nothing helps', () => {
    expect(buildAdvice(scenarios, rates({ baseline: 0.1 }), true).items).toEqual([]);
    expect(buildAdvice(scenarios, ages({ baseline: 80 }), false).items).toEqual([]);
  });

  it('talks about ages, not odds, with fixed returns', () => {
    const { items } = buildAdvice(
      scenarios,
      ages({ baseline: 80, retire2: 84, retire5: Infinity, spendLess: 83 }),
      false,
    );
    expect(items).toEqual([
      'Retire 5 years later (at 65): your money lasts to the end of the plan.',
      'Spend 10% less (on living costs, not housing or healthcare): your money runs short at age 83, not age 80.',
    ]);
  });
});
