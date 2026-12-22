import type { YearProjection } from '../../engine/types';
import type { DollarBasis } from '../../store/view-store';
import { BASIS_LABEL, eventText, startBalance, toBasis } from './dollars';

/**
 * Quote text where CSV needs it. Text a spreadsheet would run as a formula
 * (names are typed by the user, and plans can come from a shared link) gets a
 * leading apostrophe.
 */
export function csvField(value: string | number): string {
  if (typeof value === 'number') return String(value);
  const text = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

type AmountColumn = [header: string, amount: (yr: YearProjection) => number];

const INCOME: AmountColumn[] = [
  ['Earned Income', (yr) => yr.earnedIncome],
  ['Spouse Earned Income', (yr) => yr.spouseEarnedIncome],
  ['Social Security', (yr) => yr.socialSecurity],
  ['Spouse Social Security', (yr) => yr.spouseSocialSecurity],
  ['Pension', (yr) => yr.pension],
  ['Withdrawals', (yr) => yr.investmentIncome],
  ['Inheritance', (yr) => yr.inheritanceReceived],
];

const EXPENSES: AmountColumn[] = [
  ['Living Expenses', (yr) => yr.livingExpenses],
  ['Housing', (yr) => yr.housing],
  ['Healthcare', (yr) => yr.healthcare],
  ['Education (after 529)', (yr) => yr.educationFromPocket],
  ['Child Support', (yr) => yr.childSupport],
  ['One-Off Expenses', (yr) => yr.oneOffExpenses],
  ['Stress Event Costs', (yr) => yr.stressEventCosts],
];

const TAXES: AmountColumn[] = [
  ['Federal Tax', (yr) => yr.federalTax],
  ['State Tax', (yr) => yr.stateTax],
  ['Payroll Tax', (yr) => yr.ficaTax],
  ['Capital Gains Tax', (yr) => yr.capitalGainsTax],
];

const OTHER: AmountColumn[] = [
  ['Unfunded Expenses', (yr) => yr.unfundedExpenses],
  ['Education Paid from 529', (yr) => yr.childEducation - yr.educationFromPocket],
  ['Paid into 529', (yr) => yr.contributions529],
];

/** Changes between the opening and closing balance. */
const PORTFOLIO: AmountColumn[] = [
  ['Growth', (yr) => yr.portfolioGrowth],
  ['Contributions', (yr) => yr.portfolioContributions],
  ['Lump Sums Added', (yr) => yr.lumpSumAdditions],
  ['Withdrawn', (yr) => yr.portfolioWithdrawals],
];

const headers = (columns: AmountColumn[]) => columns.map(([header]) => header);

/** Totals are summed from the rounded columns, so they add up in a spreadsheet. */
export function buildProjectionCsv(projections: YearProjection[], basis: DollarBasis): string {
  const headerRow = [
    'Year',
    'Age',
    'Spouse Age',
    'Amounts In',
    'Price Index',
    ...headers(INCOME),
    'Total Income',
    ...headers(EXPENSES),
    'Total Expenses',
    ...headers(TAXES),
    'Total Tax',
    'Effective Tax Rate',
    ...headers(OTHER),
    'Portfolio at Start',
    'Lost to Inflation',
    ...headers(PORTFOLIO),
    'Portfolio at End',
    'Events',
  ];

  const rows = projections.map((yr, i) => {
    const amounts = (columns: AmountColumn[]) =>
      columns.map(([, amount]) => Math.round(toBasis(amount(yr), yr.priceIndex, basis)) || 0);
    const withTotal = (columns: AmountColumn[]) => {
      const values = amounts(columns);
      return [...values, values.reduce((sum, value) => sum + value, 0)];
    };
    // In today's dollars, the opening balance buys less by the end of the year
    const start = Math.round(startBalance(projections, i, basis));
    const inflationLoss = Math.round(toBasis(yr.portfolioStart, yr.priceIndex, basis)) - start;
    const changes = amounts(PORTFOLIO);
    return [
      yr.year,
      yr.age,
      yr.spouseAge ?? '',
      BASIS_LABEL[basis],
      yr.priceIndex.toFixed(4),
      ...withTotal(INCOME),
      ...withTotal(EXPENSES),
      ...withTotal(TAXES),
      `${(yr.effectiveTaxRate * 100).toFixed(1)}%`,
      ...amounts(OTHER),
      start,
      inflationLoss,
      ...changes,
      changes.reduce((sum, value) => sum + value, start + inflationLoss),
      yr.events.map((event) => eventText(event, yr.priceIndex, basis)).join('; '),
    ];
  });

  return [headerRow, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n');
}
