import { describe, expect, it } from 'vitest';
import { runProjection } from '../../../engine/projection';
import { createDefaultPlan } from '../../../store/defaults';
import { describeLivingSpending, plannedRetirementSpending } from '../living-spending';

describe('living spending in retirement', () => {
  it('is only described for strategies that change it', () => {
    const plan = createDefaultPlan();
    expect(describeLivingSpending(runProjection(plan), plan, 'today')).toBeNull();
  });

  it('gives the lowest and typical years against the planned amount', () => {
    const plan = createDefaultPlan();
    plan.assumptions.withdrawalStrategy = 'percentOfPortfolio';
    expect(plannedRetirementSpending(plan)).toBeCloseTo(71_400);

    const projections = runProjection(plan).map((yr) => ({
      ...yr,
      priceIndex: 2,
      isRetired: yr.age >= 93,
      livingExpenses: { 93: 142_800, 94: 100_000, 95: 71_400 }[yr.age] ?? 0,
    }));
    expect(describeLivingSpending(projections, plan, 'today')).toBe(
      'With average returns, yearly living spending in retirement is typically around $50,000 at age 94 (70% of planned), and lowest at $35,700 at age 95 (50% of planned).',
    );
    // Same years and shares in future dollars
    expect(describeLivingSpending(projections, plan, 'future')).toContain('lowest at $71,400 at age 95 (50% of planned)');
  });
});
