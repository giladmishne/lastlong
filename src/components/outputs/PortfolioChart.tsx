'use client';

import { useState, useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
  ReferenceDot,
} from 'recharts';
import { TrendingUp, ArrowUpDown } from 'lucide-react';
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

type DollarMode = 'nominal' | 'real';

// ---------------------------------------------------------------------------
// Colors
// ---------------------------------------------------------------------------

const COLORS = {
  taxable: '#3b82f6',
  traditional: '#f59e0b',
  roth: '#10b981',
  hsa: '#8b5cf6',
  cash: '#94a3b8',
};

// ---------------------------------------------------------------------------
// Custom tooltip
// ---------------------------------------------------------------------------

function ChartTooltip({ active, payload, label }: {
  active?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: any[];
  label?: number;
}) {
  if (!active || !payload?.length) return null;

  const data = payload[0]?.payload;
  if (!data) return null;

  const accounts = [
    { label: 'Taxable Brokerage', value: data.taxable, color: COLORS.taxable },
    { label: 'Traditional 401(k)/IRA', value: data.traditional, color: COLORS.traditional },
    { label: 'Roth IRA', value: data.roth, color: COLORS.roth },
    { label: 'HSA', value: data.hsa, color: COLORS.hsa },
    { label: 'Cash / Savings', value: data.cash, color: COLORS.cash },
  ].filter((a) => a.value > 0);

  const total = accounts.reduce((s, a) => s + a.value, 0);

  // Monte Carlo percentiles if present
  const mcRows = [
    data.p90 != null && { label: '90th %ile', value: data.p90 },
    data.p75 != null && { label: '75th %ile', value: data.p75 },
    data.p50 != null && { label: 'Median (MC)', value: data.p50 },
    data.p25 != null && { label: '25th %ile', value: data.p25 },
    data.p10 != null && { label: '10th %ile', value: data.p10 },
  ].filter(Boolean) as { label: string; value: number }[];

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3 text-sm shadow-lg min-w-[220px]">
      <div className="flex items-center justify-between mb-2">
        <span className="font-semibold text-gray-900">Age {label}</span>
        <span className="font-bold text-gray-900">{fmtFull(total)}</span>
      </div>

      {accounts.map((a, i) => (
        <div key={i} className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: a.color }} />
            <span className="text-gray-500">{a.label}</span>
          </div>
          <span className="text-gray-700">{fmtFull(a.value)}</span>
        </div>
      ))}

      {mcRows.length > 0 && (
        <div className="mt-1.5 pt-1.5 border-t border-gray-100">
          <p className="text-[10px] font-medium text-gray-400 mb-0.5">Monte Carlo</p>
          {mcRows.map((r, i) => (
            <div key={i} className="flex items-center justify-between text-xs">
              <span className="text-gray-400">{r.label}</span>
              <span className="text-gray-600">{fmtFull(r.value)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function PortfolioChart() {
  const result = usePlanStore((s) => s.result);
  const [mode, setMode] = useState<DollarMode>('nominal');

  const { chartData, eventMarkers, hasMonteCarlo } = useMemo(() => {
    if (!result)
      return { chartData: [], eventMarkers: [], hasMonteCarlo: false };

    const mc = result.monteCarloResults;
    const hasMC = !!mc && mc.percentilePortfolios.length > 0;

    // Build MC lookup
    const mcByYear = new Map<
      number,
      { p10: number; p25: number; p50: number; p75: number; p90: number }
    >();
    if (hasMC) {
      for (const row of mc!.percentilePortfolios) {
        mcByYear.set(row.year, row);
      }
    }

    const data = result.projections.map((yr) => {
      // For real mode, scale each account proportionally
      const ratio = mode === 'real' && yr.portfolioEnd > 0
        ? yr.portfolioEndReal / yr.portfolioEnd
        : 1;

      const mcRow = mcByYear.get(yr.year);

      return {
        age: yr.age,
        year: yr.year,
        taxable: Math.max(0, yr.taxableBalance * ratio),
        traditional: Math.max(0, yr.traditionalBalance * ratio),
        roth: Math.max(0, yr.rothBalance * ratio),
        hsa: Math.max(0, yr.hsaBalance * ratio),
        cash: Math.max(0, yr.cashBalance * ratio),
        // MC percentiles
        p10: mcRow?.p10 ?? undefined,
        p25: mcRow?.p25 ?? undefined,
        p50: mcRow?.p50 ?? undefined,
        p75: mcRow?.p75 ?? undefined,
        p90: mcRow?.p90 ?? undefined,
      };
    });

    // Collect event markers
    const markers: { age: number; label: string; value: number; color: string }[] = [];
    const seen = new Set<number>();
    for (const yr of result.projections) {
      if (seen.has(yr.age)) continue;
      for (const ev of yr.events) {
        if (seen.has(yr.age)) break;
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
          const val = mode === 'real' ? yr.portfolioEndReal : yr.portfolioEnd;
          const isNegative = ev.includes('reduced') || ev.includes('Recession') ||
            ev.includes('recession') || ev.includes('AI') || ev.includes('Pandemic') ||
            ev.includes('Stagflation') || ev.includes('Bear') || ev.includes('Crisis');
          const isPositive = ev.includes('Inheritance') || ev.includes('inheritance') ||
            ev.includes('Financial Independence');
          const color = isNegative ? '#ef4444' : isPositive ? '#10b981' : '#6366f1';
          const short = ev.length > 25 ? ev.slice(0, 22) + '...' : ev;
          markers.push({ age: yr.age, label: short, value: val, color });
          seen.add(yr.age);
        }
      }
    }

    return {
      chartData: data,
      eventMarkers: markers.slice(0, 10),
      hasMonteCarlo: hasMC,
    };
  }, [result, mode]);

  if (!result) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
        <TrendingUp className="mx-auto mb-3 h-12 w-12 text-gray-300" />
        <h2 className="text-lg font-semibold text-gray-700">
          Portfolio Projection
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Run a simulation to see your portfolio growth over time.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">
          Portfolio Projection
        </h2>
        <button
          onClick={() => setMode((m) => (m === 'nominal' ? 'real' : 'nominal'))}
          className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          {mode === 'nominal' ? 'Nominal $' : "Real $ (today's)"}
        </button>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <ResponsiveContainer width="100%" height={420}>
          <AreaChart
            data={chartData}
            margin={{ top: 10, right: 20, left: 10, bottom: 10 }}
            stackOffset="none"
          >
            <defs>
              <linearGradient id="p90Grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.1} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="p75Grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.15} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.05} />
              </linearGradient>
              <linearGradient id="p25Grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.15} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.05} />
              </linearGradient>
              <linearGradient id="p10Grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#ef4444" stopOpacity={0.1} />
                <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
              </linearGradient>
            </defs>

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

            <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />

            {/* Monte Carlo percentile bands (behind the stacked areas) */}
            {hasMonteCarlo && (
              <>
                <Area type="monotone" dataKey="p90" name="90th %ile" stroke="none" fill="url(#p90Grad)" fillOpacity={1} dot={false} activeDot={false} legendType="none" />
                <Area type="monotone" dataKey="p75" name="75th %ile" stroke="none" fill="url(#p75Grad)" fillOpacity={1} dot={false} activeDot={false} legendType="none" />
                <Area type="monotone" dataKey="p50" name="Median (MC)" stroke="#10b981" strokeWidth={1.5} strokeDasharray="4 3" fill="none" dot={false} activeDot={{ r: 3 }} legendType="none" />
                <Area type="monotone" dataKey="p25" name="25th %ile" stroke="none" fill="url(#p25Grad)" fillOpacity={1} dot={false} activeDot={false} legendType="none" />
                <Area type="monotone" dataKey="p10" name="10th %ile" stroke="none" fill="url(#p10Grad)" fillOpacity={1} dot={false} activeDot={false} legendType="none" />
              </>
            )}

            {/* Stacked account areas */}
            <Area type="monotone" dataKey="cash" name="Cash / Savings" stackId="portfolio" stroke={COLORS.cash} fill={COLORS.cash} fillOpacity={0.6} dot={false} activeDot={false} />
            <Area type="monotone" dataKey="hsa" name="HSA" stackId="portfolio" stroke={COLORS.hsa} fill={COLORS.hsa} fillOpacity={0.6} dot={false} activeDot={false} />
            <Area type="monotone" dataKey="roth" name="Roth IRA" stackId="portfolio" stroke={COLORS.roth} fill={COLORS.roth} fillOpacity={0.6} dot={false} activeDot={false} />
            <Area type="monotone" dataKey="traditional" name="Traditional 401(k)/IRA" stackId="portfolio" stroke={COLORS.traditional} fill={COLORS.traditional} fillOpacity={0.6} dot={false} activeDot={false} />
            <Area type="monotone" dataKey="taxable" name="Taxable Brokerage" stackId="portfolio" stroke={COLORS.taxable} fill={COLORS.taxable} fillOpacity={0.6} dot={false} activeDot={{ r: 4 }} />

            {/* FI reference line */}
            {result.fireAge && (
              <ReferenceLine
                x={result.fireAge}
                stroke="#6366f1"
                strokeDasharray="6 3"
                label={{
                  value: `FI @ ${result.fireAge}`,
                  position: 'top',
                  style: { fontSize: 10, fill: '#6366f1' },
                }}
              />
            )}

            {/* Event markers */}
            {eventMarkers.map((m, i) => (
              <ReferenceLine
                key={`line-${i}`}
                x={m.age}
                stroke={m.color}
                strokeDasharray="4 3"
                strokeOpacity={0.6}
                label={{
                  value: m.label,
                  position: i % 2 === 0 ? 'top' : 'insideTopRight',
                  style: { fontSize: 9, fill: m.color, fontWeight: 500 },
                }}
              />
            ))}
            {eventMarkers.map((m, i) => (
              <ReferenceDot
                key={`dot-${i}`}
                x={m.age}
                y={m.value}
                r={4}
                fill={m.color}
                stroke="#fff"
                strokeWidth={2}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>

        {/* MC legend */}
        {hasMonteCarlo && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-gray-100 pt-3 text-xs text-gray-500">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-b border-dashed border-emerald-500" />
              Median (MC)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-sm bg-emerald-100" />
              75th-90th %ile
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-sm bg-amber-100" />
              25th %ile
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-4 rounded-sm bg-red-100" />
              10th %ile
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
