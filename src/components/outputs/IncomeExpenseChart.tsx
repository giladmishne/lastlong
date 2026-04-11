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
  ReferenceLine,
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

  const plan = usePlanStore((s) => s.plan);

  const { chartData, eventLines } = useMemo(() => {
    if (!result) return { chartData: [], eventLines: [] };

    const data = result.projections.map((yr) => ({
      age: yr.age,
      earnedIncome: yr.earnedIncome,
      spouseIncome: yr.spouseEarnedIncome,
      socialSecurity: yr.socialSecurity + yr.spouseSocialSecurity,
      pension: yr.pension,
      withdrawals: yr.investmentIncome,
      inheritance: yr.inheritanceReceived,
      totalExpenses: yr.totalExpenses + yr.totalTax,
    }));

    // Collect key life events to annotate on the chart
    const lines: { age: number; label: string; color: string }[] = [];
    const seenAges = new Set<number>();

    for (const yr of result.projections) {
      if (seenAges.has(yr.age)) continue;
      for (const ev of yr.events) {
        if (seenAges.has(yr.age)) break;
        // Filter to significant events only
        if (
          ev.includes('retired') || ev.includes('Retired') ||
          ev.includes('Social Security') ||
          ev.includes('college') || ev.includes('College') ||
          ev.includes('Recession') || ev.includes('recession') ||
          ev.includes('AI') || ev.includes('Pandemic') || ev.includes('pandemic') ||
          ev.includes('Stagflation') || ev.includes('Bear Market') ||
          ev.includes('Health Crisis') || ev.includes('Housing') ||
          ev.includes('Inheritance') || ev.includes('inheritance') ||
          ev.includes('Financial Independence') ||
          ev.includes('RMD') ||
          ev.includes('income reduced') || ev.includes('Income changed')
        ) {
          const isNegative = ev.includes('reduced') || ev.includes('Recession') ||
            ev.includes('recession') || ev.includes('AI') || ev.includes('Pandemic') ||
            ev.includes('Stagflation') || ev.includes('Bear') || ev.includes('Crisis') ||
            ev.includes('Housing');
          const isPositive = ev.includes('Inheritance') || ev.includes('inheritance') ||
            ev.includes('Financial Independence');
          const color = isNegative ? '#ef4444' : isPositive ? '#10b981' : '#6366f1';
          // Shorten label for chart
          const short = ev.length > 25 ? ev.slice(0, 22) + '...' : ev;
          lines.push({ age: yr.age, label: short, color });
          seenAges.add(yr.age);
        }
      }
    }

    // Also add stress events and inheritances from the plan
    for (const se of plan.stressEvents) {
      if (se.enabled && !seenAges.has(se.startAge)) {
        lines.push({ age: se.startAge, label: se.name, color: '#ef4444' });
        seenAges.add(se.startAge);
      }
    }
    for (const inh of plan.inheritances) {
      if (!seenAges.has(inh.expectedAge)) {
        lines.push({ age: inh.expectedAge, label: `Inheritance: ${inh.description}`, color: '#10b981' });
        seenAges.add(inh.expectedAge);
      }
    }

    return { chartData: data, eventLines: lines.slice(0, 10) };
  }, [result, plan.stressEvents, plan.inheritances]);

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

            {/* Event annotation lines */}
            {eventLines.map((ev, i) => (
              <ReferenceLine
                key={i}
                x={ev.age}
                stroke={ev.color}
                strokeDasharray="4 3"
                strokeOpacity={0.7}
                label={{
                  value: ev.label,
                  position: i % 2 === 0 ? 'top' : 'insideTopRight',
                  style: { fontSize: 9, fill: ev.color, fontWeight: 500 },
                  angle: 0,
                }}
              />
            ))}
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
