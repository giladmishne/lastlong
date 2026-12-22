'use client';

import { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
import { BASIS_LABEL, endingToBasis, toBasis } from './dollars';
import { extractEventMarkers } from './event-markers';
import { fmtCompact, fmtFull } from './format';

/** Stacked bottom to top. */
const ACCOUNTS = [
  { key: 'cash', label: 'Cash / Savings', color: '#ee7fac' },
  { key: 'hsa', label: 'HSA', color: '#f2a600' },
  { key: 'roth', label: 'Roth IRA', color: '#00b894' },
  { key: 'traditional', label: 'Traditional 401(k)/IRA', color: '#f47230' },
  { key: 'taxable', label: 'Taxable Brokerage', color: '#257de0' },
] as const;

const RANGE_COLOR = '#9ca3af';
const MEDIAN_COLOR = '#111827';

type AccountKey = (typeof ACCOUNTS)[number]['key'];

type ChartPoint = Record<AccountKey, number> & {
  age: number;
  total: number;
  /** Monte Carlo 10th to 90th and 25th to 75th percentiles. */
  wide?: [number, number];
  middle?: [number, number];
  median?: number;
};

function ChartTooltip({ active, payload }: {
  active?: boolean;
  payload?: Array<{ payload: ChartPoint }>;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <TooltipCard>
      <TooltipRow strong label={`Age ${point.age}, average returns`} value={fmtFull(point.total)} />
      {ACCOUNTS.toReversed()
        .filter(({ key }) => point[key] > 0)
        .map(({ key, label, color }) => (
          <TooltipRow key={key} label={label} color={color} value={fmtFull(point[key])} />
        ))}
      {point.wide && point.middle && point.median !== undefined && (
        <div className="border-t border-gray-100 pt-1">
          <TooltipRow strong label="Simulated markets" value="" />
          <TooltipRow label="90th percentile" value={fmtFull(point.wide[1])} />
          <TooltipRow label="75th percentile" value={fmtFull(point.middle[1])} />
          <TooltipRow label="Median" value={fmtFull(point.median)} />
          <TooltipRow label="25th percentile" value={fmtFull(point.middle[0])} />
          <TooltipRow label="10th percentile" value={fmtFull(point.wide[0])} />
        </div>
      )}
    </TooltipCard>
  );
}

export default function PortfolioChart() {
  const result = usePlanStore((s) => s.result);
  const basis = useViewStore((s) => s.basis);

  const view = useMemo(() => {
    if (!result) return null;
    const percentiles = new Map(
      result.monteCarloResults?.percentilePortfolios.map((row) => [row.year, row]),
    );

    const points = result.projections.map((yr): ChartPoint => {
      const convert = (amount: number) => toBasis(amount, yr.priceIndex, basis);
      const mc = percentiles.get(yr.year);
      return {
        age: yr.age,
        total: convert(yr.portfolioEnd),
        cash: convert(yr.cashBalance),
        hsa: convert(yr.hsaBalance),
        roth: convert(yr.rothBalance),
        traditional: convert(yr.traditionalBalance),
        taxable: convert(yr.taxableBalance),
        ...(mc && {
          wide: [convert(mc.p10), convert(mc.p90)],
          middle: [convert(mc.p25), convert(mc.p75)],
          median: convert(mc.p50),
        }),
      };
    });

    const peak = points.reduce((a, b) => (b.total > a.total ? b : a));
    const last = points[points.length - 1];
    let summary =
      `With average returns every year, the portfolio peaks at ${fmtCompact(peak.total)} at age ${peak.age}` +
      (peak === last ? '.' : ` and is ${fmtCompact(last.total)} at age ${last.age}.`);
    if (percentiles.size > 0) {
      const low = fmtCompact(endingToBasis(result.percentile10Portfolio, result, basis));
      const mid = fmtCompact(endingToBasis(result.medianEndingPortfolio, result, basis));
      const high = fmtCompact(endingToBasis(result.percentile90Portfolio, result, basis));
      summary += ` Across simulated markets, the ending balance runs from ${low} (10th percentile) to ${high} (90th), with a median of ${mid}.`;
    }

    return {
      points,
      summary,
      hasMonteCarlo: percentiles.size > 0,
      markers: extractEventMarkers(result.projections, basis),
    };
  }, [result, basis]);

  if (!view) return null;
  const { points, summary, hasMonteCarlo, markers } = view;
  const accounts = ACCOUNTS.filter(({ key }) => points.some((point) => point[key] > 0));

  return (
    <ChartFigure
      height={420}
      title="Portfolio at the end of each year"
      units={BASIS_LABEL[basis]}
      summary={summary}
      legend={[
        ...accounts.toReversed(),
        ...(hasMonteCarlo
          ? [
              { label: 'Median of simulated markets', color: MEDIAN_COLOR, line: true },
              { label: 'Simulated range: 25th to 75th percentile (dark), 10th to 90th (light)', color: RANGE_COLOR },
            ]
          : []),
      ]}
      markers={markers}
    >
      <ComposedChart data={points} margin={CHART_MARGIN} aria-label={`Portfolio chart. ${summary}`}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis dataKey="age" tick={AXIS_TICK} label={AGE_LABEL} />
        <YAxis tickFormatter={(v: number) => fmtCompact(v)} tick={AXIS_TICK} width={52} />
        <Tooltip content={<ChartTooltip />} />

        {/* Range of simulated markets, behind the accounts */}
        {hasMonteCarlo && (
          <>
            <Area type="monotone" dataKey="wide" stroke="none" fill={RANGE_COLOR} fillOpacity={0.25} activeDot={false} isAnimationActive={false} />
            <Area type="monotone" dataKey="middle" stroke="none" fill={RANGE_COLOR} fillOpacity={0.4} activeDot={false} isAnimationActive={false} />
          </>
        )}

        {accounts.map(({ key, color }) => (
          <Area
            key={key}
            type="monotone"
            dataKey={key}
            stackId="accounts"
            stroke="#ffffff"
            strokeWidth={1}
            fill={color}
            fillOpacity={0.8}
            activeDot={false}
            isAnimationActive={false}
          />
        ))}

        {hasMonteCarlo && (
          <Line type="monotone" dataKey="median" stroke={MEDIAN_COLOR} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
        )}

        {eventLines(markers)}
      </ComposedChart>
    </ChartFigure>
  );
}
