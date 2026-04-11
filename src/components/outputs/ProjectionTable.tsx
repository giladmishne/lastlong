'use client';

import { useState, useMemo, useCallback } from 'react';
import { Table, ArrowUpDown } from 'lucide-react';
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

type DollarMode = 'nominal' | 'real';

/** Determine row color class based on portfolio change. */
function rowColorClass(yr: YearProjection): string {
  const delta = yr.portfolioEnd - yr.portfolioStart;
  const pct = yr.portfolioStart > 0 ? delta / yr.portfolioStart : 0;
  if (pct > 0.01) return 'bg-emerald-50/60';
  if (pct < -0.01) return 'bg-red-50/60';
  return 'bg-amber-50/40';
}

/** Build event badges from the events array. */
function EventBadges({ events }: { events: string[] }) {
  if (events.length === 0) return null;
  return (
    <div className="mt-0.5 flex flex-wrap gap-1">
      {events.map((e, i) => (
        <span
          key={i}
          className="inline-block rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-medium leading-tight text-blue-700"
        >
          {e}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Column definitions
// ---------------------------------------------------------------------------

interface Column {
  key: string;
  label: string;
  shortLabel?: string;
  getValue: (yr: YearProjection, mode: DollarMode) => string | number;
  align?: 'left' | 'right';
  numeric?: boolean;
  highlight?: boolean;
}

const columns: Column[] = [
  {
    key: 'year',
    label: 'Year',
    getValue: (yr) => yr.year,
    align: 'left',
  },
  {
    key: 'age',
    label: 'Age',
    getValue: (yr) => yr.age,
    align: 'left',
  },
  {
    key: 'portfolio',
    label: 'Portfolio Balance',
    shortLabel: 'Balance',
    getValue: (yr, mode) =>
      fmtUSD(mode === 'real' ? yr.portfolioEndReal : yr.portfolioEnd),
    align: 'right',
    numeric: true,
    highlight: true,
  },
  {
    key: 'earnedIncome',
    label: 'Earned Income',
    shortLabel: 'Earned',
    getValue: (yr, mode) =>
      fmtUSD(mode === 'real' ? yr.totalIncomeReal * (yr.earnedIncome / (yr.totalIncome || 1)) : yr.earnedIncome + yr.spouseEarnedIncome),
    align: 'right',
    numeric: true,
  },
  {
    key: 'ssIncome',
    label: 'SS Income',
    shortLabel: 'SS',
    getValue: (yr) =>
      fmtUSD(yr.socialSecurity + yr.spouseSocialSecurity),
    align: 'right',
    numeric: true,
  },
  {
    key: 'totalIncome',
    label: 'Total Income',
    shortLabel: 'Income',
    getValue: (yr, mode) =>
      fmtUSD(mode === 'real' ? yr.totalIncomeReal : yr.totalIncome),
    align: 'right',
    numeric: true,
  },
  {
    key: 'totalExpenses',
    label: 'Total Expenses',
    shortLabel: 'Expenses',
    getValue: (yr, mode) =>
      fmtUSD(mode === 'real' ? yr.totalExpensesReal : yr.totalExpenses),
    align: 'right',
    numeric: true,
  },
  {
    key: 'totalTax',
    label: 'Taxes',
    getValue: (yr) => fmtUSD(yr.totalTax),
    align: 'right',
    numeric: true,
  },
  {
    key: 'net',
    label: 'Net Cash Flow',
    shortLabel: 'Net',
    getValue: (yr, mode) => {
      const income = mode === 'real' ? yr.totalIncomeReal : yr.totalIncome;
      const expenses =
        mode === 'real' ? yr.totalExpensesReal : yr.totalExpenses;
      return fmtUSD(income - expenses - yr.totalTax);
    },
    align: 'right',
    numeric: true,
  },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ProjectionTable() {
  const result = usePlanStore((s) => s.result);
  const [mode, setMode] = useState<DollarMode>('nominal');

  const projections = useMemo(
    () => result?.projections ?? [],
    [result],
  );

  const toggleMode = useCallback(() => {
    setMode((m) => (m === 'nominal' ? 'real' : 'nominal'));
  }, []);

  // -- Empty state --
  if (!result) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
        <Table className="mx-auto mb-3 h-12 w-12 text-gray-300" />
        <h2 className="text-lg font-semibold text-gray-700">
          Projection Table
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Run a simulation to see your year-by-year projections.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-3">
      {/* Header + Toggle */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">
          Year-by-Year Projections
        </h2>
        <button
          onClick={toggleMode}
          className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          {mode === 'nominal' ? 'Nominal $' : "Real $ (today's)"}
        </button>
      </div>

      {/* Scrollable table */}
      <div className="max-h-[600px] overflow-auto rounded-xl border border-gray-200">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="sticky top-0 z-10 bg-gray-100">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`whitespace-nowrap px-3 py-2.5 text-xs font-semibold uppercase tracking-wider ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  } ${col.highlight ? 'text-blue-700 bg-blue-50/50' : 'text-gray-600'}`}
                >
                  {col.shortLabel ?? col.label}
                </th>
              ))}
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-gray-600">
                Events
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {projections.map((yr, i) => {
              const hasEvents = yr.events.length > 0;
              return (
                <tr
                  key={yr.year}
                  className={`${
                    hasEvents
                      ? 'border-l-4 border-l-blue-400'
                      : i % 2 === 0
                        ? 'bg-white'
                        : 'bg-gray-50/50'
                  } ${!hasEvents ? rowColorClass(yr) : ''} transition-colors hover:bg-blue-50/30`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`whitespace-nowrap px-3 py-2 tabular-nums ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      } ${col.numeric ? 'font-mono text-xs' : 'text-sm'} ${
                        col.highlight ? 'font-semibold text-gray-900 bg-blue-50/30' : 'text-gray-800'
                      }`}
                    >
                      {col.getValue(yr, mode)}
                    </td>
                  ))}
                  <td className="px-3 py-2">
                    <EventBadges events={yr.events} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-400">
        {mode === 'nominal'
          ? 'Values shown in nominal (future) dollars.'
          : "Values shown in today's purchasing power."}
      </p>
    </section>
  );
}
