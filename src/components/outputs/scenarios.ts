import type { FirePlan, SimulationResult, YearProjection } from '../../engine/types';
import { getAgeAdjustmentFactor } from '../../engine/social-security';
import { isHealthcare } from './living-spending';
import { firstUnfundedYear } from './outcome';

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

/** Who still has working years ahead, and when each is set to stop. */
function workers(plan: FirePlan) {
  const { personal, income, assumptions } = plan;
  const spouseRetirementAge = income.spouseRetirementAge ?? assumptions.targetRetirementAge;
  const primaryEarns =
    income.earnedIncome > 0 || income.incomeChanges.some((change) => change.newIncome > 0);
  return {
    primary: primaryEarns && assumptions.targetRetirementAge > personal.age,
    spouse:
      personal.spouseAge !== null &&
      income.spouseEarnedIncome > 0 &&
      spouseRetirementAge > personal.spouseAge,
    spouseRetirementAge,
  };
}

/** Move retirement for everyone still working; null when the new age makes no sense. */
function shiftRetirement(plan: FirePlan, years: number): Scenario | null {
  const { personal, income, assumptions } = plan;
  const { primary, spouse, spouseRetirementAge } = workers(plan);
  if (!primary && !spouse) return null;

  const primaryAge = assumptions.targetRetirementAge + years;
  const spouseAge = spouseRetirementAge + years;
  if (primary && (primaryAge < personal.age || primaryAge >= Math.min(personal.lifeExpectancy, 100))) {
    return null;
  }
  if (
    spouse &&
    (spouseAge < personal.spouseAge! ||
      spouseAge >= Math.min(personal.spouseLifeExpectancy ?? 100, 100))
  ) {
    return null;
  }

  const change = `${Math.abs(years)} years ${years > 0 ? 'later' : 'earlier'}`;
  return {
    id: `retire${years}`,
    kind: years > 0 ? 'retireLater' : 'retireEarlier',
    label:
      primary && spouse
        ? `Both retire ${change}`
        : primary
          ? `Retire ${change}`
          : `Spouse retires ${change}`,
    detail:
      primary && spouse
        ? `you at ${primaryAge}, spouse at ${spouseAge}`
        : `at ${primary ? primaryAge : spouseAge}`,
    plan: {
      ...plan,
      income: spouse ? { ...income, spouseRetirementAge: spouseAge } : income,
      assumptions: primary ? { ...assumptions, targetRetirementAge: primaryAge } : assumptions,
    },
  };
}

// ---------------------------------------------------------------------------
// Spending
// ---------------------------------------------------------------------------

function scaleSpending(plan: FirePlan, factor: number): Scenario | null {
  const { expenses, assumptions } = plan;
  const strategy = assumptions.withdrawalStrategy;
  const { primary, spouse } = workers(plan);
  // VPW sets retirement spending from the balance, so only working years can change
  if (strategy === 'vpw' && !primary && !spouse) return null;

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

function claimAt70(plan: FirePlan): Scenario | null {
  const { personal, income } = plan;
  const spouseClaimingAge = income.spouseSocialSecurityAge ?? 67;
  // Only for people who haven't claimed yet and are expected to live past 70
  const primary =
    income.socialSecurityAge < 70 &&
    personal.age < income.socialSecurityAge &&
    personal.lifeExpectancy > 70;
  const spouse =
    personal.spouseAge !== null &&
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
  const pct = (rate: number) => `${parseFloat((rate * 100).toFixed(2))}%`;
  return {
    id: 'conservativeReturns',
    kind: 'conservativeReturns',
    label: 'Lower investment returns',
    detail: `stocks return ${pct(assumptions.conservativeReturnRate)} a year, not ${pct(assumptions.nominalReturnRate)}`,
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
