import { describe, expect, it } from 'vitest';
import { runFullSimulation } from '../../../engine/projection';
import { STRESS_EVENT_PRESETS } from '../../../engine/types';
import { createDefaultPlan } from '../../../store/defaults';
import { buildProjectionCsv, csvField } from '../csv';

/** A plan that puts something in every CSV column. */
function busyPlan() {
  const plan = createDefaultPlan();
  plan.personal.filingStatus = 'married';
  plan.personal.spouseAge = 38;
  plan.personal.spouseLifeExpectancy = 95;
  plan.income.spouseEarnedIncome = 60_000;
  plan.income.pension = 12_000;
  plan.children = [
    {
      id: 'c', name: 'Kid, "K"', age: 12, collegeType: 'private', balance529: 60_000,
      annual529Contribution: 5_000, gradSchoolHelp: 10_000, rentSubsidy: 20_000, carHelp: 15_000,
      weddingHelp: 20_000, downPaymentHelp: 40_000, supportStartAge: 22, supportEndAge: 30,
    },
  ];
  plan.oneOffExpenses = [
    { id: 'o', name: '=HYPERLINK("x")', category: 'other', amount: 30_000, age: 45, recurring: false, inflationAdjusted: true },
  ];
  plan.inheritances = [
    { id: 'i', description: 'Aunt', amount: 200_000, expectedAge: 55, probability: 0.5, taxable: false, isRetirementAccount: false },
  ];
  plan.housing.planToDownsize = true;
  plan.housing.downsizeProceedsNet = 150_000;
  plan.stressEvents = [
    { ...STRESS_EVENT_PRESETS.healthCrisis, id: 's', startAge: 50, enabled: true },
  ];
  return plan;
}

/** Enough of a CSV parser for our own output: numbers never contain commas. */
function parse(csv: string) {
  const [header, ...rows] = csv.split('\r\n').map((line) => line.split(','));
  return rows.map((row) => (name: string) => {
    const index = header.indexOf(name);
    expect(index, name).toBeGreaterThanOrEqual(0);
    return Number(row[index]);
  });
}

describe('buildProjectionCsv', () => {
  const projections = runFullSimulation(busyPlan()).projections;

  it.each(['today', 'future'] as const)('columns add up to the totals in %s dollars', (basis) => {
    const rows = parse(buildProjectionCsv(projections, basis));
    expect(rows).toHaveLength(projections.length);

    rows.forEach((value, i) => {
      const yr = projections[i];
      const toBasis = (amount: number) => (basis === 'today' ? amount / yr.priceIndex : amount);
      const sum = (...names: string[]) => names.reduce((s, name) => s + value(name), 0);

      expect(value('Total Income')).toBe(
        sum('Earned Income', 'Spouse Earned Income', 'Social Security', 'Spouse Social Security', 'Pension', 'Withdrawals', 'Inheritance'),
      );
      expect(value('Total Expenses')).toBe(
        sum('Living Expenses', 'Housing', 'Healthcare', 'Education (after 529)', 'Child Support', 'One-Off Expenses', 'Stress Event Costs'),
      );
      expect(value('Total Tax')).toBe(sum('Federal Tax', 'State Tax', 'Payroll Tax', 'Capital Gains Tax'));

      expect(value('Portfolio at End')).toBe(
        sum('Portfolio at Start', 'Lost to Inflation', 'Growth', 'Contributions', 'Lump Sums Added', 'Withdrawn'),
      );
      // Each year opens with the balance the previous one closed with
      if (i > 0) {
        expect(Math.abs(value('Portfolio at Start') - rows[i - 1]('Portfolio at End'))).toBeLessThan(8);
      }

      // The summed totals are also the engine's own, give or take rounding, so
      // a cost or income the engine adds without a column here fails the test
      expect(Math.abs(value('Total Income') - toBasis(yr.totalIncome))).toBeLessThan(8);
      expect(Math.abs(value('Total Expenses') - toBasis(yr.totalExpenses))).toBeLessThan(8);
      expect(Math.abs(value('Total Tax') - toBasis(yr.totalTax))).toBeLessThan(8);
      expect(Math.abs(value('Portfolio at End') - toBasis(yr.portfolioEnd))).toBeLessThan(8);

      // Money in (inheritances go straight to the portfolio) equals money out
      const moneyIn = value('Total Income') - value('Inheritance') + value('Unfunded Expenses');
      const moneyOut = sum('Total Expenses', 'Total Tax', 'Contributions', 'Paid into 529');
      expect(Math.abs(moneyIn - moneyOut)).toBeLessThan(16);
    });
  });

  it('states the dollar basis on every row', () => {
    const lines = buildProjectionCsv(projections, 'today').split('\r\n').slice(1);
    expect(lines.every((line) => line.includes("today's dollars"))).toBe(true);
  });
});

describe('csvField', () => {
  it('quotes separators, quotes and line breaks', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('a\nb')).toBe('"a\nb"');
  });

  it('defuses text a spreadsheet would run as a formula, but not numbers', () => {
    expect(csvField('=1+1')).toBe("'=1+1");
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvField(' -2')).toBe("' -2");
    expect(csvField('+HYPERLINK("x","y")')).toBe('"\'+HYPERLINK(""x"",""y"")"');
    expect(csvField(-5)).toBe('-5');
  });
});
