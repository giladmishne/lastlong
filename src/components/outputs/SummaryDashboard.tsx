'use client';

import { useMemo } from 'react';
import { AlertTriangle, DollarSign, Lightbulb, PiggyBank, Target, Wallet } from 'lucide-react';
import type { FirePlan, SimulationResult } from '../../engine/types';
import { usePlanStore } from '../../store/plan-store';
import { useViewStore } from '../../store/view-store';
import { buildAdvice } from './advice';
import { BASIS_LABEL, endingToBasis, startBalance, toBasis } from './dollars';
import { fmtChance, fmtCompact, fmtFull } from './format';
import {
  ageLabel,
  firstUnfundedYear,
  isMonteCarlo,
  medianShortfallYear,
  meetsTarget,
} from './outcome';
import { describeLivingSpending } from './living-spending';
import { deriveRiskFlags } from './risk-flags';
import { buildScenarios } from './scenarios';

// ---------------------------------------------------------------------------
// Headline
// ---------------------------------------------------------------------------

const TONES = {
  good: { text: 'text-emerald-700', box: 'bg-emerald-50 border-emerald-200' },
  fair: { text: 'text-amber-700', box: 'bg-amber-50 border-amber-200' },
  poor: { text: 'text-red-700', box: 'bg-red-50 border-red-200' },
};

function rating(successRate: number): { label: string; tone: keyof typeof TONES } {
  const pct = Math.round(successRate * 100);
  if (pct >= 95) return { label: 'Excellent', tone: 'good' };
  if (meetsTarget(successRate)) return { label: 'Strong', tone: 'good' };
  if (pct >= 60) return { label: 'Moderate', tone: 'fair' };
  if (pct >= 40) return { label: 'At Risk', tone: 'poor' };
  return { label: 'Unlikely', tone: 'poor' };
}

