'use client';

import { useMemo } from 'react';
import {
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ComposedChart,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { usePlanStore } from '../../store/plan-store';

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

// ---------------------------------------------------------------------------
// Custom Tooltip
// ---------------------------------------------------------------------------

function ChartTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string; fill?: string }>;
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
// Component
// ---------------------------------------------------------------------------

export default function IncomeExpenseChart() {
  const result = usePlanStore((s) => s.result);

  const chartData = useMemo(() => {
    if (!result) return [];

    return result.projections.map((yr) => ({
      age: yr.age,
      earnedIncome: yr.earnedIncome,
      spouseIncome: yr.spouseEarnedIncome,
      socialSecurity: yr.socialSecurity + yr.spouseSocialSecurity,
      pension: yr.pension,
      withdrawals: yr.investmentIncome,
      inheritance: yr.inheritanceReceived,
      totalExpenses: yr.totalExpenses + yr.totalTax,
    }));
  }, [result]);

  // -- Empty state --
  if (!result) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
        <BarChart3 className="mx-auto mb-3 h-12 w-12 text-gray-300" />
        <h2 className="text-lg font-semibold text-gray-700">
          Income vs. Expenses
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Run a simulation to see income sources over time.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-gray-900">
        Income Sources vs. Expenses
      </h2>

      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <ResponsiveContainer width="100%" height={420}>
          <ComposedChart
            data={chartData}
            margin={{ top: 10, right: 20, left: 10, bottom: 10 }}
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

            <Tooltip content={<ChartTooltip />} />

            <Legend
              wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
            />

            {/* Income stacked bars */}
            <Bar
              dataKey="earnedIncome"
              name="Earned Income"
              stackId="income"
              fill="#3b82f6"
              radius={[0, 0, 0, 0]}
            />
            <Bar
              dataKey="spouseIncome"
              name="Spouse Income"
              stackId="income"
              fill="#60a5fa"
            />
            <Bar
              dataKey="socialSecurity"
              name="Social Security"
              stackId="income"
              fill="#10b981"
            />
            <Bar
              dataKey="pension"
              name="Pension"
              stackId="income"
              fill="#8b5cf6"
            />
            <Bar
              dataKey="withdrawals"
              name="Withdrawals"
              stackId="income"
              fill="#f59e0b"
            />
            <Bar
              dataKey="inheritance"
              name="Inheritance"
              stackId="income"
              fill="#ec4899"
              radius={[2, 2, 0, 0]}
            />

            {/* Expense line overlay */}
            <Line
              type="monotone"
              dataKey="totalExpenses"
              name="Expenses + Tax"
              stroke="#ef4444"
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 4, fill: '#ef4444' }}
            />
          </ComposedChart>
        </ResponsiveContainer>

        <p className="mt-3 border-t border-gray-100 pt-2 text-center text-xs text-gray-400">
          Stacked bars show income sources. Red line shows total expenses
          including taxes.
        </p>
      </div>
    </section>
  );
}
