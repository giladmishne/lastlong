import type { FirePlan, SimulationResult } from '../../engine/types';
import type { DollarBasis } from '../../store/view-store';
import { BASIS_LABEL, endingToBasis, startBalance } from './dollars';
import { fmtChance, fmtFull } from './format';
import { describeLivingSpending } from './living-spending';
import { ageLabel, firstUnfundedYear, isMonteCarlo } from './outcome';
import { describePlan } from './plan-facts';

/** Plain-text summary for the clipboard. */
export function buildSummaryText(
  result: SimulationResult,
  plan: FirePlan,
  basis: DollarBasis,
): string {
  const { lifeExpectancy } = plan.personal;
  const last = result.projections[result.projections.length - 1];
  const retirementIndex = result.projections.findIndex((yr) => yr.isRetired);
  const unfunded = firstUnfundedYear(result.projections);
  const ending = (amount: number) => fmtFull(endingToBasis(amount, result, basis));

  const outcome = isMonteCarlo(result)
    ? [
        `Chance the money lasts to ${ageLabel(last, lifeExpectancy)}: ${fmtChance(result.successRate)}`,
        `Median ending portfolio: ${ending(result.medianEndingPortfolio)}`,
        `10th percentile: ${ending(result.percentile10Portfolio)}`,
        `90th percentile: ${ending(result.percentile90Portfolio)}`,
      ]
    : [
        unfunded
          ? `With fixed returns, expenses first go unfunded at ${ageLabel(unfunded, lifeExpectancy)}`
          : `With fixed returns, the money lasts to ${ageLabel(last, lifeExpectancy)}`,
        `Ending portfolio: ${ending(result.medianEndingPortfolio)}`,
      ];

  const livingSpending = describeLivingSpending(result.projections, plan, basis);

  return [
    '== Last Long: FIRE Plan Summary ==',
    '',
    `-- Results (${BASIS_LABEL[basis]}) --`,
    ...outcome,
    ...(livingSpending
      ? [`Success means the bills were paid, not that spending held up. ${livingSpending}`]
      : []),
    `Financial independence age: ${result.fireAge ?? 'Not reached'}`,
    `Portfolio now: ${fmtFull(result.projections[0].portfolioStart)}`,
    ...(retirementIndex >= 0
      ? [
          `Portfolio at retirement: ${fmtFull(startBalance(result.projections, retirementIndex, basis))}`,
        ]
      : []),
    '',
    "Settings used, with amounts in today's dollars:",
    ...describePlan(plan).flatMap(({ title, facts }) => [
      '',
      `-- ${title} --`,
      ...facts.map(([label, value]) => `${label}: ${value}`),
    ]),
    '',
    `Generated: ${new Date().toLocaleDateString()}. Not financial advice.`,
  ].join('\n');
}
