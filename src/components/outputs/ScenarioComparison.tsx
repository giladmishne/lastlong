'use client';

import { useEffect, useMemo } from 'react';
import type { FirePlan } from '../../engine/types';
import { runSimulationAsync } from '../../engine/run-async';
import { usePlanStore } from '../../store/plan-store';
import { useViewStore } from '../../store/view-store';
import { BASIS_LABEL, toBasis } from './dollars';
import { fmtChance, fmtCompact } from './format';
import { ageLabel } from './outcome';
import { buildScenarios, summarizeOutcome, type ScenarioOutcome } from './scenarios';

/** Run each scenario in turn, publishing outcomes as they arrive; stops when the plan changes. */
function useScenarioRun(plan: FirePlan) {
  const scenarios = useMemo(() => buildScenarios(plan), [plan]);
  const setScenarioRun = useViewStore((s) => s.setScenarioRun);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      let outcomes: ScenarioOutcome[] = [];
      try {
        for (const scenario of scenarios) {
          // Let the page paint and respond between runs
          await new Promise((resolve) => setTimeout(resolve, 0));
          if (cancelled) return;
          const result = await runSimulationAsync(scenario.plan);
          if (cancelled) return;
          outcomes = [...outcomes, summarizeOutcome(result)];
          setScenarioRun({ plan, outcomes, error: null });
        }
      } catch (error) {
        console.error('Scenario run failed:', error);
        if (!cancelled) {
          setScenarioRun({
            plan,
            outcomes,
            error: error instanceof Error ? error.message : 'Simulation failed',
          });
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [plan, scenarios, setScenarioRun]);

  return scenarios;
}

/** Change in the chance of success, in words and signs rather than color alone. */
function Difference({ from, to }: { from: number; to: number }) {
  // From the whole percents shown, so the row adds up
  const rounded = Math.round(to * 100) - Math.round(from * 100);
  if (rounded === 0) return <span className="block text-xs text-gray-600">About the same</span>;
  return (
    <span className={`block text-xs ${rounded > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
      {rounded > 0 ? '+' : '−'}
      {Math.abs(rounded)} {Math.abs(rounded) === 1 ? 'point' : 'points'}
    </span>
  );
}

const TH = 'px-2 py-2 text-xs font-semibold text-gray-700 sm:px-3';
const TD = 'px-2 py-2.5 align-top sm:px-3';

export default function ScenarioComparison() {
  const plan = usePlanStore((s) => s.plan);
  const basis = useViewStore((s) => s.basis);
  const run = useViewStore((s) => s.scenarioRun);
  const scenarios = useScenarioRun(plan);

  // A run left over from an earlier version of the plan doesn't count
  const outcomes = run?.plan === plan ? run.outcomes : [];
  const error = run?.plan === plan ? run.error : null;
  const done = outcomes.length === scenarios.length;
  const monteCarlo = plan.assumptions.simulationMethod === 'monteCarlo';
  const { lifeExpectancy } = plan.personal;

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        What happens to your plan if one thing changes. Each row is a full simulation
        {monteCarlo &&
          ` with ${scenarios[0].plan.assumptions.monteCarloTrials.toLocaleString('en-US')} trials, so the current plan can differ by a point or so from the result at the top`}
        .
      </p>

      {!done && !error && (
        <div className="flex items-center gap-3 text-sm text-gray-600">
          <progress
            aria-label="Scenarios finished"
            className="h-2 w-32"
            value={outcomes.length}
            max={scenarios.length}
          />
          <span>
            {outcomes.length} of {scenarios.length} done
          </span>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          The comparison stopped early: {error}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Results if one thing changes, in {BASIS_LABEL[basis]}
          </caption>
          <thead className="bg-gray-100">
            <tr>
              <th scope="col" className={`${TH} text-left`}>Change</th>
              {monteCarlo ? (
                <th scope="col" className={`${TH} text-right`}>
                  Chance money lasts <span className="font-normal">(vs. current plan)</span>
                </th>
              ) : (
                <th scope="col" className={`${TH} text-right`}>Does the money last?</th>
              )}
              <th scope="col" className={`${TH} text-right`}>
                {monteCarlo ? 'Median ending portfolio' : 'Ending portfolio'}{' '}
                <span className="font-normal">({BASIS_LABEL[basis]})</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {scenarios.map((scenario, i) => {
              const outcome = outcomes[i];
              const pending = <span className="text-gray-500">{error ? 'Not run' : '…'}</span>;
              return (
                <tr key={scenario.id} className={i === 0 ? 'bg-blue-50 font-semibold' : ''}>
                  <th scope="row" className={`${TD} text-left font-medium text-gray-900`}>
                    {scenario.label}
                    {scenario.detail && (
                      <span className="block text-xs font-normal text-gray-600">{scenario.detail}</span>
                    )}
                  </th>
                  {monteCarlo ? (
                    <td className={`${TD} text-right tabular-nums text-gray-900`}>
                      {outcome ? fmtChance(outcome.successRate) : pending}
                      {outcome && i > 0 && (
                        <Difference from={outcomes[0].successRate} to={outcome.successRate} />
                      )}
                    </td>
                  ) : (
                    <td className={`${TD} text-right text-gray-900`}>
                      {!outcome
                        ? pending
                        : outcome.firstUnfunded
                          ? `Runs short at ${ageLabel(outcome.firstUnfunded, lifeExpectancy)}`
                          : 'Yes, to the end'}
                    </td>
                  )}
                  <td className={`${TD} text-right tabular-nums text-gray-900`}>
                    {outcome
                      ? fmtCompact(toBasis(outcome.endingPortfolio, outcome.endingPriceIndex, basis))
                      : pending}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
