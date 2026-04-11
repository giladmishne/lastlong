'use client';

import { useMemo } from 'react';
import { GitCompareArrows, Calendar, TrendingUp, Wallet, Info } from 'lucide-react';
import { usePlanStore } from '../../store/plan-store';
import type { YearProjection } from '../../engine/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmtUSD(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function fmtPct(value: number): string {
  return `${(value * 100).toFixed(0)}%`;
}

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
  baseFireAge: number | null,
  targetRetirementAge: number,
  savingsRate: number,
  nominalReturnRate: number,
): Scenario[] {
  // Helper: find the projection at a given age
  const atAge = (age: number): YearProjection | undefined =>
    projections.find((yr) => yr.age === age);

  // Base scenario: use the planned retirement age (not FI age, which may differ)
  const baseRetAge = targetRetirementAge;
  const baseRetYr = atAge(baseRetAge);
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

  // For extra-years scenarios, estimate conservatively:
  // Extra portfolio = extra years of savings + compounded growth on existing portfolio
  const annualSavings = savingsRate;

  for (const { extraYears, label, delta } of [
    { extraYears: 2, label: 'Work 2 More Years', delta: '+2 years' },
    { extraYears: 5, label: 'Work 5 More Years', delta: '+5 years' },
  ]) {
    const newRetAge = baseRetAge + extraYears;
    const yrAtNewAge = atAge(newRetAge);

    if (yrAtNewAge) {
      // Use actual projection data for the portfolio value at that age
      const portfolioAtRet = yrAtNewAge.portfolioEnd;
      const monthlyIncome = Math.round((portfolioAtRet * 0.04) / 12);

      scenarios.push({
        label,
        retirementAge: newRetAge,
        successRate: null, // We do NOT fabricate a success rate
        portfolioAtRetirement: portfolioAtRet,
        monthlyRetirementIncome: monthlyIncome,
        isEstimate: true,
        delta,
      });
    } else {
      // Rough estimate when projection data does not extend far enough:
      // portfolio grows by return rate + additional savings each year
      let estimated = basePortfolioAtRet;
      for (let y = 0; y < extraYears; y++) {
        estimated = estimated * (1 + nominalReturnRate) + annualSavings;
      }
      const monthlyIncome = Math.round((estimated * 0.04) / 12);

      scenarios.push({
        label,
        retirementAge: newRetAge,
        successRate: null,
        portfolioAtRetirement: Math.max(0, Math.round(estimated)),
        monthlyRetirementIncome: monthlyIncome,
        isEstimate: true,
        delta,
      });
    }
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

    // Estimate annual savings from income minus expenses
    const totalIncome = plan.income.earnedIncome + plan.income.spouseEarnedIncome;
    const annualSavings = Math.max(
      0,
      totalIncome - plan.expenses.totalAnnual,
    );

    return deriveScenarios(
      result.projections,
      result.successRate,
      result.fireAge,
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
                      {fmtPct(sc.successRate)}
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
                    {fmtUSD(sc.portfolioAtRetirement)}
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
                    {fmtUSD(sc.monthlyRetirementIncome)}/mo
                  </span>
                </div>
              </div>

              {/* Comparison vs base */}
              {!isBase && scenarios[0] && (
                <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  ~{fmtUSD(sc.portfolioAtRetirement - scenarios[0].portfolioAtRetirement)}{' '}
                  more at retirement vs. current plan
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
        <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
        <p className="text-xs text-amber-800">
          The &ldquo;Work 2/5 More Years&rdquo; scenarios are rough estimates
          based on your current portfolio trajectory. They do not re-run the
          full Monte Carlo simulation and do not account for changes in Social
          Security timing, tax brackets, or sequence-of-returns risk. For an
          accurate comparison, adjust your retirement age in the{' '}
          <strong>Assumptions</strong> tab and re-run the simulation.
        </p>
      </div>
    </section>
  );
}
