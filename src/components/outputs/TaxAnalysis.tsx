'use client';

import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { YearProjection } from '../../engine/types';
import { usePlanStore } from '../../store/plan-store';
import { useViewStore } from '../../store/view-store';
import ChartFigure from './ChartFigure';
import { AGE_LABEL, AXIS_TICK, TooltipCard, TooltipRow } from './chart-parts';
import { BASIS_LABEL, toBasis } from './dollars';
import { fmtCompact, fmtFull, fmtPct } from './format';

/** Stacked bottom to top. */
const TAXES = [
  { key: 'federal', label: 'Federal', color: '#257de0' },
  { key: 'state', label: 'State', color: '#00b894' },
  { key: 'payroll', label: 'Payroll (FICA)', color: '#6a4ce2' },
  { key: 'capitalGains', label: 'Capital Gains', color: '#f2a600' },
] as const;

const HIGH_RATE = 0.35;

const MARGIN = { top: 8, right: 12, left: 0, bottom: 10 };

type TaxPoint = Record<(typeof TAXES)[number]['key'], number> & {
  year: number;
  age: number;
  total: number;
  rate: number;
  ordinaryIncome: number;
  gains: number;
};

/**
 * Ages from 73 where the tax rate jumps in the same year as withdrawals, which
 * is what required minimum distributions tend to look like.
 */
function findTaxJumps(projections: YearProjection[]): number[] {
  return projections
    .filter((yr, i) => {
      const prev = projections[i - 1];
      return (
        prev !== undefined &&
        yr.age >= 73 &&
        yr.effectiveTaxRate > prev.effectiveTaxRate + 0.05 &&
        yr.investmentIncome > prev.investmentIncome * 1.3
      );
    })
    .map((yr) => yr.age);
}

function TaxTooltip({ active, payload, show }: {
  active?: boolean;
  payload?: Array<{ payload: TaxPoint }>;
  show: 'rate' | 'amounts';
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <TooltipCard>
      <TooltipRow strong label={`Age ${point.age}`} value={show === 'amounts' ? fmtFull(point.total) : ''} />
      {show === 'rate' ? (
        <TooltipRow label="Effective tax rate" value={fmtPct(point.rate)} />
      ) : (
        TAXES.toReversed()
          .filter(({ key }) => point[key] > 0)
          .map(({ key, label, color }) => (
            <TooltipRow key={key} label={label} color={color} value={fmtFull(point[key])} />
          ))
      )}
    </TooltipCard>
  );
}

