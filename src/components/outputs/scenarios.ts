import type { FirePlan, SimulationResult, YearProjection } from '../../engine/types';
import { getAgeAdjustmentFactor } from '../../engine/social-security';
import { fmtPct } from './format';
import { isHealthcare } from './living-spending';
import { firstUnfundedYear } from './outcome';
import { BOND_RETURN, CONSERVATIVE_BOND_RETURN } from './plan-facts';

/** Trials per what-if run; enough to compare plans, and quick to run. */
const SCENARIO_TRIALS = 2_000;

export type ScenarioKind =
  | 'baseline'
  | 'retireLater'
  | 'retireEarlier'
  | 'spendLess'
  | 'spendMore'
  | 'claimLater'
  | 'conservativeReturns';

export interface Scenario {
  id: string;
  kind: ScenarioKind;
  label: string;
  detail: string;
  plan: FirePlan;
}

export interface ScenarioOutcome {
  successRate: number;
  /** First year with unpaid expenses with average returns every year. */
  firstUnfunded: YearProjection | null;
  /** Median ending portfolio in future dollars. */
  endingPortfolio: number;
  endingPriceIndex: number;
}

export interface ScenarioRun {
  /** The plan these outcomes belong to; ignore them once it differs from the current one. */
  plan: FirePlan;
  /** Outcomes in the order of buildScenarios(plan); shorter while still running. */
  outcomes: ScenarioOutcome[];
  error: string | null;
}

export function summarizeOutcome(result: SimulationResult): ScenarioOutcome {
  return {
    successRate: result.successRate,
    firstUnfunded: firstUnfundedYear(result.projections),
    endingPortfolio: result.medianEndingPortfolio,
    endingPriceIndex: result.projections.at(-1)?.priceIndex ?? 1,
  };
}

// ---------------------------------------------------------------------------
// Retirement timing
// ---------------------------------------------------------------------------

/** The household's earners, and when each is set to stop. */
function earners({ personal, income, assumptions }: FirePlan) {
  return {
    primary:
      income.earnedIncome > 0 || income.incomeChanges.some((change) => change.newIncome > 0),
    spouse: personal.spouseAge !== null && income.spouseEarnedIncome > 0,
    primaryRetires: assumptions.targetRetirementAge,
    spouseRetires: income.spouseRetirementAge ?? assumptions.targetRetirementAge,
  };
}

/**
 * Move retirement for each earner who hasn't retired yet (this year still
 * counts) and whose new age is neither in the past nor beyond their lifetime.
 */
function shiftRetirement(plan: FirePlan, years: number): Scenario | null {
  const { personal, income, assumptions } = plan;
  const { primary, spouse, primaryRetires, spouseRetires } = earners(plan);
  const canShift = (retires: number, age: number, lifeExpectancy: number) =>
    retires >= age && retires + years >= age && retires + years < Math.min(lifeExpectancy, 100);

  const primaryAge = primaryRetires + years;
  const spouseAge = spouseRetires + years;
  const shiftPrimary = primary && canShift(primaryRetires, personal.age, personal.lifeExpectancy);
  const shiftSpouse =
    spouse && canShift(spouseRetires, personal.spouseAge!, personal.spouseLifeExpectancy ?? 100);
  if (!shiftPrimary && !shiftSpouse) return null;

  const change = `${Math.abs(years)} years ${years > 0 ? 'later' : 'earlier'}`;
  return {
    id: `retire${years}`,
    kind: years > 0 ? 'retireLater' : 'retireEarlier',
    label:
      shiftPrimary && shiftSpouse
        ? `Both retire ${change}`
        : shiftPrimary
          ? `Retire ${change}`
          : `Spouse retires ${change}`,
    detail:
      shiftPrimary && shiftSpouse
        ? `you at ${primaryAge}, spouse at ${spouseAge}`
        : `at ${shiftPrimary ? primaryAge : spouseAge}`,
    plan: {
      ...plan,
      // Always explicit for an earning spouse, whose age would otherwise follow the primary's
      income: spouse
        ? { ...income, spouseRetirementAge: shiftSpouse ? spouseAge : spouseRetires }
        : income,
      assumptions: shiftPrimary ? { ...assumptions, targetRetirementAge: primaryAge } : assumptions,
    },
  };
}

// ---------------------------------------------------------------------------
// Spending
// ---------------------------------------------------------------------------

function scaleSpending(plan: FirePlan, factor: number): Scenario | null {
  const { personal, expenses, assumptions } = plan;
  const strategy = assumptions.withdrawalStrategy;
  const { primary, spouse, primaryRetires, spouseRetires } = earners(plan);
  const working =
    (primary && primaryRetires > personal.age) || (spouse && spouseRetires > personal.spouseAge!);
  // VPW sets retirement spending from the balance, so only working years can change
  if (strategy === 'vpw' && !working) return null;

  const categories = expenses.categories.map((category) =>
    isHealthcare(category) ? category : { ...category, annual: category.annual * factor },
  );
  const less = factor < 1;
  return {
    id: less ? 'spendLess' : 'spendMore',
    kind: less ? 'spendLess' : 'spendMore',
    label: `Spend 10% ${less ? 'less' : 'more'}`,
    detail:
      strategy === 'vpw'
        ? 'on living costs until retirement'
        : 'on living costs, not housing or healthcare',
    plan: {
      ...plan,
      expenses: {
        ...expenses,
        categories,
        totalAnnual: categories.reduce((sum, category) => sum + category.annual, 0),
        retirementSpendingOverride:
          expenses.retirementSpendingOverride === null
            ? null
            : expenses.retirementSpendingOverride * factor,
      },
      // This strategy sets retirement spending as a share of the portfolio
      assumptions:
        strategy === 'percentOfPortfolio'
          ? { ...assumptions, withdrawalRate: assumptions.withdrawalRate * factor }
          : assumptions,
    },
  };
}

