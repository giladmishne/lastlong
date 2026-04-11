'use client';

import { useMemo, useCallback } from 'react';
import {
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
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
// Colors
// ---------------------------------------------------------------------------

const COLORS = {
  earned: '#3b82f6',
  spouse: '#60a5fa',
  ss: '#10b981',
  pension: '#8b5cf6',
  withdrawals: '#0d9488',
  inheritance: '#ec4899',
  living: '#f59e0b',
  housing: '#f97316',
  healthcare: '#ef4444',
  taxes: '#6b7280',
  other: '#a78bfa',
};

// ---------------------------------------------------------------------------
// Custom Tooltip
// ---------------------------------------------------------------------------

interface TooltipRow {
  label: string;
  value: number;
  color: string;
}

function ChartTooltip({ active, payload, label }: {
  active?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: any[];
  label?: number;
}) {
  if (!active || !payload?.length) return null;

  // Extract the raw data point from the first payload entry
  const data = payload[0]?.payload;
  if (!data) return null;

  const incomeRows: TooltipRow[] = [
    { label: 'Earned Income', value: data.incEarned, color: COLORS.earned },
    { label: 'Spouse Income', value: data.incSpouse, color: COLORS.spouse },
    { label: 'Social Security', value: data.incSS, color: COLORS.ss },
    { label: 'Pension', value: data.incPension, color: COLORS.pension },
    { label: 'Withdrawals', value: data.incWithdrawals, color: COLORS.withdrawals },
    { label: 'Inheritance', value: data.incInheritance, color: COLORS.inheritance },
  ].filter((r) => r.value > 0);

  const expenseRows: TooltipRow[] = [
    { label: 'Living Expenses', value: data.expLiving, color: COLORS.living },
    { label: 'Housing', value: data.expHousing, color: COLORS.housing },
    { label: 'Healthcare', value: data.expHealthcare, color: COLORS.healthcare },
    { label: 'Taxes', value: data.expTaxes, color: COLORS.taxes },
    { label: 'Other', value: data.expOther, color: COLORS.other },
  ].filter((r) => r.value > 0);

  const totalIncome = incomeRows.reduce((s, r) => s + r.value, 0);
  const totalExpenses = expenseRows.reduce((s, r) => s + r.value, 0);

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3 text-sm shadow-lg min-w-[240px]">
      <div className="flex items-center justify-between mb-2">
        <span className="font-semibold text-gray-900">Age {label}</span>
        <span className="text-xs text-gray-500">Balance: {fmtFull(data.portfolioBalance)}</span>
      </div>

      {/* Income breakdown */}
      <div className="mb-2">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-0.5">
          <span>Income</span>
          <span>{fmtFull(totalIncome)}</span>
        </div>
        {incomeRows.map((r, i) => (
          <div key={i} className="flex items-center justify-between text-xs pl-2">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: r.color }} />
              <span className="text-gray-500">{r.label}</span>
            </div>
            <span className="text-gray-700">{fmtFull(r.value)}</span>
          </div>
        ))}
      </div>

      {/* Expense breakdown */}
      <div className="mb-2 pt-1 border-t border-gray-100">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-700 mb-0.5">
          <span>Expenses</span>
          <span>{fmtFull(totalExpenses)}</span>
        </div>
        {expenseRows.map((r, i) => (
          <div key={i} className="flex items-center justify-between text-xs pl-2">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: r.color }} />
              <span className="text-gray-500">{r.label}</span>
            </div>
            <span className="text-gray-700">{fmtFull(r.value)}</span>
          </div>
        ))}
      </div>

      {/* Net + Portfolio */}
      <div className="pt-1 border-t border-gray-100 space-y-0.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-gray-700">Net Cash Flow</span>
          <span className={`font-bold ${totalIncome >= totalExpenses ? 'text-emerald-600' : 'text-red-600'}`}>
            {fmtFull(totalIncome - totalExpenses)}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-gray-500">Portfolio Balance</span>
          <span className="font-medium text-gray-700">{fmtFull(data.portfolioBalance)}</span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-gray-500">Portfolio Change</span>
          <span className={`font-medium ${data.portfolioChange >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
            {data.portfolioChange >= 0 ? '+' : ''}{fmtFull(data.portfolioChange)}
          </span>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function IncomeExpenseChart() {
  const result = usePlanStore((s) => s.result);
  const plan = usePlanStore((s) => s.plan);

  const { chartData, eventLines, bgColors } = useMemo(() => {
    if (!result) return { chartData: [], eventLines: [], bgColors: [] as string[] };

    const data = result.projections.map((yr, idx) => {
      const otherExpenses =
        yr.childEducation + yr.childSupport + yr.oneOffExpenses + yr.stressEventCosts;
      const prevBalance = idx > 0 ? result.projections[idx - 1].portfolioEnd : yr.portfolioStart;
      const portfolioChange = yr.portfolioEnd - prevBalance;
      const changePct = prevBalance > 0 ? portfolioChange / prevBalance : 0;

      // Background color: green for growth, red for decline, intensity based on magnitude
      const absChange = Math.min(Math.abs(changePct), 0.15); // cap at 15% for color scaling
      const alpha = 0.05 + absChange * 0.6; // range ~0.05 to ~0.14
      const bgColor = portfolioChange >= 0
        ? `rgba(16, 185, 129, ${alpha.toFixed(3)})` // green
        : `rgba(239, 68, 68, ${alpha.toFixed(3)})`; // red

      return {
        age: yr.age,
        // Income breakdown (stacked)
        incEarned: yr.earnedIncome,
        incSpouse: yr.spouseEarnedIncome,
        incSS: yr.socialSecurity + yr.spouseSocialSecurity,
        incPension: yr.pension,
        incWithdrawals: yr.investmentIncome,
        incInheritance: yr.inheritanceReceived,
        // Expense breakdown (stacked)
        expLiving: yr.livingExpenses,
        expHousing: yr.housing,
        expHealthcare: yr.healthcare,
        expTaxes: yr.totalTax,
        expOther: otherExpenses,
        // For tooltip & background
        portfolioBalance: yr.portfolioEnd,
        portfolioChange,
        bgColor,
      };
    });

    // Build a lookup of bgColor by index for the background renderer
    const bgColors = data.map((d) => d.bgColor);

    // Collect key life events to annotate
    const lines: { age: number; label: string; color: string }[] = [];
    const seenAges = new Set<number>();

    for (const yr of result.projections) {
      if (seenAges.has(yr.age)) continue;
      for (const ev of yr.events) {
        if (seenAges.has(yr.age)) break;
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
          const short = ev.length > 25 ? ev.slice(0, 22) + '...' : ev;
          lines.push({ age: yr.age, label: short, color });
          seenAges.add(yr.age);
        }
      }
    }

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

    return { chartData: data, eventLines: lines.slice(0, 10), bgColors };
  }, [result, plan.stressEvents, plan.inheritances]);

  // Custom background shape that paints the full category slot with the portfolio-change color
  const renderBg = useCallback((props: { x: number; y: number; width: number; height: number; index: number }) => {
    const { x, y, width, height, index } = props;
    const fill = bgColors[index] ?? 'transparent';
    // Expand to cover the full category gap (approximate: widen by 50% on each side)
    const expand = width * 0.3;
    return <rect x={x - expand} y={y} width={width + expand * 2} height={height} fill={fill} />;
  }, [bgColors]);

  if (!result) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
        <BarChart3 className="mx-auto mb-3 h-12 w-12 text-gray-300" />
        <h2 className="text-lg font-semibold text-gray-700">
          Income vs. Expenses
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Run a simulation to see your income and expenses over time.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-gray-900">
        Income vs. Expenses
      </h2>

      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <ResponsiveContainer width="100%" height={420}>
          <BarChart
            data={chartData}
            margin={{ top: 10, right: 20, left: 10, bottom: 10 }}
            barGap={1}
            barCategoryGap="8%"
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />

            <XAxis
              dataKey="age"
              tick={{ fontSize: 11, fill: '#6b7280' }}
              interval="preserveStartEnd"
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

            <Tooltip content={<ChartTooltip />} cursor={false} />

            <Legend
              wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
            />

            {/* ── Income stacked bars (first bar gets the background heatmap) ── */}
            <Bar dataKey="incEarned" name="Earned Income" stackId="income" fill={COLORS.earned} background={renderBg} />
            <Bar dataKey="incSpouse" name="Spouse Income" stackId="income" fill={COLORS.spouse} />
            <Bar dataKey="incSS" name="Social Security" stackId="income" fill={COLORS.ss} />
            <Bar dataKey="incPension" name="Pension" stackId="income" fill={COLORS.pension} />
            <Bar dataKey="incWithdrawals" name="Withdrawals" stackId="income" fill={COLORS.withdrawals} />
            <Bar dataKey="incInheritance" name="Inheritance" stackId="income" fill={COLORS.inheritance} radius={[2, 2, 0, 0]} />

            {/* ── Expense stacked bars ── */}
            <Bar dataKey="expLiving" name="Living Expenses" stackId="expenses" fill={COLORS.living} />
            <Bar dataKey="expHousing" name="Housing" stackId="expenses" fill={COLORS.housing} />
            <Bar dataKey="expHealthcare" name="Healthcare" stackId="expenses" fill={COLORS.healthcare} />
            <Bar dataKey="expTaxes" name="Taxes" stackId="expenses" fill={COLORS.taxes} />
            <Bar dataKey="expOther" name="Other Costs" stackId="expenses" fill={COLORS.other} radius={[2, 2, 0, 0]} />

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
          </BarChart>
        </ResponsiveContainer>

        <p className="mt-3 border-t border-gray-100 pt-2 text-center text-xs text-gray-400">
          Left bar = income sources (stacked). Right bar = expenses + taxes (stacked).
          Green background = portfolio grew that year. Red background = portfolio declined. Hover for full breakdown.
        </p>
      </div>
    </section>
  );
}
