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

/**
 * A year's opening balance. It is the previous year-end balance, so it is
 * converted at that year's prices and the two show the same amount.
 */
export function startBalance(
  projections: YearProjection[],
  index: number,
  basis: DollarBasis,
): number {
  return toBasis(projections[index].portfolioStart, projections[index - 1]?.priceIndex ?? 1, basis);
}

/** Change in the portfolio over a year, with both ends in the chosen basis. */
export function portfolioChange(
  projections: YearProjection[],
  index: number,
  basis: DollarBasis,
): number {
  const yr = projections[index];
  return toBasis(yr.portfolioEnd, yr.priceIndex, basis) - startBalance(projections, index, basis);
}

/**
 * Event text with its dollar amount in the chosen basis. The engine writes its
 * own amount last, in future dollars, optionally followed by "/yr)", ")" or a
 * probability. Any other amount is part of a name the user typed.
 */
export function eventText(event: string, priceIndex: number, basis: DollarBasis): string {
  if (basis === 'future') return event;
  return event.replace(
    /\$(\d{1,3}(?:,\d{3})*)(?=(?:\/yr)?\)?$|, \d+% probability\)$)/,
    (_, digits: string) => fmtFull(Number(digits.replace(/,/g, '')) / priceIndex),
  );
}
