import type { FirePlan, YearProjection } from '../../engine/types';
import type { DollarBasis } from '../../store/view-store';
import { toBasis } from './dollars';
import { fmtFull, fmtPct } from './format';
import { ageLabel } from './outcome';

export const isHealthcare = (category: { name: string }) => /health ?care/i.test(category.name);

/** Yearly living costs entered for retirement, in today's dollars; no housing or healthcare. */
export function plannedRetirementSpending({ expenses }: FirePlan): number {
  if (expenses.retirementSpendingOverride !== null) return expenses.retirementSpendingOverride;
  const living = expenses.categories
    .filter((category) => !isHealthcare(category))
    .reduce((sum, category) => sum + category.annual, 0);
  return (living * expenses.retirementSpendingPercent) / 100;
}

/**
 * For strategies that adjust spending to the portfolio: how living spending
 * holds up in retirement with average returns. Null when spending is constant.
 */
export function describeLivingSpending(
  projections: YearProjection[],
  plan: FirePlan,
  basis: DollarBasis,
): string | null {
  if (plan.assumptions.withdrawalStrategy === 'constant') return null;
  const planned = plannedRetirementSpending(plan);
  const real = (yr: YearProjection) => toBasis(yr.livingExpenses, yr.priceIndex, 'today');
  // Ranked by buying power, so the dollar basis doesn't change which years are picked
  const years = projections.filter((yr) => yr.isRetired).sort((a, b) => real(a) - real(b));
  if (years.length === 0 || planned <= 0) return null;

  const share = (yr: YearProjection) => fmtPct(real(yr) / planned, 0);
  const example = (yr: YearProjection) =>
    `${fmtFull(toBasis(yr.livingExpenses, yr.priceIndex, basis))} at ${ageLabel(yr, plan.personal.lifeExpectancy)}`;
  const typical = years[Math.floor(years.length / 2)];
  return `With average returns, yearly living spending in retirement is typically ${share(typical)} of what you planned (for example ${example(typical)}). The lowest is ${share(years[0])} (${example(years[0])}).`;
}
