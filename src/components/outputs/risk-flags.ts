import type { YearProjection } from '../../engine/types';
import type { DollarBasis } from '../../store/view-store';
import { toBasis } from './dollars';
import { ageLabel, firstUnfundedYear } from './outcome';
import { fmtFull } from './format';

/**
 * Things to watch in the year-by-year projection. Thresholds are always in
 * today's dollars, so switching the display basis doesn't change which flags
 * appear.
 */
export function deriveRiskFlags(
  projections: YearProjection[],
  basis: DollarBasis,
  lifeExpectancy: number,
): string[] {
  const flags: string[] = [];
  const sum = (
    years: YearProjection[],
    amount: (yr: YearProjection) => number,
    inBasis: DollarBasis,
  ) => years.reduce((total, yr) => total + toBasis(amount(yr), yr.priceIndex, inBasis), 0);

  const unfunded = firstUnfundedYear(projections);
  if (unfunded) {
    const shortfall = fmtFull(toBasis(unfunded.unfundedExpenses, unfunded.priceIndex, basis));
    flags.push(
      `With average returns every year, expenses first go unfunded at ${ageLabel(unfunded, lifeExpectancy)} (${shortfall} short that year)`,
    );
  }

  const childCost = (yr: YearProjection) => yr.childEducation + yr.childSupport;
  const childCostReal = (yr: YearProjection) => toBasis(childCost(yr), yr.priceIndex, 'today');
  const peakChildYear = projections.reduce((a, b) => (childCostReal(b) > childCostReal(a) ? b : a));
  if (childCostReal(peakChildYear) > 20_000) {
    flags.push(
      `Child-related costs peak at ${fmtFull(toBasis(childCost(peakChildYear), peakChildYear.priceIndex, basis))}/yr at age ${peakChildYear.age}`,
    );
  }

  const preMedicare = projections.filter((yr) => yr.age < 65 && yr.isRetired);
  const healthcare = (yr: YearProjection) => yr.healthcare;
  if (sum(preMedicare, healthcare, 'today') > 50_000) {
    flags.push(
      `Healthcare between retirement and Medicare at 65 totals ${fmtFull(sum(preMedicare, healthcare, basis))}`,
    );
  }

  const declineYears = projections.filter(
    (yr) => yr.portfolioEnd < yr.portfolioStart * 0.9 && yr.isRetired,
  );
  if (declineYears.length > 3) {
    flags.push(`The portfolio drops more than 10% in ${declineYears.length} retirement years`);
  }

  const stressCosts = (yr: YearProjection) => yr.stressEventCosts;
  if (sum(projections, stressCosts, 'today') > 0) {
    flags.push(`Stress events cost ${fmtFull(sum(projections, stressCosts, basis))} in total`);
  }

  const oneOffs = (yr: YearProjection) => yr.oneOffExpenses;
  if (sum(projections, oneOffs, 'today') > 100_000) {
    flags.push(`One-off expenses cost ${fmtFull(sum(projections, oneOffs, basis))} in total`);
  }

  const highTaxYears = projections.filter(
    (yr) => yr.effectiveTaxRate > 0.35 && yr.totalIncome > 0,
  );
  if (highTaxYears.length > 5) {
    flags.push(`The effective tax rate is above 35% in ${highTaxYears.length} years`);
  }

  return flags;
}