function Headline({ result, plan }: { result: SimulationResult; plan: FirePlan }) {
  const { lifeExpectancy } = plan.personal;
  const endAge = ageLabel(result.projections[result.projections.length - 1], lifeExpectancy);

  let headline: string;
  let label: string;
  let detail: string;
  let tone: keyof typeof TONES;
  if (isMonteCarlo(result)) {
    const shortfall = medianShortfallYear(result);
    headline = fmtChance(result.successRate);
    ({ label, tone } = rating(result.successRate));
    detail = `chance your money lasts to ${endAge}, across simulated markets.`;
    if (shortfall && !meetsTarget(result.successRate)) {
      detail += ` When it falls short, half the time that happens by ${ageLabel(shortfall, lifeExpectancy)}.`;
    }
  } else {
    // One path with fixed returns has a yes/no answer, not a probability
    const unfunded = firstUnfundedYear(result.projections);
    headline = unfunded ? 'No' : 'Yes';
    tone = unfunded ? 'poor' : 'good';
    label = unfunded
      ? `Money runs short at ${ageLabel(unfunded, lifeExpectancy)}`
      : `Money lasts to ${endAge}`;
    detail =
      'if returns are the same every year. Real markets vary, so switch to Monte Carlo in Assumptions to see the odds.';
  }

  return (
    <div className={`flex flex-col items-center justify-center rounded-xl border-2 p-6 text-center ${TONES[tone].box}`}>
      <h3 className="text-sm font-medium uppercase tracking-wider text-gray-600">Will I Make It?</h3>
      <p className={`mt-1 text-6xl font-extrabold tabular-nums ${TONES[tone].text}`}>{headline}</p>
      <p className={`mt-1 text-sm font-semibold ${TONES[tone].text}`}>{label}</p>
      <p className="mt-2 max-w-sm text-xs text-gray-600">{detail}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// What would help
// ---------------------------------------------------------------------------

/** For weak plans only: the tested changes that help most. */
function WhatWouldHelp({ plan }: { plan: FirePlan }) {
  const run = useViewStore((s) => s.scenarioRun);
  const scenarios = useMemo(() => buildScenarios(plan), [plan]);
  const current = run?.plan === plan ? run : null;
  // The comparison further down the page reports the error
  if (current?.error) return null;

  const advice =
    current?.outcomes.length === scenarios.length
      ? buildAdvice(scenarios, current.outcomes, plan.assumptions.simulationMethod === 'monteCarlo')
      : null;

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-gray-800" aria-live="polite">
      <h3 className="mb-2 flex items-center gap-2 font-semibold text-blue-900">
        <Lightbulb aria-hidden className="h-5 w-5 text-blue-600" />
        What would help most
      </h3>
      {advice === null ? (
        <p>Testing a few changes to your plan&hellip;</p>
      ) : (
        <>
          <ul className="list-disc space-y-1 pl-5">
            {advice.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {advice.closing && <p className="mt-2">{advice.closing}</p>}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function SummaryDashboard() {
  const result = usePlanStore((s) => s.result);
  const plan = usePlanStore((s) => s.plan);
  const basis = useViewStore((s) => s.basis);
  if (!result) return null;

  const { projections } = result;
  const last = projections[projections.length - 1];
  const retirementIndex = projections.findIndex((yr) => yr.isRetired);
  const retirementYear = retirementIndex >= 0 ? projections[retirementIndex] : null;

  const currentPortfolio = projections[0].portfolioStart;
  const portfolioAtRetirement = retirementYear
    ? startBalance(projections, retirementIndex, basis)
    : null;
  const retirementIncome = retirementYear
    ? toBasis(
        retirementYear.socialSecurity +
          retirementYear.spouseSocialSecurity +
          retirementYear.pension +
          retirementYear.investmentIncome,
        retirementYear.priceIndex,
        basis,
      )
    : null;
  const ending = endingToBasis(result.medianEndingPortfolio, result, basis);
  const yearsToFI = result.fireAge === null ? null : result.fireAge - plan.personal.age;
  const livingSpending = describeLivingSpending(projections, plan, basis);
  const riskFlags = deriveRiskFlags(projections, basis, plan.personal.lifeExpectancy);

  return (
    <section aria-label="Summary" className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Headline result={result} plan={plan} />

        <div className="flex flex-col items-center justify-center rounded-xl border border-blue-200 bg-blue-50 p-6 text-center">
          <h3 className="text-sm font-medium uppercase tracking-wider text-gray-600">
            Financial Independence Age
          </h3>
          {yearsToFI !== null ? (
            <>
              <p className="mt-1 text-6xl font-extrabold tabular-nums text-blue-700">
                {result.fireAge}
              </p>
              <p className="mt-1 text-sm text-blue-700">
                {yearsToFI > 0 ? `${yearsToFI} years from now` : 'Already there'}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-4xl font-bold text-gray-600">Not reached</p>
              <p className="mt-1 text-sm text-gray-600">within this plan</p>
            </>
          )}
        </div>
      </div>

      {livingSpending && (
        <div className="rounded-xl border border-gray-300 bg-white p-4 text-sm text-gray-800">
          <h3 className="font-semibold text-gray-900">Your living spending will vary</h3>
          <p className="mt-1">
            Your withdrawal strategy raises and cuts living spending as the portfolio changes. So
            success here means the bills were paid, not that spending held up.
          </p>
          <p className="mt-1">
            {livingSpending} Poor markets would push it lower. Amounts are in {BASIS_LABEL[basis]}.
          </p>
        </div>
      )}

      {!meetsTarget(result.successRate) && <WhatWouldHelp plan={plan} />}

      <div>
        <p className="mb-2 text-xs text-gray-600">Amounts in {BASIS_LABEL[basis]}</p>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            icon={<Wallet aria-hidden className="h-5 w-5 text-blue-500" />}
            label="Portfolio Now"
            amount={currentPortfolio}
            sub="Not counting your home"
          />
          <MetricCard
            icon={<PiggyBank aria-hidden className="h-5 w-5 text-emerald-500" />}
            label="Portfolio at Retirement"
            amount={portfolioAtRetirement}
            sub={retirementYear ? `At age ${retirementYear.age}, with average returns` : 'No retirement in this plan'}
          />
          <MetricCard
            icon={<DollarSign aria-hidden className="h-5 w-5 text-amber-500" />}
            label="First-Year Retirement Income"
            amount={retirementIncome}
            sub="Before tax, including withdrawals"
          />
          <MetricCard
            icon={<Target aria-hidden className="h-5 w-5 text-blue-500" />}
            label={isMonteCarlo(result) ? 'Median Ending Portfolio' : 'Ending Portfolio'}
            amount={ending}
            sub={`At ${ageLabel(last, plan.personal.lifeExpectancy)}`}
          />
        </dl>
      </div>

      {riskFlags.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900">
            <AlertTriangle aria-hidden className="h-5 w-5 text-amber-600" />
            Things to Watch
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">
            {riskFlags.map((flag) => (
              <li key={flag}>{flag}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function MetricCard({ icon, label, amount, sub }: {
  icon: React.ReactNode;
  label: string;
  /** null = not applicable to this plan. */
  amount: number | null;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <dt className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-gray-600">
        {icon}
        {label}
      </dt>
      <dd>
        <p className="text-2xl font-bold text-gray-900">
          {amount === null ? 'N/A' : fmtCompact(amount)}
        </p>
        <p className="text-xs text-gray-600">
          {amount !== null && Math.abs(amount) >= 1_000 && `${fmtFull(amount)}. `}
          {sub}
        </p>
      </dd>
    </div>
  );
}
