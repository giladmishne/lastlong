import { describe, expect, it } from 'vitest';
import { runFullSimulation } from '../../../engine/projection';
import type { FirePlan } from '../../../engine/types';
import { createDefaultPlan } from '../../../store/defaults';
import { extractEventMarkers } from '../event-markers';
import { ageLabel, medianShortfallYear } from '../outcome';
import { BOND_RETURN, CONSERVATIVE_BOND_RETURN, describePlan } from '../plan-facts';
import { buildSummaryText } from '../summary-text';

const fact = (plan: FirePlan, label: string) =>
  describePlan(plan)
    .flatMap(({ facts }) => facts)
    .find(([name]) => name === label)?.[1];

describe('describePlan', () => {
  it('shows the return and spending settings that are in effect', () => {
    const plan = createDefaultPlan();
    expect(fact(plan, 'Stock Return')).toBe('7%');
    expect(fact(plan, 'Living Costs in Retirement')).toBe('85% of current ($71,400/yr)');

    plan.assumptions.useConservativeReturns = true;
    plan.expenses.retirementSpendingOverride = 55_000;
    expect(fact(plan, 'Stock Return')).toBe('5% (conservative setting)');
    expect(fact(plan, 'Living Costs in Retirement')).toBe('$55,000/yr');

    plan.assumptions.withdrawalStrategy = 'vpw';
    expect(fact(plan, 'Living Costs in Retirement')).toBe('Set by the withdrawal strategy');
  });

  it("states the engine's own bond returns", () => {
    const plan = createDefaultPlan();
    plan.assumptions.simulationMethod = 'fixed';
    plan.assumptions.stockAllocation = 0;
    plan.assets.cashSavings = 0;
    const growthRate = () => {
      const [yr] = runFullSimulation(plan).projections;
      return yr.portfolioGrowth / (yr.portfolioEnd - yr.portfolioGrowth);
    };
    expect(growthRate()).toBeCloseTo(BOND_RETURN, 4);
    plan.assumptions.useConservativeReturns = true;
    expect(growthRate()).toBeCloseTo(CONSERVATIVE_BOND_RETURN, 4);
    expect(fact(plan, 'Bond Return')).toBe('3% (conservative setting)');
  });

  it('shows rent for renters and leaves the home out', () => {
    const plan = createDefaultPlan();
    plan.housing.ownsHome = false;
    plan.housing.annualRent = 30_000;
    expect(fact(plan, 'Rent')).toBe('$30,000/yr');
    expect(fact(plan, 'Home Value')).toBeUndefined();
  });
});

describe('buildSummaryText', () => {
  it('gives odds for Monte Carlo and a yes/no answer for fixed returns', () => {
    const plan = createDefaultPlan();
    plan.assumptions.monteCarloTrials = 100;
    expect(buildSummaryText(runFullSimulation(plan), plan, 'today')).toContain(
      'Chance the money lasts to age 95:',
    );

    plan.assumptions.simulationMethod = 'fixed';
    plan.expenses.retirementSpendingOverride = 200_000;
    const text = buildSummaryText(runFullSimulation(plan), plan, 'today');
    expect(text).toMatch(/With fixed returns, expenses first go unfunded at age \d+/);
    expect(text).not.toContain('Chance');
    expect(text).toContain("Results (today's dollars)");
  });
});

describe('outcome helpers', () => {
  it('finds the year by which half of the failures have happened', () => {
    const plan = createDefaultPlan();
    plan.assumptions.monteCarloTrials = 100;
    const result = runFullSimulation(plan);
    const start = result.projections[0].year;
    result.monteCarloResults!.failureYearDistribution = [
      { year: start + 30, count: 1 },
      { year: start + 40, count: 2 },
      { year: start + 50, count: 1 },
    ];
    expect(medianShortfallYear(result)!.age).toBe(plan.personal.age + 40);
    result.monteCarloResults!.failureYearDistribution = [];
    expect(medianShortfallYear(result)).toBeNull();
  });

  it("uses the spouse's age after the primary's life expectancy", () => {
    const plan = createDefaultPlan();
    plan.personal.spouseAge = 35;
    plan.personal.spouseLifeExpectancy = 95;
    const { projections } = runFullSimulation(plan);
    expect(ageLabel(projections[0], 95)).toBe('age 40');
    expect(ageLabel(projections.at(-1)!, 95)).toBe("your spouse's age 95");
  });

  it('marks retirement, Social Security and the first unfunded year on the charts', () => {
    const plan = createDefaultPlan();
    plan.assumptions.simulationMethod = 'fixed';
    plan.expenses.retirementSpendingOverride = 200_000;
    const markers = extractEventMarkers(runFullSimulation(plan).projections, 'today');
    const text = markers.map((marker) => marker.text).join('\n');
    expect(text).toContain('retired at age 60');
    expect(text).toContain('Started Social Security');
    expect(text).toContain('Expenses first go unfunded');
    expect(new Set(markers.map((marker) => marker.age)).size).toBe(markers.length);
  });
});