export default function TaxAnalysis() {
  const result = usePlanStore((s) => s.result);
  const basis = useViewStore((s) => s.basis);
  const [showTable, setShowTable] = useState(false);

  const view = useMemo(() => {
    if (!result) return null;
    return {
      points: result.projections.map((yr): TaxPoint => {
        const convert = (amount: number) => toBasis(amount, yr.priceIndex, basis);
        return {
          year: yr.year,
          age: yr.age,
          federal: convert(yr.federalTax),
          state: convert(yr.stateTax),
          payroll: convert(yr.ficaTax),
          capitalGains: convert(yr.capitalGainsTax),
          total: convert(yr.totalTax),
          rate: yr.effectiveTaxRate,
          ordinaryIncome: convert(yr.ordinaryIncome),
          gains: convert(yr.longTermCapitalGains),
        };
      }),
      jumps: findTaxJumps(result.projections),
    };
  }, [result, basis]);

  if (!view) return null;
  const { points, jumps } = view;
  const taxes = TAXES.filter(({ key }) => points.some((point) => point[key] > 0));
  const peakRate = points.reduce((a, b) => (b.rate > a.rate ? b : a));
  const peakTax = points.reduce((a, b) => (b.total > a.total ? b : a));
  const lifetimeTax = points.reduce((sum, point) => sum + point.total, 0);
  const rateSummary = `The rate is ${fmtPct(points[0].rate)} now and highest at age ${peakRate.age} (${fmtPct(peakRate.rate)}).`;
  const amountSummary = `Taxes total ${fmtCompact(lifetimeTax)} over the plan and are highest at age ${peakTax.age} (${fmtCompact(peakTax.total)}).`;

  return (
    <div className="space-y-8">
      {jumps.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h4 className="text-sm font-semibold text-amber-800">Jump in taxes after 73</h4>
          <p className="mt-1 text-sm text-amber-800">
            At age{jumps.length > 1 ? 's' : ''} {jumps.join(', ')}, your tax rate and withdrawals
            both rise sharply. Required minimum distributions from traditional accounts are a common
            cause.
          </p>
        </div>
      )}

      <ChartFigure height={250} title="Effective tax rate" units="% of taxed income" summary={rateSummary} legend={[]}>
        <LineChart data={points} margin={MARGIN} aria-label={`Effective tax rate chart. ${rateSummary}`}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis dataKey="age" tick={AXIS_TICK} label={AGE_LABEL} />
          <YAxis tickFormatter={(v: number) => fmtPct(v, 0)} tick={AXIS_TICK} width={52} domain={[0, 'auto']} />
          <Tooltip content={<TaxTooltip show="rate" />} />
          <Line type="monotone" dataKey="rate" stroke="#257de0" strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
        </LineChart>
      </ChartFigure>

      <ChartFigure
        height={300}
        title="Taxes by type"
        units={`per year, ${BASIS_LABEL[basis]}`}
        summary={amountSummary}
        legend={taxes.toReversed()}
      >
        <AreaChart data={points} margin={MARGIN} aria-label={`Taxes by type chart. ${amountSummary}`}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis dataKey="age" tick={AXIS_TICK} label={AGE_LABEL} />
          <YAxis tickFormatter={(v: number) => fmtCompact(v)} tick={AXIS_TICK} width={52} />
          <Tooltip content={<TaxTooltip show="amounts" />} />
          {taxes.map(({ key, color }) => (
            <Area
              key={key}
              type="monotone"
              dataKey={key}
              stackId="tax"
              stroke="#ffffff"
              strokeWidth={1}
              fill={color}
              fillOpacity={0.8}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ChartFigure>

      <div className={showTable ? '' : 'print:hidden'}>
        <button
          type="button"
          onClick={() => setShowTable(!showTable)}
          aria-expanded={showTable}
          className="flex w-full items-center justify-between rounded-lg border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50"
        >
          <span>Year-by-Year Tax Detail</span>
          {showTable ? (
            <ChevronUp aria-hidden className="h-4 w-4 text-gray-500" />
          ) : (
            <ChevronDown aria-hidden className="h-4 w-4 text-gray-500" />
          )}
        </button>

        {showTable && (
          <div
            role="region"
            aria-label="Year-by-year tax detail"
            tabIndex={0}
            className="mt-2 max-h-[400px] overflow-auto rounded-lg border border-gray-200 print:max-h-none print:overflow-visible"
          >
            <table className="w-full text-sm">
              <caption className="sr-only">Tax detail by year, in {BASIS_LABEL[basis]}</caption>
              <thead className="sticky top-0 bg-gray-100 print:static">
                <tr>
                  {['Year', 'Age', 'Ordinary Income', 'Gains & Dividends', 'Total Tax', 'Tax Rate'].map(
                    (header, i) => (
                      <th
                        key={header}
                        scope="col"
                        className={`px-3 py-2 text-xs font-semibold text-gray-700 ${i < 2 ? 'text-left' : 'text-right'}`}
                      >
                        {header}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {points.map((point) => (
                  <tr key={point.year} className="print:break-inside-avoid">
                    <th scope="row" className="px-3 py-1.5 text-left font-normal text-gray-800">
                      {point.year}
                    </th>
                    <td className="px-3 py-1.5 text-gray-800">{point.age}</td>
                    {[point.ordinaryIncome, point.gains, point.total].map((amount, i) => (
                      <td key={i} className="px-3 py-1.5 text-right font-mono text-xs text-gray-800">
                        {fmtFull(amount)}
                      </td>
                    ))}
                    <td className="whitespace-nowrap px-3 py-1.5 text-right font-mono text-xs text-gray-800">
                      {fmtPct(point.rate)}
                      {point.rate > HIGH_RATE && (
                        <span className="ml-1 rounded bg-red-100 px-1 font-sans text-[10px] font-medium text-red-800">
                          High
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
