import type { SimulationResult, YearProjection } from '../../engine/types';

/** Chance of success from which a plan counts as strong. */
export const SUCCESS_TARGET = 0.8;

/** First year in which expenses or taxes can't be fully paid. */
export function firstUnfundedYear(projections: YearProjection[]): YearProjection | null {
  return projections.find((yr) => yr.unfundedExpenses > 0) ?? null;
}

export function isMonteCarlo(result: SimulationResult): boolean {
  return result.monteCarloResults !== undefined;
}

/** Compares the whole percent that is shown, so "80%" always counts as reaching 80%. */
export function meetsTarget(successRate: number): boolean {
  return Math.round(successRate * 100) >= SUCCESS_TARGET * 100;
}

/**
 * The age to show for a projection year. Years are counted on the primary's
 * age, so after the primary's life expectancy the spouse's age is clearer.
 */
export function ageLabel(yr: YearProjection, lifeExpectancy: number): string {
  return yr.age > lifeExpectancy && yr.spouseAge !== null
    ? `your spouse's age ${yr.spouseAge}`
    : `age ${yr.age}`;
}

/** Year by which half of the simulations that run short have done so. */
export function medianShortfallYear(result: SimulationResult): YearProjection | null {
  const failures = result.monteCarloResults?.failureYearDistribution ?? [];
  const total = failures.reduce((sum, f) => sum + f.count, 0);
  let seen = 0;
  for (const { year, count } of failures) {
    seen += count;
    if (seen >= total / 2) return result.projections.find((yr) => yr.year === year) ?? null;
  }
  return null;
}
