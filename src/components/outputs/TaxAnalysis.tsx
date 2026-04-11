'use client';

import { useState, useMemo } from 'react';
import {
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { Receipt, ChevronDown, ChevronUp } from 'lucide-react';
import { usePlanStore } from '../../store/plan-store';
import type { YearProjection } from '../../engine/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmtUSD(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `$${Math.round(value / 1_000)}k`;
  }
  return `$${Math.round(value)}`;
}

function fmtFull(value: number): string {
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
// Tooltips
// ---------------------------------------------------------------------------

function TaxRateTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: number;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3 text-sm shadow-lg">
      <p className="mb-1.5 font-semibold text-gray-900">Age {label}</p>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span
            className="inline-block h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: p.color }}
          />
          <span className="text-gray-600">{p.name}:</span>
          <span className="font-medium text-gray-900">
            {fmtPct(p.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

function TaxBreakdownTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string; fill?: string }>;
  label?: number;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3 text-sm shadow-lg">
      <p className="mb-1.5 font-semibold text-gray-900">Age {label}</p>
      {payload
        .filter((p) => p.value > 0)
        .map((p, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: p.color || p.fill }}
            />
            <span className="text-gray-600">{p.name}:</span>
            <span className="font-medium text-gray-900">
              {fmtFull(p.value)}
            </span>
          </div>
        ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Roth Conversion Window Detection
// ---------------------------------------------------------------------------

function findRothConversionWindow(
  projections: YearProjection[],
): { startAge: number; endAge: number } | null {
  // Look for period after retirement but before SS / high income
  // where effective tax rate dips significantly
  const retired = projections.filter((yr) => yr.isRetired);
  if (retired.length < 3) return null;

  // Find the low-tax window: retired, no SS yet, low effective rate
  const lowTaxYears = retired.filter(
    (yr) =>
      yr.socialSecurity === 0 &&
      yr.spouseSocialSecurity === 0 &&
      yr.effectiveTaxRate < 0.2,
  );

  if (lowTaxYears.length < 2) return null;

  return {
    startAge: lowTaxYears[0].age,
    endAge: lowTaxYears[lowTaxYears.length - 1].age,
  };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function TaxAnalysis() {
  const result = usePlanStore((s) => s.result);
  const [showTable, setShowTable] = useState(false);

  const { rateData, breakdownData, rothWindow, tableRows, rmdFlags } =
    useMemo(() => {
      if (!result)
        return {
          rateData: [],
          breakdownData: [],
          rothWindow: null,
          tableRows: [],
          rmdFlags: [] as number[],
        };

      const projections = result.projections;

      const rateData = projections.map((yr) => ({
        age: yr.age,
        effectiveRate: yr.effectiveTaxRate,
      }));

      const breakdownData = projections.map((yr) => ({
        age: yr.age,
        federal: yr.federalTax,
        state: yr.stateTax,
        fica: yr.ficaTax,
        capitalGains: yr.capitalGainsTax,
      }));

      const rothWindow = findRothConversionWindow(projections);

      const tableRows = projections.map((yr) => ({
        year: yr.year,
        age: yr.age,
        ordinaryIncome: yr.ordinaryIncome,
        ltcg: yr.longTermCapitalGains,
        totalTax: yr.totalTax,
        effectiveRate: yr.effectiveTaxRate,
        isRetired: yr.isRetired,
      }));

      // Flag years where large traditional withdrawals (proxy for RMDs)
      // push effective tax rate up significantly
      const rmdFlags: number[] = [];
      for (let i = 1; i < projections.length; i++) {
        const curr = projections[i];
        const prev = projections[i - 1];
        if (
          curr.age >= 73 &&
          curr.effectiveTaxRate > prev.effectiveTaxRate + 0.05 &&
          curr.investmentIncome > prev.investmentIncome * 1.3
        ) {
          rmdFlags.push(curr.age);
        }
      }

      return { rateData, breakdownData, rothWindow, tableRows, rmdFlags };
    }, [result]);

  // -- Empty state --
  if (!result) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
        <Receipt className="mx-auto mb-3 h-12 w-12 text-gray-300" />
        <h2 className="text-lg font-semibold text-gray-700">
          Tax Analysis
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Run a simulation to see your tax projections.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-6">
      <h2 className="text-lg font-semibold text-gray-900">Tax Analysis</h2>

      {/* ── Roth Conversion Window Callout ─────────────────────────── */}
      {rothWindow && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
          <h3 className="text-sm font-semibold text-indigo-800">
            Roth Conversion Opportunity
          </h3>
          <p className="mt-1 text-sm text-indigo-700">
            Ages {rothWindow.startAge}&ndash;{rothWindow.endAge}: You have a
            low-tax window between retirement and Social Security / RMDs.
            Consider Roth conversions during this period to reduce future tax
            burden.
          </p>
        </div>
      )}

      {/* ── RMD warnings ──────────────────────────────────────────── */}
      {rmdFlags.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h3 className="text-sm font-semibold text-amber-800">
            RMD Tax Impact
          </h3>
          <p className="mt-1 text-sm text-amber-700">
            At age{rmdFlags.length > 1 ? 's' : ''}{' '}
            {rmdFlags.join(', ')}, required minimum distributions
            significantly increase your effective tax rate.
          </p>
        </div>
      )}

      {/* ── Effective Tax Rate Chart ──────────────────────────────── */}
      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <h3 className="mb-3 text-sm font-semibold text-gray-700">
          Effective Tax Rate Over Time
        </h3>
        <ResponsiveContainer width="100%" height={250}>
          <LineChart
            data={rateData}
            margin={{ top: 5, right: 20, left: 10, bottom: 10 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              dataKey="age"
              tick={{ fontSize: 11, fill: '#6b7280' }}
              label={{
                value: 'Age',
                position: 'insideBottom',
                offset: -5,
                style: { fontSize: 12, fill: '#9ca3af' },
              }}
            />
            <YAxis
              tickFormatter={fmtPct}
              tick={{ fontSize: 11, fill: '#6b7280' }}
              width={55}
              domain={[0, 'auto']}
            />
            <Tooltip content={<TaxRateTooltip />} />
            <Line
              type="monotone"
              dataKey="effectiveRate"
              name="Effective Rate"
              stroke="#6366f1"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: '#6366f1' }}
            />

            {/* Shade the Roth conversion window */}
            {rothWindow && (
              <>
                {/* We use a reference area approach by adding a subtle band */}
              </>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* ── Tax Breakdown (Stacked Area) ──────────────────────────── */}
      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <h3 className="mb-3 text-sm font-semibold text-gray-700">
          Tax Breakdown by Type
        </h3>
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart
            data={breakdownData}
            margin={{ top: 5, right: 20, left: 10, bottom: 10 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              dataKey="age"
              tick={{ fontSize: 11, fill: '#6b7280' }}
              label={{
                value: 'Age',
                position: 'insideBottom',
                offset: -5,
                style: { fontSize: 12, fill: '#9ca3af' },
              }}
            />
            <YAxis
              tickFormatter={fmtUSD}
              tick={{ fontSize: 11, fill: '#6b7280' }}
              width={70}
            />
            <Tooltip content={<TaxBreakdownTooltip />} />
            <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />

            <Area
              type="monotone"
              dataKey="federal"
              name="Federal"
              stackId="tax"
              stroke="#3b82f6"
              fill="#3b82f6"
              fillOpacity={0.6}
            />
            <Area
              type="monotone"
              dataKey="state"
              name="State"
              stackId="tax"
              stroke="#10b981"
              fill="#10b981"
              fillOpacity={0.6}
            />
            <Area
              type="monotone"
              dataKey="fica"
              name="FICA"
              stackId="tax"
              stroke="#f59e0b"
              fill="#f59e0b"
              fillOpacity={0.6}
            />
            <Area
              type="monotone"
              dataKey="capitalGains"
              name="Capital Gains"
              stackId="tax"
              stroke="#8b5cf6"
              fill="#8b5cf6"
              fillOpacity={0.6}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* ── Tax Detail Table (collapsible) ────────────────────────── */}
      <div className="rounded-xl border border-gray-200 bg-white">
        <button
          onClick={() => setShowTable(!showTable)}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50"
        >
          <span>Year-by-Year Tax Detail</span>
          {showTable ? (
            <ChevronUp className="h-4 w-4 text-gray-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-gray-400" />
          )}
        </button>

        {showTable && (
          <div className="max-h-[400px] overflow-auto border-t border-gray-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-100">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-gray-600">
                    Year
                  </th>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-gray-600">
                    Age
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-gray-600">
                    Ordinary Income
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-gray-600">
                    LTCG
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-gray-600">
                    Total Tax
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-gray-600">
                    Eff. Rate
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {tableRows.map((row, i) => {
                  const isHighTax = row.effectiveRate > 0.35;
                  const isRMD = rmdFlags.includes(row.age);
                  return (
                    <tr
                      key={row.year}
                      className={`${
                        isRMD
                          ? 'bg-amber-50'
                          : isHighTax
                            ? 'bg-red-50/40'
                            : i % 2 === 0
                              ? 'bg-white'
                              : 'bg-gray-50/50'
                      }`}
                    >
                      <td className="px-3 py-1.5 text-gray-800">
                        {row.year}
                      </td>
                      <td className="px-3 py-1.5 text-gray-800">
                        {row.age}
                        {isRMD && (
                          <span className="ml-1 inline-block rounded bg-amber-200 px-1 text-[10px] font-medium text-amber-800">
                            RMD
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono text-xs text-gray-800">
                        {fmtFull(row.ordinaryIncome)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono text-xs text-gray-800">
                        {fmtFull(row.ltcg)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono text-xs text-gray-800">
                        {fmtFull(row.totalTax)}
                      </td>
                      <td
                        className={`px-3 py-1.5 text-right font-mono text-xs font-medium ${
                          isHighTax ? 'text-red-700' : 'text-gray-800'
                        }`}
                      >
                        {fmtPct(row.effectiveRate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
