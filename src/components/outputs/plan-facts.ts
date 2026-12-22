import type { FirePlan } from '../../engine/types';
import { fmtFull, fmtPct } from './format';
import { isHealthcare, plannedRetirementSpending } from './living-spending';

export interface FactSection {
  title: string;
  facts: [label: string, value: string][];
}

const FILING_LABELS: Record<FirePlan['personal']['filingStatus'], string> = {
  single: 'Single',
  married: 'Married Filing Jointly',
  headOfHousehold: 'Head of Household',
};

const STRATEGY_LABELS: Record<FirePlan['assumptions']['withdrawalStrategy'], string> = {
  constant: 'Constant Dollar',
  percentOfPortfolio: '% of Portfolio',
  guardrails: 'Guardrails',
  vpw: 'Variable Percentage Withdrawal',
};

/** The engine's bond returns, which are not settings (see projection.ts). */
export const BOND_RETURN = 0.04;
export const CONSERVATIVE_BOND_RETURN = 0.03;

const pct = (rate: number) => fmtPct(rate, 2, true);
const perYear = (amount: number) => `${fmtFull(amount)}/yr`;

/** The settings the simulation actually uses. Amounts are as entered, in today's dollars. */
export function describePlan(plan: FirePlan): FactSection[] {
  const {
    personal, income, assets, expenses, housing, assumptions,
    children, oneOffExpenses, inheritances, stressEvents,
  } = plan;
  const hasSpouse = personal.spouseAge !== null;

  /** Keeps the facts whose condition holds. */
  const section = (
    title: string,
    facts: Array<[label: string, value: string | number, show?: boolean]>,
  ): FactSection => ({
    title,
    facts: facts
      .filter(([, , show]) => show !== false)
      .map(([label, value]) => [label, String(value)]),
  });

  const healthcareNow = expenses.categories
    .filter(isHealthcare)
    .reduce((sum, category) => sum + category.annual, 0);
  const livingNow = expenses.totalAnnual - healthcareNow;

  let retirementSpending: string;
  if (
    assumptions.withdrawalStrategy === 'vpw' ||
    assumptions.withdrawalStrategy === 'percentOfPortfolio'
  ) {
    retirementSpending = 'Set by the withdrawal strategy';
  } else if (expenses.retirementSpendingOverride !== null) {
    retirementSpending = perYear(expenses.retirementSpendingOverride);
  } else {
    retirementSpending = `${expenses.retirementSpendingPercent}% of current (${perYear(plannedRetirementSpending(plan))})`;
  }

  // otherAssets is listed apart: the engine does not simulate it
  const portfolio =
    assets.taxableBrokerage + assets.traditional401k + assets.traditionalIRA +
    assets.rothIRA + assets.hsa + assets.cashSavings;

  const ownerCosts =
    housing.monthlyMortgagePayment * 12 +
    housing.homeValue * housing.propertyTaxRate +
    housing.homeInsurance +
    housing.maintenanceAnnual;

  const ssBenefit = (monthly: number | null) =>
    monthly === null ? 'Estimated from earnings' : `${fmtFull(monthly)}/month`;
  const earned = (amount: number, selfEmployed: boolean) =>
    `${perYear(amount)}${selfEmployed ? ' (self-employed)' : ''}`;

  return [
    section('Personal', [
      ['Age', personal.age],
      ['Life Expectancy', personal.lifeExpectancy],
      ['Spouse Age', personal.spouseAge ?? '', hasSpouse],
      [
        'Spouse Life Expectancy',
        personal.spouseLifeExpectancy ?? '',
        hasSpouse && personal.spouseLifeExpectancy !== null,
      ],
      ['Filing Status', FILING_LABELS[personal.filingStatus]],
      ['State', personal.stateOfResidence],
      ['State Tax Rate (working)', pct(personal.stateEffectiveTaxRate)],
      [
        'State Tax Rate (in retirement)',
        personal.stateRetirementTaxRate === null
          ? 'Based on state'
          : pct(personal.stateRetirementTaxRate),
      ],
    ]),

    section('Income', [
      ['Earned Income', earned(income.earnedIncome, income.earnedIncomeIsSelfEmployment)],
      ['Annual Raise', pct(income.annualRaisePercent)],
      ...income.incomeChanges.map((change): [string, string] => [
        `Income from Age ${change.age}`,
        perYear(change.newIncome),
      ]),
      ['Retirement Age', assumptions.targetRetirementAge],
      ['Social Security from Age', income.socialSecurityAge],
      ['Social Security Benefit', ssBenefit(income.estimatedSSBenefit)],
      [
        'Years Worked So Far',
        income.yearsWorked ?? '',
        income.estimatedSSBenefit === null && income.yearsWorked !== null,
      ],
      [
        'Average Past Earnings',
        perYear(income.averagePastEarnings ?? 0),
        income.estimatedSSBenefit === null && income.averagePastEarnings !== null,
      ],
      [
        'Spouse Income',
        earned(income.spouseEarnedIncome, income.spouseEarnedIncomeIsSelfEmployment),
        hasSpouse,
      ],
      [
        'Spouse Raise',
        pct(income.spouseAnnualRaisePercent),
        hasSpouse && income.spouseEarnedIncome > 0,
      ],
      [
        'Spouse Retirement Age',
        income.spouseRetirementAge ?? assumptions.targetRetirementAge,
        hasSpouse && income.spouseEarnedIncome > 0,
      ],
      ['Spouse Social Security from Age', income.spouseSocialSecurityAge ?? 67, hasSpouse],
      ['Spouse Social Security Benefit', ssBenefit(income.spouseSSBenefit), hasSpouse],
      [
        'Spouse Years Worked So Far',
        income.spouseYearsWorked ?? '',
        hasSpouse && income.spouseSSBenefit === null && income.spouseYearsWorked !== null,
      ],
      [
        'Spouse Average Past Earnings',
        perYear(income.spouseAveragePastEarnings ?? 0),
        hasSpouse && income.spouseSSBenefit === null && income.spouseAveragePastEarnings !== null,
      ],
      [
        'Social Security Cut',
        pct(assumptions.socialSecurityReduction),
        assumptions.socialSecurityReduction > 0,
      ],
      ['Pension', `${perYear(income.pension)} from age ${income.pensionStartAge}`, income.pension > 0],
    ]),

    section('Assets', [
      ['Total Portfolio', fmtFull(portfolio)],
      ['Taxable Brokerage', fmtFull(assets.taxableBrokerage), assets.taxableBrokerage > 0],
      ['Traditional 401(k)', fmtFull(assets.traditional401k), assets.traditional401k > 0],
      ['Traditional IRA', fmtFull(assets.traditionalIRA), assets.traditionalIRA > 0],
      ['Roth IRA', fmtFull(assets.rothIRA), assets.rothIRA > 0],
      ['HSA', fmtFull(assets.hsa), assets.hsa > 0],
      ['Cash/Savings', fmtFull(assets.cashSavings), assets.cashSavings > 0],
      ['Other Assets (not in projections)', fmtFull(assets.otherAssets), assets.otherAssets > 0],
      [
        'Contributions While Working',
        perYear(
          assets.annual401kContribution + assets.annualRothContribution +
          assets.annualTaxableContribution + assets.annualHSAContribution,
        ),
      ],
    ]),

    section('Spending', [
      ['Living Costs Now', perYear(livingNow)],
      ['Living Costs in Retirement', retirementSpending],
      ['Healthcare While Working', perYear(healthcareNow)],
      [
        'Healthcare in Retirement',
        expenses.retirementHealthcareOverride === null
          ? 'Estimated (ACA, then Medicare)'
          : perYear(expenses.retirementHealthcareOverride),
      ],
      ['Rent', perYear(housing.annualRent), !housing.ownsHome],
      ['Home Costs', perYear(ownerCosts), housing.ownsHome],
      ['Home Value', fmtFull(housing.homeValue), housing.ownsHome],
      [
        'Mortgage',
        `${fmtFull(housing.mortgageBalance)}, ${housing.mortgageYearsLeft} years at ${pct(housing.mortgageRate)}`,
        housing.ownsHome && housing.mortgageBalance > 0,
      ],
      [
        'Downsize',
        `At age ${housing.downsizeAge}, ${fmtFull(housing.downsizeProceedsNet)} net proceeds`,
        housing.ownsHome && housing.planToDownsize,
      ],
    ]),

    section('Assumptions', [
      [
        'Simulation',
        assumptions.simulationMethod === 'monteCarlo'
          ? `Monte Carlo, ${assumptions.monteCarloTrials.toLocaleString('en-US')} trials`
          : 'Fixed Returns',
      ],
      [
        'Stock Return',
        assumptions.useConservativeReturns
          ? `${pct(assumptions.conservativeReturnRate)} (conservative setting)`
          : pct(assumptions.nominalReturnRate),
      ],
      [
        'Bond Return',
        assumptions.useConservativeReturns
          ? `${pct(CONSERVATIVE_BOND_RETURN)} (conservative setting)`
          : pct(BOND_RETURN),
      ],
      ['Inflation', pct(assumptions.inflationRate)],
      ['Healthcare Inflation', pct(assumptions.healthcareInflationRate)],
      [
        'Stocks / Bonds',
        `${fmtPct(assumptions.stockAllocation, 0)} / ${fmtPct(1 - assumptions.stockAllocation, 0)}`,
      ],
      [
        'Stocks After Retirement',
        `Move to ${fmtPct(assumptions.glidePathEndStocks, 0)} over ${assumptions.glidePathYears} years`,
        assumptions.useGlidePath,
      ],
      ['Withdrawal Strategy', STRATEGY_LABELS[assumptions.withdrawalStrategy]],
      [
        assumptions.withdrawalStrategy === 'percentOfPortfolio'
          ? 'Withdrawal Rate'
          : 'Withdrawal Rate (for FI age)',
        pct(assumptions.withdrawalRate),
      ],
      ['Low-Income Health Coverage', assumptions.assumeMedicaid ? 'Medicaid' : 'Full-price plan'],
    ]),

    section('Children & Events', [
      ...children.map((child, i): [string, string] => [child.name || `Child ${i + 1}`, `Age ${child.age}`]),
      ...oneOffExpenses.map((expense): [string, string] => [
        expense.name,
        `${fmtFull(expense.amount)}${expense.inflationAdjusted ? '' : ' (not adjusted for inflation)'} ` +
          (expense.recurring && expense.recurringEndAge !== undefined
            ? `each year, age ${expense.age} to ${expense.recurringEndAge}`
            : `at age ${expense.age}`),
      ]),
      ...inheritances.map((inheritance): [string, string] => [
        inheritance.description || 'Inheritance',
        `${fmtFull(inheritance.amount)} at age ${inheritance.expectedAge}, ${fmtPct(inheritance.probability, 0)} likely`,
      ]),
      ...stressEvents
        .filter((event) => event.enabled)
        .map((event): [string, string] => [event.name, `From age ${event.startAge}`]),
    ]),
  ].filter(({ facts }) => facts.length > 0);
}
