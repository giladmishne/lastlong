'use client';

import { useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  PiggyBank,
  AlertTriangle,
  Target,
  Wallet,
} from 'lucide-react';
import { usePlanStore } from '../../store/plan-store';
import type { YearProjection } from '../../engine/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmt(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `$${(value / 1_000).toFixed(0)}k`;
  }
  return `$${value.toFixed(0)}`;
}

function fmtFull(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function scoreColor(rate: number): string {
  if (rate >= 0.8) return 'text-emerald-600';
  if (rate >= 0.6) return 'text-amber-500';
  return 'text-red-600';
}

function scoreBg(rate: number): string {
  if (rate >= 0.8) return 'bg-emerald-50 border-emerald-200';
  if (rate >= 0.6) return 'bg-amber-50 border-amber-200';
  return 'bg-red-50 border-red-200';
}

function scoreLabel(rate: number): string {
  if (rate >= 0.95) return 'Excellent';
  if (rate >= 0.8) return 'Strong';
  if (rate >= 0.6) return 'Moderate';
  if (rate >= 0.4) return 'At Risk';
  return 'Unlikely';
}

// ---------------------------------------------------------------------------
// Risk flag derivation
// ---------------------------------------------------------------------------

function deriveRiskFlags(projections: YearProjection[]): string[] {
  const flags: string[] = [];

  // Find max child-related expenses
  let maxChildYear: YearProjection | null = null;
  let maxChildCost = 0;
  for (const yr of projections) {
    const childTotal = yr.childEducation + yr.childSupport;
    if (childTotal > maxChildCost) {
      maxChildCost = childTotal;
      maxChildYear = yr;
    }
  }
  if (maxChildYear && maxChildCost > 20_000) {
    flags.push(
      `Peak child-related costs of ${fmtFull(maxChildCost)}/yr at age ${maxChildYear.age} — plan for this phase`,
    );
  }

  // Healthcare costs before Medicare (age 65)
  const preMedicareHealthcare = projections
    .filter((yr) => yr.age < 65 && yr.isRetired)
    .reduce((sum, yr) => sum + yr.healthcare, 0);
  if (preMedicareHealthcare > 50_000) {
    flags.push(
      `Pre-Medicare healthcare totals ${fmtFull(preMedicareHealthcare)} — consider an ACA plan or HSA strategy`,
    );
  }

  // Years where portfolio declines significantly
  const declineYears = projections.filter(
    (yr) => yr.portfolioEnd < yr.portfolioStart * 0.9 && yr.isRetired,
  );
  if (declineYears.length > 3) {
    flags.push(
      `Portfolio drops >10% in ${declineYears.length} retirement years — review withdrawal rate`,
    );
  }

  // Stress events present
  const stressYears = projections.filter((yr) => yr.stressEventCosts > 0);
  if (stressYears.length > 0) {
    const totalStress = stressYears.reduce(
      (s, yr) => s + yr.stressEventCosts,
      0,
    );
    flags.push(
      `Stress events total ${fmtFull(totalStress)} — ensure adequate emergency reserves`,
    );
  }

  // One-off expenses cluster
  const oneOffTotal = projections.reduce(
    (s, yr) => s + yr.oneOffExpenses,
    0,
  );
  if (oneOffTotal > 100_000) {
    flags.push(
      `One-off expenses total ${fmtFull(oneOffTotal)} over the plan horizon`,
    );
  }

  // Years where total tax rate exceeds 35%
  const highTaxYears = projections.filter(
    (yr) => yr.effectiveTaxRate > 0.35 && yr.totalIncome > 0,
  );
  if (highTaxYears.length > 5) {
    flags.push(
      `Effective tax rate exceeds 35% in ${highTaxYears.length} years — explore Roth conversions or tax-loss harvesting`,
    );
  }

  // Portfolio goes to zero
  const zeroYear = projections.find(
    (yr) => yr.portfolioEnd <= 0 && yr.isRetired,
  );
  if (zeroYear) {
    flags.push(
      `Portfolio depleted at age ${zeroYear.age} — consider delaying retirement or reducing spending`,
    );
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function SummaryDashboard() {
  const result = usePlanStore((s) => s.result);
  const plan = usePlanStore((s) => s.plan);

  const metrics = useMemo(() => {
    if (!result) return null;

    const projections = result.projections;
    const first = projections[0];
    const retirementYear = projections.find((yr) => yr.isRetired);
    const lastYear = projections[projections.length - 1];

    // Current net worth = first year portfolio start
    const currentNetWorth = first?.portfolioStart ?? 0;

    // Portfolio at retirement
    const portfolioAtRetirement = retirementYear?.portfolioStart ?? 0;

    // Annual retirement income (first full retirement year)
    const retirementIncome = retirementYear
      ? retirementYear.socialSecurity +
        retirementYear.spouseSocialSecurity +
        retirementYear.pension +
        retirementYear.investmentIncome
      : 0;

    // Years to FI
    const yearsToFI =
      result.fireAge !== null ? result.fireAge - plan.personal.age : null;

    return {
      currentNetWorth,
      portfolioAtRetirement,
      retirementIncome,
      medianEnding: result.medianEndingPortfolio,
      yearsToFI,
      lastAge: lastYear?.age ?? plan.personal.lifeExpectancy,
      riskFlags: deriveRiskFlags(projections),
    };
  }, [result, plan.personal.age, plan.personal.lifeExpectancy]);

  // -- Empty state --
  if (!result) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
        <Target className="mx-auto mb-3 h-12 w-12 text-gray-300" />
        <h2 className="text-lg font-semibold text-gray-700">
          No Results Yet
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Fill in your plan details and hit Calculate to see your FIRE
          projection.
        </p>
      </div>
    );
  }

  if (!metrics) return null;

  const successPct = Math.round(result.successRate * 100);

  return (
    <section className="space-y-6">
      {/* ── Hero Score + FIRE Age ────────────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Success Score */}
        <div
          className={`flex flex-col items-center justify-center rounded-xl border-2 p-6 ${scoreBg(result.successRate)}`}
        >
          <span className="text-sm font-medium uppercase tracking-wider text-gray-500">
            Will I Make It?
          </span>
          <span
            className={`mt-1 text-6xl font-extrabold tabular-nums ${scoreColor(result.successRate)}`}
          >
            {successPct}%
          </span>
          <span
            className={`mt-1 text-sm font-semibold ${scoreColor(result.successRate)}`}
          >
            {scoreLabel(result.successRate)}
          </span>
          <span className="mt-2 text-xs text-gray-500">
            probability of not running out of money
          </span>
        </div>

        {/* FIRE Age */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-blue-200 bg-blue-50 p-6">
          <span className="text-sm font-medium uppercase tracking-wider text-gray-500">
            Financial Independence Age
          </span>
          {result.fireAge !== null ? (
            <>
              <span className="mt-1 text-6xl font-extrabold tabular-nums text-blue-700">
                {result.fireAge}
              </span>
              <span className="mt-1 text-sm text-blue-600">
                {metrics.yearsToFI !== null && metrics.yearsToFI > 0
                  ? `${metrics.yearsToFI} years from now`
                  : 'Already FI!'}
              </span>
            </>
          ) : (
            <>
              <span className="mt-1 text-4xl font-bold text-gray-400">
                N/A
              </span>
              <span className="mt-1 text-sm text-gray-500">
                FI not reached within plan horizon
              </span>
            </>
          )}
        </div>
      </div>

      {/* ── Key Metrics Grid ─────────────────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          icon={<Wallet className="h-5 w-5 text-blue-500" />}
          label="Current Net Worth"
          value={fmt(metrics.currentNetWorth)}
          sub={fmtFull(metrics.currentNetWorth)}
        />
        <MetricCard
          icon={<PiggyBank className="h-5 w-5 text-emerald-500" />}
          label="Portfolio at Retirement"
          value={fmt(metrics.portfolioAtRetirement)}
          sub={fmtFull(metrics.portfolioAtRetirement)}
        />
        <MetricCard
          icon={<DollarSign className="h-5 w-5 text-amber-500" />}
          label="Annual Retirement Income"
          value={fmt(metrics.retirementIncome)}
          sub={`${fmtFull(metrics.retirementIncome)}/yr`}
        />
        <MetricCard
          icon={
            result.medianEndingPortfolio >= metrics.currentNetWorth ? (
              <TrendingUp className="h-5 w-5 text-emerald-500" />
            ) : (
              <TrendingDown className="h-5 w-5 text-red-500" />
            )
          }
          label="Median Ending Portfolio"
          value={fmt(result.medianEndingPortfolio)}
          sub={`At age ${metrics.lastAge}`}
        />
      </div>

      {/* ── Risk Flags ───────────────────────────────────────────────── */}
      {metrics.riskFlags.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="mb-2 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <h3 className="text-sm font-semibold text-amber-800">
              Risk Flags
            </h3>
          </div>
          <ul className="space-y-1">
            {metrics.riskFlags.map((flag, i) => (
              <li
                key={i}
                className="flex items-start gap-2 text-sm text-amber-900"
              >
                <span className="mt-0.5 block h-1.5 w-1.5 flex-shrink-0 rounded-full bg-amber-500" />
                {flag}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Metric Card sub-component
// ---------------------------------------------------------------------------

function MetricCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="mb-1 flex items-center gap-2">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wider text-gray-500">
          {label}
        </span>
      </div>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-500">{sub}</p>
    </div>
  );
}