// ---------------------------------------------------------------------------
// Social Security
// ---------------------------------------------------------------------------

/** An entered benefit is for the planned claiming age, so waiting raises it. */
function benefitAt70(monthly: number | null, claimingAge: number, age: number): number | null {
  if (monthly === null) return null;
  const birthYear = new Date().getFullYear() - age;
  return (
    (monthly * getAgeAdjustmentFactor(70, birthYear)) /
    getAgeAdjustmentFactor(claimingAge, birthYear)
  );
}

/**
 * Whether someone has a benefit from their own work, entered or estimated. A
 * spousal top-up doesn't grow after full retirement age, so waiting for it
 * only loses money.
 */
function hasOwnBenefit(
  entered: number | null,
  earnings: number,
  pastEarnings: number | null,
  yearsWorked: number | null,
): boolean {
  if (entered !== null) return entered > 0;
  return earnings > 0 || ((pastEarnings ?? 0) > 0 && yearsWorked !== 0);
}

function claimAt70(plan: FirePlan): Scenario | null {
  const { personal, income } = plan;
  const spouseClaimingAge = income.spouseSocialSecurityAge ?? 67;
  // Only for people who haven't claimed yet and are expected to live past 70
  const primary =
    hasOwnBenefit(
      income.estimatedSSBenefit,
      income.earnedIncome,
      income.averagePastEarnings,
      income.yearsWorked,
    ) &&
    income.socialSecurityAge < 70 &&
    personal.age < income.socialSecurityAge &&
    personal.lifeExpectancy > 70;
  const spouse =
    personal.spouseAge !== null &&
    hasOwnBenefit(
      income.spouseSSBenefit,
      income.spouseEarnedIncome,
      income.spouseAveragePastEarnings,
      income.spouseYearsWorked,
    ) &&
    spouseClaimingAge < 70 &&
    personal.spouseAge < spouseClaimingAge &&
    (personal.spouseLifeExpectancy ?? 100) > 70;
  if (!primary && !spouse) return null;

  const claimed = { ...income };
  if (primary) {
    claimed.socialSecurityAge = 70;
    claimed.estimatedSSBenefit = benefitAt70(
      income.estimatedSSBenefit,
      income.socialSecurityAge,
      personal.age,
    );
  }
  if (spouse) {
    claimed.spouseSocialSecurityAge = 70;
    claimed.spouseSSBenefit = benefitAt70(
      income.spouseSSBenefit,
      spouseClaimingAge,
      personal.spouseAge!,
    );
  }
  return {
    id: 'claimAt70',
    kind: 'claimLater',
    label:
      primary && spouse
        ? 'Both claim Social Security at 70'
        : primary
          ? 'Claim Social Security at 70'
          : 'Spouse claims Social Security at 70',
    detail:
      primary && spouse
        ? `instead of ${income.socialSecurityAge} and ${spouseClaimingAge}`
        : `instead of ${primary ? income.socialSecurityAge : spouseClaimingAge}`,
    plan: { ...plan, income: claimed },
  };
}

// ---------------------------------------------------------------------------
// Returns
// ---------------------------------------------------------------------------

function conservativeReturns(plan: FirePlan): Scenario | null {
  const { assumptions } = plan;
  if (assumptions.useConservativeReturns) return null;
  const pct = (rate: number) => fmtPct(rate, 2, true);
  return {
    id: 'conservativeReturns',
    kind: 'conservativeReturns',
    label: 'Lower investment returns',
    detail:
      `stocks return ${pct(assumptions.conservativeReturnRate)} a year instead of ${pct(assumptions.nominalReturnRate)}, ` +
      `bonds ${pct(CONSERVATIVE_BOND_RETURN)} instead of ${pct(BOND_RETURN)}`,
    plan: { ...plan, assumptions: { ...assumptions, useConservativeReturns: true } },
  };
}

/**
 * The current plan followed by the changes that make sense for it. All use the
 * same number of trials, so differences come from the change and not the sample.
 */
export function buildScenarios(plan: FirePlan): Scenario[] {
  const base: FirePlan = {
    ...plan,
    assumptions: {
      ...plan.assumptions,
      monteCarloTrials: Math.min(plan.assumptions.monteCarloTrials, SCENARIO_TRIALS),
    },
  };
  const changes = [
    shiftRetirement(base, 2),
    shiftRetirement(base, 5),
    shiftRetirement(base, -2),
    shiftRetirement(base, -5),
    scaleSpending(base, 0.9),
    scaleSpending(base, 1.1),
    claimAt70(base),
    conservativeReturns(base),
  ];
  return [
    { id: 'baseline', kind: 'baseline', label: 'Current plan', detail: '', plan: base },
    ...changes.filter((scenario) => scenario !== null),
  ];
}
