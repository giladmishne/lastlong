import type { SimulationResult, YearProjection } from '../../engine/types';
import type { DollarBasis } from '../../store/view-store';
import { fmtFull } from './format';

export const BASIS_LABEL: Record<DollarBasis, string> = {
  today: "today's dollars",
  future: 'future dollars',
};

/** Convert a year's future-dollar amount to the chosen basis. */
export function toBasis(amount: number, priceIndex: number, basis: DollarBasis): number {
  return basis === 'today' ? amount / priceIndex : amount;
}

/** Convert an amount measured at the end of the plan (e.g. the median ending portfolio). */
export function endingToBasis(
  amount: number,
  result: SimulationResult,
  basis: DollarBasis,
): number {
  return toBasis(amount, result.projections.at(-1)?.priceIndex ?? 1, basis);
}

/** Change in the portfolio since the previous year-end, with both ends in the chosen basis. */
export function portfolioChange(
  projections: YearProjection[],
  index: number,
  basis: DollarBasis,
): number {
  const yr = projections[index];
  const prev = projections[index - 1];
  const before = prev ? toBasis(prev.portfolioEnd, prev.priceIndex, basis) : yr.portfolioStart;
  return toBasis(yr.portfolioEnd, yr.priceIndex, basis) - before;
}

/**
 * Event text with its dollar amounts in the chosen basis. The engine writes
 * them in future dollars. Shorthand such as "$20k" only comes from names the
 * user typed, so it is left alone.
 */
export function eventText(event: string, priceIndex: number, basis: DollarBasis): string {
  if (basis === 'future') return event;
  return event.replace(/\$\d{1,3}(?:,\d{3})*(?![\dkKmM]|[.,]\d)/g, (amount) =>
    fmtFull(Number(amount.replace(/[$,]/g, '')) / priceIndex),
  );
}
