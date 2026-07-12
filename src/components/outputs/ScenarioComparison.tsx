'use client';

import { useMemo } from 'react';
import { GitCompareArrows, Calendar, TrendingUp, Wallet, Info } from 'lucide-react';
import { usePlanStore } from '../../store/plan-store';
import type { YearProjection } from '../../engine/types';
import { fmtFull, fmtPct } from './format';

interface Scenario {
  label: string;
  retirementAge: number;
  successRate: number | null; // null = not computed, only estimated
  portfolioAtRetirement: number;
  monthlyRetirementIncome: number;
  isEstimate: boolean;
  delta: string;
}

// ---------------------------------------------------------------------------
// Scenario derivation (what-if based on current projection)
// ---------------------------------------------------------------------------

function deriveScenarios(
  projections: YearProjection[],
  baseSuccessRate: number,
  targetRetirementAge: number,
  annualSavings: number,
  nominalReturnRate: number,
): Scenario[] {
  // Base scenario: use the planned retirement age (not FI age, which may differ)
  const baseRetAge = targetRetirementAge;
  const baseRetYr = projections.find((yr) => yr.age === baseRetAge);
  const basePortfolioAtRet = baseRetYr?.portfolioEnd ?? 0;

  // Estimate monthly income from 4% rule on portfolio
  const baseMonthlyIncome = Math.round((basePortfolioAtRet * 0.04) / 12);

  const scenarios: Scenario[] = [
    {
      label: 'Current Plan',
      retirementAge: baseRetAge,
      successRate: baseSuccessRate,
      portfolioAtRetirement: basePortfolioAtRet,
      monthlyRetirementIncome: baseMonthlyIncome,
      isEstimate: false,
      delta: 'Current plan',
    },
  ];

  // Work-longer scenarios are always estimated by compounding: start from the
  // base-retirement portfolio and grow it each extra working year (returns +
  // continued savings). The current projection can NOT be read at the later
  // age — on that trajectory the user has already retired and is withdrawing.
  for (const { extraYears, label, delta } of [
    { extraYears: 2, label: 'Work 2 More Years', delta: '+2 years' },
    { extraYears: 5, label: 'Work 5 More Years', delta: '+5 years' },
  ]) {
    let estimated = basePortfolioAtRet;
    for (let y = 0; y < extraYears; y++) {
      estimated = estimated * (1 + nominalReturnRate) + annualSavings;
    }
    const monthlyIncome = Math.round((estimated * 0.04) / 12);

    scenarios.push({
      label,
      retirementAge: baseRetAge + extraYears,
      successRate: null, // We do NOT fabricate a success rate
      portfolioAtRetirement: Math.max(0, Math.round(estimated)),
      monthlyRetirementIncome: monthlyIncome,
      isEstimate: true,
      delta,
    });
  }

  return scenarios;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ScenarioComparison() {
  const result = usePlanStore((s) => s.result);
  const plan = usePlanStore((s) => s.plan);

  const scenarios = useMemo(() => {
    if (!result) return [];

    // Estimate annual savings while working: gross household income minus a
    // tax haircut at the deterministic run's year-0 effective rate, minus
    // expenses. A deliberately rough approximation — this panel is estimates.
    const totalIncome = plan.income.earnedIncome + plan.income.spouseEarnedIncome;
    const estTaxRate = result.projections[0]?.effectiveTaxRate ?? 0;
    const annualSavings = Math.max(
      0,
      totalIncome * (1 - estTaxRate) - plan.expenses.totalAnnual,
    );

    return deriveScenarios(
      result.projections,
      result.successRate,
      plan.assumptions.targetRetirementAge,
      annualSavings,
      plan.assumptions.nominalReturnRate,
    );
  }, [result, plan.assumptions.targetRetirementAge, plan.income.earnedIncome, plan.income.spouseEarnedIncome, plan.expenses.totalAnnual, plan.assumptions.nominalReturnRate]);

  // -- Empty state --
  if (!result) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
        <GitCompareArrows className="mx-auto mb-3 h-12 w-12 text-gray-300" />
        <h2 className="text-lg font-semibold text-gray-700">
          Scenario Comparison
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Run a simulation to compare retirement timing scenarios.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">
          What If You Worked Longer?
        </h2>
        <p className="text-sm text-gray-500">
          Your current plan results are shown alongside rough estimates for
          delayed retirement.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {scenarios.map((sc, i) => {
          const isBase = i === 0;
          return (
            <div
              key={sc.label}
              className={`relative rounded-xl border p-5 ${
                isBase
                  ? 'border-blue-300 bg-blue-50/50'
                  : 'border-gray-200 bg-white'
              }`}
            >
              {/* Badge */}
              <span
                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  isBase
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                {isBase ? sc.delta : `${sc.delta} (estimate)`}
              </span>

              <h3 className="mt-3 text-base font-bold text-gray-900">
                {sc.label}
              </h3>

              <div className="mt-4 space-y-3">
                {/* Retirement Age */}
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-sm text-gray-600">
                    <Calendar className="h-3.5 w-3.5" />
                    Retire at
                  </span>
                  <span className="text-sm font-bold text-gray-900">
                    {sc.retirementAge}
                  </span>
                </div>

                {/* Success Rate - only show for base */}
                {sc.successRate !== null && (
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-sm text-gray-600">
                      <TrendingUp className="h-3.5 w-3.5" />
                      Success rate
                    </span>
                    <span
                      className={`text-sm font-bold ${
                        sc.successRate >= 0.8
                          ? 'text-emerald-600'
                          : sc.successRate >= 0.6
                            ? 'text-amber-600'
                            : 'text-red-600'
                      }`}
                    >
                      {fmtPct(sc.successRate, 0)}
                    </span>
                  </div>
                )}

                {/* Portfolio at Retirement */}
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-sm text-gray-600">
                    <Wallet className="h-3.5 w-3.5" />
                    Portfolio at retirement
                  </span>
                  <span className="text-sm font-bold text-gray-900">
                    {sc.isEstimate ? '~' : ''}
                    {fmtFull(sc.portfolioAtRetirement)}
                  </span>
                </div>

                {/* Monthly Income (4% rule) */}
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-sm text-gray-600">
                    <Wallet className="h-3.5 w-3.5" />
                    Monthly income (4% rule)
                  </span>
                  <span className="text-sm font-bold text-gray-900">
                    {sc.isEstimate ? '~' : ''}
                    {fmtFull(sc.monthlyRetirementIncome)}/mo
                  </span>
                </div>
              </div>

              {/* Comparison vs base (sign-aware) */}
              {!isBase && scenarios[0] && (
                <div
                  className={`mt-3 rounded-lg px-3 py-2 text-xs ${
                    sc.portfolioAtRetirement >= scenarios[0].portfolioAtRetirement
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  ~{fmtFull(Math.abs(sc.portfolioAtRetirement - scenarios[0].portfolioAtRetirement))}{' '}
                  {sc.portfolioAtRetirement >= scenarios[0].portfolioAtRetirement
                    ? 'more'
                    : 'less'}{' '}
                  at retirement vs. current plan
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
        <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
        <p className="text-xs text-amber-800">
          The &ldquo;Work 2/5 More Years&rdquo; scenarios are rough estimates:
          your portfolio at the planned retirement age, compounded at your
          assumed return with continued after-tax savings for the extra years.
          They do not re-run the full Monte Carlo simulation and do not account
          for changes in Social Security timing, tax brackets, or
          sequence-of-returns risk. For an accurate comparison, adjust your
          retirement age in the <strong>Assumptions</strong> tab and re-run the
          simulation.
        </p>
      </div>
    </section>
  );
}
