'use client';

import type { YearProjection } from '../../engine/types';
import { usePlanStore } from '../../store/plan-store';
import { useViewStore } from '../../store/view-store';
import { BASIS_LABEL, eventText, portfolioChange, toBasis } from './dollars';
import { fmtFull } from './format';

const COLUMNS: { label: string; amount: (yr: YearProjection) => number }[] = [
  { label: 'Earned', amount: (yr) => yr.earnedIncome + yr.spouseEarnedIncome },
  { label: 'Social Security', amount: (yr) => yr.socialSecurity + yr.spouseSocialSecurity },
  { label: 'Withdrawals', amount: (yr) => yr.investmentIncome },
  { label: 'Total Income', amount: (yr) => yr.totalIncome },
  { label: 'Expenses', amount: (yr) => yr.totalExpenses },
  { label: 'Taxes', amount: (yr) => yr.totalTax },
  { label: 'Unfunded', amount: (yr) => yr.unfundedExpenses },
];

const TH = 'px-3 py-2.5 text-xs font-semibold text-gray-700 print:px-1 print:py-1 print:text-[8px]';
const TD = 'px-3 py-2 text-gray-800 print:px-1 print:py-0.5 print:text-[8px]';
const AMOUNT = `${TD} whitespace-nowrap text-right font-mono text-xs tabular-nums`;

/** Portfolio change since the previous year: an arrow for sight, words for screen readers. */
function Trend({ change, balance }: { change: number; balance: number }) {
  if (Math.abs(change) < Math.max(balance, 1) * 0.01) {
    return <span className="inline-block w-4" />;
  }
  return (
    <span className={`inline-block w-4 ${change > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
      <span aria-hidden>{change > 0 ? '▲' : '▼'}</span>
      <span className="sr-only">{change > 0 ? 'up' : 'down'}</span>
    </span>
  );
}

export default function ProjectionTable() {
  const result = usePlanStore((s) => s.result);
  const basis = useViewStore((s) => s.basis);
  if (!result) return null;
  const { projections } = result;

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-600">
        Amounts are in {BASIS_LABEL[basis]}, assuming average returns every year. Arrows show whether
        the portfolio grew or shrank by more than 1% in the year.
      </p>

      <div
        role="region"
        aria-label="Year-by-year projections"
        tabIndex={0}
        className="max-h-[600px] overflow-auto rounded-xl border border-gray-200 print:max-h-none print:overflow-visible print:rounded-none"
      >
        <table className="w-full min-w-[960px] text-sm print:min-w-0">
          <caption className="sr-only">Year-by-year projections in {BASIS_LABEL[basis]}</caption>
          <thead className="sticky top-0 z-10 bg-gray-100 print:static">
            <tr>
              <th scope="col" className={`${TH} text-left`}>Year</th>
              <th scope="col" className={`${TH} text-left`}>Age</th>
              <th scope="col" className={`${TH} text-right`}>Portfolio</th>
              {COLUMNS.map(({ label }) => (
                <th key={label} scope="col" className={`${TH} text-right`}>
                  {label}
                </th>
              ))}
              <th scope="col" className={`${TH} text-left`}>Events</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {projections.map((yr, i) => {
              const balance = toBasis(yr.portfolioEnd, yr.priceIndex, basis);
              return (
                <tr key={yr.year} className="hover:bg-blue-50/30 print:break-inside-avoid">
                  <th scope="row" className={`${TD} text-left font-normal`}>{yr.year}</th>
                  <td className={TD}>{yr.age}</td>
                  <td className={`${AMOUNT} font-semibold`}>
                    <Trend change={portfolioChange(projections, i, basis)} balance={balance} />
                    {fmtFull(balance)}
                  </td>
                  {COLUMNS.map(({ label, amount }) => (
                    <td key={label} className={AMOUNT}>
                      {fmtFull(toBasis(amount(yr), yr.priceIndex, basis))}
                    </td>
                  ))}
                  <td className={`${TD} min-w-[200px] text-xs print:min-w-0`}>
                    {yr.events.length > 0 && (
                      <ul className="space-y-0.5">
                        {yr.events.map((event, j) => (
                          <li key={j}>{eventText(event, yr.priceIndex, basis)}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
