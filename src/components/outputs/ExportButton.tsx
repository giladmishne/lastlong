'use client';

import { useState, useCallback } from 'react';
import {
  Download,
  FileSpreadsheet,
  Copy,
  Link2,
  Check,
  Loader2,
} from 'lucide-react';
import { usePlanStore } from '../../store/plan-store';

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
  return `${(value * 100).toFixed(1)}%`;
}

// ---------------------------------------------------------------------------
// CSV generation
// ---------------------------------------------------------------------------

function generateCSV(
  projections: Array<{
    year: number;
    age: number;
    earnedIncome: number;
    spouseEarnedIncome: number;
    socialSecurity: number;
    spouseSocialSecurity: number;
    pension: number;
    investmentIncome: number;
    totalIncome: number;
    livingExpenses: number;
    housing: number;
    healthcare: number;
    childEducation: number;
    childSupport: number;
    oneOffExpenses: number;
    totalExpenses: number;
    totalTax: number;
    effectiveTaxRate: number;
    portfolioEnd: number;
    portfolioEndReal: number;
    events: string[];
  }>,
): string {
  const headers = [
    'Year',
    'Age',
    'Earned Income',
    'Spouse Income',
    'Social Security',
    'Spouse SS',
    'Pension',
    'Investment Income',
    'Total Income',
    'Living Expenses',
    'Housing',
    'Healthcare',
    'Child Education',
    'Child Support',
    'One-Off Expenses',
    'Total Expenses',
    'Total Tax',
    'Effective Tax Rate',
    'Portfolio (Nominal)',
    'Portfolio (Real)',
    'Events',
  ];

  const rows = projections.map((yr) =>
    [
      yr.year,
      yr.age,
      yr.earnedIncome,
      yr.spouseEarnedIncome,
      yr.socialSecurity,
      yr.spouseSocialSecurity,
      yr.pension,
      yr.investmentIncome,
      yr.totalIncome,
      yr.livingExpenses,
      yr.housing,
      yr.healthcare,
      yr.childEducation,
      yr.childSupport,
      yr.oneOffExpenses,
      yr.totalExpenses,
      yr.totalTax,
      (yr.effectiveTaxRate * 100).toFixed(1) + '%',
      yr.portfolioEnd,
      yr.portfolioEndReal,
      `"${yr.events.join('; ')}"`,
    ].join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}

// ---------------------------------------------------------------------------
// Text summary generation
// ---------------------------------------------------------------------------

function generateSummary(
  result: NonNullable<ReturnType<typeof usePlanStore.getState>['result']>,
  plan: ReturnType<typeof usePlanStore.getState>['plan'],
): string {
  const first = result.projections[0];
  const retYear = result.projections.find((yr) => yr.isRetired);

  const lines = [
    '== FIRE Plan Summary ==',
    '',
    `Current Age: ${plan.personal.age}`,
    `Target Retirement Age: ${plan.assumptions.targetRetirementAge}`,
    `FI Age: ${result.fireAge ?? 'Not reached'}`,
    `Life Expectancy: ${plan.personal.lifeExpectancy}`,
    '',
    `Success Rate: ${fmtPct(result.successRate)}`,
    '',
    '-- Key Metrics --',
    `Current Net Worth: ${fmtUSD(first?.portfolioStart ?? 0)}`,
    `Portfolio at Retirement: ${fmtUSD(retYear?.portfolioStart ?? 0)}`,
    `Median Ending Portfolio: ${fmtUSD(result.medianEndingPortfolio)}`,
    `10th Percentile: ${fmtUSD(result.percentile10Portfolio)}`,
    `90th Percentile: ${fmtUSD(result.percentile90Portfolio)}`,
    '',
    '-- Income --',
    `Earned Income: ${fmtUSD(plan.income.earnedIncome)}/yr`,
    plan.income.spouseEarnedIncome > 0
      ? `Spouse Income: ${fmtUSD(plan.income.spouseEarnedIncome)}/yr`
      : null,
    `SS Claiming Age: ${plan.income.socialSecurityAge}`,
    '',
    '-- Expenses --',
    `Annual Expenses: ${fmtUSD(plan.expenses.totalAnnual)}`,
    `Retirement Spending: ${plan.expenses.retirementSpendingPercent}% of current`,
    '',
    '-- Assumptions --',
    `Return Rate: ${(plan.assumptions.nominalReturnRate * 100).toFixed(1)}%`,
    `Inflation: ${(plan.assumptions.inflationRate * 100).toFixed(1)}%`,
    `Withdrawal Rate: ${(plan.assumptions.withdrawalRate * 100).toFixed(1)}%`,
    `Withdrawal Strategy: ${plan.assumptions.withdrawalStrategy}`,
    plan.assumptions.simulationMethod === 'monteCarlo'
      ? `Monte Carlo Trials: ${plan.assumptions.monteCarloTrials}`
      : null,
    '',
    `Generated: ${new Date().toLocaleDateString()}`,
  ];

  return lines.filter((l) => l !== null).join('\n');
}

// ---------------------------------------------------------------------------
// Share link generation (base64-encoded plan in URL hash)
// ---------------------------------------------------------------------------

function generateShareLink(plan: ReturnType<typeof usePlanStore.getState>['plan']): string {
  try {
    const json = JSON.stringify(plan);
    const encoded = btoa(encodeURIComponent(json));
    const baseUrl = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
    return `${baseUrl}#plan=${encoded}`;
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Button sub-component
// ---------------------------------------------------------------------------

function ActionButton({
  icon,
  label,
  onClick,
  loading,
  done,
  disabled,
  title,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  loading?: boolean;
  done?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      title={title}
      className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
      ) : done ? (
        <Check className="h-4 w-4 text-emerald-500" />
      ) : (
        icon
      )}
      <span>{done ? 'Done!' : label}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ExportButton() {
  const result = usePlanStore((s) => s.result);
  const plan = usePlanStore((s) => s.plan);

  const [csvDone, setCsvDone] = useState(false);
  const [copyDone, setCopyDone] = useState(false);
  const [shareDone, setShareDone] = useState(false);

  // ── Export PDF ──────────────────────────────────────────────────────
  const handleExportPDF = useCallback(() => {
    window.print();
  }, []);

  // ── Export CSV ──────────────────────────────────────────────────────
  const handleExportCSV = useCallback(() => {
    if (!result) return;

    const csv = generateCSV(result.projections);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fire-projections.csv';
    link.click();
    URL.revokeObjectURL(url);

    setCsvDone(true);
    setTimeout(() => setCsvDone(false), 2000);
  }, [result]);

  // ── Copy Summary ───────────────────────────────────────────────────
  const handleCopySummary = useCallback(async () => {
    if (!result) return;

    const summary = generateSummary(result, plan);
    try {
      await navigator.clipboard.writeText(summary);
      setCopyDone(true);
      setTimeout(() => setCopyDone(false), 2000);
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement('textarea');
      textarea.value = summary;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopyDone(true);
      setTimeout(() => setCopyDone(false), 2000);
    }
  }, [result, plan]);

  // ── Share Link ─────────────────────────────────────────────────────
  const handleShareLink = useCallback(async () => {
    const link = generateShareLink(plan);
    if (!link) return;

    try {
      await navigator.clipboard.writeText(link);
      setShareDone(true);
      setTimeout(() => setShareDone(false), 2000);
    } catch {
      // Fallback
      const textarea = document.createElement('textarea');
      textarea.value = link;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setShareDone(true);
      setTimeout(() => setShareDone(false), 2000);
    }
  }, [plan]);

  // -- No results: only share link is available --
  if (!result) {
    return (
      <div className="flex flex-wrap gap-3">
        <ActionButton
          icon={<Download className="h-4 w-4" />}
          label="Export PDF"
          onClick={handleExportPDF}
          disabled
        />
        <ActionButton
          icon={<FileSpreadsheet className="h-4 w-4" />}
          label="Export CSV"
          onClick={handleExportCSV}
          disabled
        />
        <ActionButton
          icon={<Copy className="h-4 w-4" />}
          label="Copy Summary"
          onClick={handleCopySummary}
          disabled
        />
        <ActionButton
          icon={<Link2 className="h-4 w-4" />}
          label="Copy Link"
          onClick={handleShareLink}
          done={shareDone}
          title="Copies a URL that encodes all your current inputs"
        />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-3">
      <ActionButton
        icon={<Download className="h-4 w-4" />}
        label="Export PDF"
        onClick={handleExportPDF}
      />
      <ActionButton
        icon={<FileSpreadsheet className="h-4 w-4" />}
        label="Export CSV"
        onClick={handleExportCSV}
        done={csvDone}
      />
      <ActionButton
        icon={<Copy className="h-4 w-4" />}
        label="Copy Summary"
        onClick={handleCopySummary}
        done={copyDone}
      />
      <ActionButton
        icon={<Link2 className="h-4 w-4" />}
        label="Copy Link"
        onClick={handleShareLink}
        done={shareDone}
        title="Copies a URL that encodes all your current inputs"
      />
    </div>
  );
}
