import type { Scenario, ScenarioKind, ScenarioOutcome } from './scenarios';
import { ageLabel, meetsTarget, SUCCESS_TARGET } from './outcome';
import { fmtChance } from './format';

/** The changes a person can choose to make, as opposed to stress tests. */
const ACTIONS: Partial<Record<ScenarioKind, true>> = {
  retireLater: true,
  spendLess: true,
  claimLater: true,
};

/** Smaller gains than this are within the noise of a 2,000-trial run. */
const MIN_GAIN = 0.02;

export interface Advice {
  items: string[];
  closing: string | null;
}

/**
 * Plain-language pointers for a weak plan: per kind of change, the mildest one
 * that reaches the target, or else the most effective one.
 */
export function buildAdvice(
  scenarios: Scenario[],
  outcomes: ScenarioOutcome[],
  monteCarlo: boolean,
): Advice {
  const [baseline] = outcomes;
  const { lifeExpectancy } = scenarios[0].plan.personal;

  // Higher is better: the chance of lasting, or the age at which money runs short
  const score = (o: ScenarioOutcome) =>
    monteCarlo ? o.successRate : (o.firstUnfunded?.age ?? Infinity);
  const reachesTarget = (o: ScenarioOutcome) =>
    monteCarlo ? meetsTarget(o.successRate) : o.firstUnfunded === null;
  const minGain = monteCarlo ? MIN_GAIN : 1;

  const best = new Map<ScenarioKind, { scenario: Scenario; outcome: ScenarioOutcome }>();
  scenarios.forEach((scenario, i) => {
    const outcome = outcomes[i];
    if (!ACTIONS[scenario.kind] || score(outcome) - score(baseline) < minGain) return;
    const current = best.get(scenario.kind);
    if (
      !current ||
      (!reachesTarget(current.outcome) && score(outcome) > score(current.outcome))
    ) {
      best.set(scenario.kind, { scenario, outcome });
    }
  });

  const ranked = [...best.values()].sort((a, b) => score(b.outcome) - score(a.outcome));
  const items = ranked.map(({ scenario, outcome }) => {
    const change = `${scenario.label} (${scenario.detail})`;
    if (monteCarlo) {
      const points = Math.round(outcome.successRate * 100) - Math.round(baseline.successRate * 100);
      return `${change}: the chance your money lasts rises about ${points} points, to ${fmtChance(outcome.successRate)}.`;
    }
    return outcome.firstUnfunded === null
      ? `${change}: your money lasts to the end of the plan.`
      : `${change}: your money runs short at ${ageLabel(outcome.firstUnfunded, lifeExpectancy)}, not ${ageLabel(baseline.firstUnfunded!, lifeExpectancy)}.`;
  });

  let closing: string | null = null;
  if (items.length === 0) {
    closing = 'None of the changes tested helps much on its own. Try combining them, or making larger ones.';
  } else if (!ranked.some(({ outcome }) => reachesTarget(outcome))) {
    closing = monteCarlo
      ? `No single change gets you to ${fmtChance(SUCCESS_TARGET)}. Try combining them.`
      : 'No single change is enough. Try combining them.';
  }
  return { items, closing };
}
