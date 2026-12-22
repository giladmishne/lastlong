'use client';

import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import type { YearProjection } from '../../engine/types';
import { usePlanStore } from '../../store/plan-store';
import { useViewStore } from '../../store/view-store';
import ChartFigure from './ChartFigure';
import {
  AGE_LABEL,
  AXIS_TICK,
  CHART_MARGIN,
  eventLines,
  TooltipCard,
  TooltipRow,
} from './chart-parts';
import { BASIS_LABEL, portfolioChange, toBasis } from './dollars';
import { extractEventMarkers } from './event-markers';
import { fmtCompact, fmtFull } from './format';

interface Series {
  label: string;
  color: string;
  amount: (yr: YearProjection) => number;
}

const INCOME: Series[] = [
  { label: 'Earned Income', color: '#257de0', amount: (yr) => yr.earnedIncome + yr.spouseEarnedIncome },
  { label: 'Social Security', color: '#00b894', amount: (yr) => yr.socialSecurity + yr.spouseSocialSecurity },
  { label: 'Pension', color: '#6a4ce2', amount: (yr) => yr.pension },
  { label: 'Withdrawals', color: '#f2a600', amount: (yr) => yr.investmentIncome },
  { label: 'Inheritance', color: '#ee7fac', amount: (yr) => yr.inheritanceReceived },
];

const SPENDING: Series[] = [
  { label: 'Living Expenses', color: '#257de0', amount: (yr) => yr.livingExpenses },
  { label: 'Housing', color: '#00b894', amount: (yr) => yr.housing },
  { label: 'Healthcare', color: '#6a4ce2', amount: (yr) => yr.healthcare },
  { label: 'Taxes', color: '#f2a600', amount: (yr) => yr.totalTax },
  {
    // Education is the part paid from cash flow, after 529 savings
    label: 'Children, One-Off & Stress Costs',
    color: '#ee7fac',
    amount: (yr) =>
      yr.educationFromPocket + yr.childSupport + yr.oneOffExpenses + yr.stressEventCosts,
  },
];

interface ChartPoint {
  age: number;
  income: number[];
  spending: number[];
  incomeTotal: number;
  spendingTotal: number;
  balance: number;
  change: number;
  unfunded: number;
}

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

function ChartTooltip({ active, payload, side }: {
  active?: boolean;
  payload?: Array<{ payload: ChartPoint }>;
  side: 'income' | 'spending';
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  const series = side === 'income' ? INCOME : SPENDING;
  return (
    <TooltipCard>
      <TooltipRow strong label={`Age ${point.age}`} value="" />
      {series.map(
        ({ label, color }, i) =>
          point[side][i] > 0 && (
            <TooltipRow key={label} label={label} color={color} value={fmtFull(point[side][i])} />
          ),
      )}
      <div className="border-t border-gray-100 pt-1">
        <TooltipRow strong={side === 'income'} label="Total income" value={fmtFull(point.incomeTotal)} />
        <TooltipRow strong={side === 'spending'} label="Total spending and taxes" value={fmtFull(point.spendingTotal)} />
        {point.unfunded > 0 && (
          <TooltipRow strong label="Unfunded" value={fmtFull(point.unfunded)} />
        )}
        <TooltipRow label="Portfolio at year end" value={fmtFull(point.balance)} />
        <TooltipRow
          label="Change in the year"
          value={`${point.change > 0 ? '+' : ''}${fmtFull(point.change)}`}
        />
      </div>
    </TooltipCard>
  );
}

export default function IncomeExpenseChart() {
  const result = usePlanStore((s) => s.result);
  const basis = useViewStore((s) => s.basis);

  const view = useMemo(() => {
    if (!result) return null;
    const points = result.projections.map((yr, i): ChartPoint => {
      const convert = (amount: number) => toBasis(amount, yr.priceIndex, basis);
      const income = INCOME.map(({ amount }) => convert(amount(yr)));
      const spending = SPENDING.map(({ amount }) => convert(amount(yr)));
      return {
        age: yr.age,
        income,
        spending,
        incomeTotal: total(income),
        spendingTotal: total(spending),
        balance: convert(yr.portfolioEnd),
        change: portfolioChange(result.projections, i, basis),
        unfunded: convert(yr.unfundedExpenses),
      };
    });
    return { points, markers: extractEventMarkers(result.projections, basis) };
  }, [result, basis]);

  if (!view) return null;
  const { points, markers } = view;

  // One scale for both charts, so bar heights can be compared
  const max = Math.max(...points.flatMap((p) => [p.incomeTotal, p.spendingTotal]), 1);
  const step = 10 ** Math.floor(Math.log10(max)) / 2;
  const axisMax = Math.ceil(max / step) * step;
  const describe = (key: 'incomeTotal' | 'spendingTotal', name: string) => {
    const peak = points.reduce((a, b) => (b[key] > a[key] ? b : a));
    const last = points[points.length - 1];
    return `${name} ${name.endsWith('taxes') ? 'are' : 'is'} ${fmtCompact(points[0][key])} now, highest at age ${peak.age} (${fmtCompact(peak[key])}), and ${fmtCompact(last[key])} at age ${last.age}.`;
  };

  const chart = (side: 'income' | 'spending', title: string, summary: string) => {
    const series = side === 'income' ? INCOME : SPENDING;
    const used = series
      .map((s, i) => ({ ...s, i }))
      .filter(({ i }) => points.some((point) => point[side][i] > 0));
    return (
      <ChartFigure
        height={260}
        title={title}
        units={`per year, ${BASIS_LABEL[basis]}`}
        summary={summary}
        legend={used}
        markers={side === 'spending' ? markers : []}
      >
        <BarChart
          data={points}
          margin={CHART_MARGIN}
          barCategoryGap="12%"
          syncId="income-spending"
          aria-label={`${title} chart. ${summary}`}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
          <XAxis dataKey="age" tick={AXIS_TICK} label={AGE_LABEL} />
          <YAxis
            domain={[0, axisMax]}
            tickFormatter={(v: number) => fmtCompact(v)}
            tick={AXIS_TICK}
            width={52}
          />
          <Tooltip content={<ChartTooltip side={side} />} cursor={{ fill: '#6b7280', fillOpacity: 0.1 }} />
          {used.map(({ label, color, i }) => (
            <Bar key={label} dataKey={(point: ChartPoint) => point[side][i]} name={label} stackId={side} fill={color} isAnimationActive={false} />
          ))}
          {eventLines(markers)}
        </BarChart>
      </ChartFigure>
    );
  };

  return (
    <div className="space-y-8">
      {chart('income', 'Money in', describe('incomeTotal', 'Income, including withdrawals from savings,'))}
      {chart('spending', 'Money out', describe('spendingTotal', 'Spending and taxes'))}
    </div>
  );
}
