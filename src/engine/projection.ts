// ============================================================================
// FIRE Projection Engine - Main Orchestrator
//
// buildSchedule() works out everything that does not depend on markets, once
// per plan. simulatePlan() then runs the year-by-year loop on a market path;
// the fixed projection and every Monte Carlo trial use that same loop.
// All calculations run in the browser (no server).
// ============================================================================

import type {
  FirePlan,
  YearProjection,
  SimulationResult,
  MonteCarloResult,
  Child,
  StressEvent,
  OneOffExpense,
  Inheritance,
  ExpenseCategory,
} from './types';

import { estimateYearlyTax } from './tax-engine';
import type { YearlyTaxInput } from './tax-engine';
import {
  estimateAnnualPIA,
  getAgeAdjustmentFactor,
  getEarningsTestWithholding,
  getFullRetirementAge,
  getSpousalTopUp,
  getSurvivorBenefit,
} from './social-security';
import {
  getAcaPremium,
  getEnteredHealthcareCosts,
  getIrmaaSurcharge,
  getModeledHealthcareCosts,
  getSubsidizedAcaPremium,
  isMedicaidExpansionState,
} from './healthcare';
import type { HealthcareCosts } from './healthcare';
import { calculateRMD, getInheritedAccountPayout, getRMDStartAge } from './rmd';
import type { MarketPath } from './monte-carlo';
import { XorShift128, runMonteCarloSimulation } from './monte-carlo';
import { COLLEGE_COSTS } from '@/data/college-costs';
import { getStateInvestmentTaxRate, getStateRetirementTaxRate } from '@/data/state-taxes';

// ---------------------------------------------------------------------------
// Market and simulation constants
// ---------------------------------------------------------------------------

/** Standard deviation of annual stock and bond returns in Monte Carlo runs. */
const DEFAULT_VOLATILITY = { stock: 0.17, bond: 0.06 };
const STOCK_BOND_CORRELATION = -0.2;

const BOND_RETURN = 0.04;
const CONSERVATIVE_BOND_RETURN = 0.03;
/** Money market / high-yield savings rate, in fixed and Monte Carlo runs alike. */
const CASH_RETURN = 0.04;
/** Part of the stock return paid out as dividends, all assumed to be qualified. */
const QUALIFIED_DIVIDEND_YIELD = 0.015;
const COLLEGE_529_RETURN = 0.06;

const MONTE_CARLO_SEED = 42;

/** A stress event raises inflation for its own duration, up to this many years. */
const MAX_INFLATION_SPIKE_YEARS = 5;

/** Yearly shortfalls up to this many dollars are rounding, not failures. */
const SHORTFALL_TOLERANCE = 1;

// ---------------------------------------------------------------------------
// Helper: Get stock allocation for a given year (glide path support)
// ---------------------------------------------------------------------------

function getStockAllocation(plan: FirePlan, yearsInRetirement: number): number {
  const { assumptions } = plan;
  if (!assumptions.useGlidePath || yearsInRetirement <= 0) {
    return assumptions.stockAllocation;
  }

  // Glide from the working-years allocation so there is no allocation jump
  // at retirement (glidPathStartStocks is deprecated and ignored).
  const progress = Math.min(yearsInRetirement / assumptions.glidePathYears, 1);
  return (
    assumptions.stockAllocation +
    (assumptions.glidePathEndStocks - assumptions.stockAllocation) * progress
  );
}

// ---------------------------------------------------------------------------
// Helper: Get nominal return rate for a given year
// ---------------------------------------------------------------------------

function getNominalReturn(plan: FirePlan): number {
  return plan.assumptions.useConservativeReturns
    ? plan.assumptions.conservativeReturnRate
    : plan.assumptions.nominalReturnRate;
}

function getBondReturn(plan: FirePlan): number {
  return plan.assumptions.useConservativeReturns ? CONSERVATIVE_BOND_RETURN : BOND_RETURN;
}

// ---------------------------------------------------------------------------
// Helper: Market effect of stress events
//
// Events adjust the year's normal or sampled stock return instead of replacing
// it, so crash and recovery years keep their volatility. Each event's drop and
// recovery is followed separately and the effects multiply, which makes list
// order irrelevant.
// ---------------------------------------------------------------------------

interface StockShock {
  /** Growth multiplier from drops without a recovery; 1 = none. */
  permanentFactor: number;
  /** Drops this year that later recover: index of the stress event and the share of stocks lost. */
  drops: { event: number; loss: number }[];
  /** Events in recovery this year: the share of the losses still open that comes back. */
  recoveries: { event: number; share: number }[];
}

function getStockShock(plan: FirePlan, age: number): StockShock {
  const shock: StockShock = { permanentFactor: 1, drops: [], recoveries: [] };
  plan.stressEvents.forEach((event, index) => {
    // Today's balances already reflect a crash that started before today. No
    // recovery is assumed for it, so a past event cannot improve a plan.
    if (!event.enabled || event.startAge < plan.personal.age) return;
    const loss = Math.max(-event.marketDropPercent, 0) / 100;
    const yearsSinceDrop = age - event.startAge;
    if (yearsSinceDrop === 0) {
      if (event.recoveryYears <= 0) shock.permanentFactor *= 1 - loss;
      else shock.drops.push({ event: index, loss });
    } else if (yearsSinceDrop > 0 && yearsSinceDrop < event.recoveryYears + 1) {
      // An even recovery returns 1/4, 1/3, 1/2, then all of what is still open
      const yearsLeft = event.recoveryYears - yearsSinceDrop + 1;
      shock.recoveries.push({ event: index, share: Math.min(1 / yearsLeft, 1) });
    }
  });
  return shock;
}

// ---------------------------------------------------------------------------
// Helpers: Withdrawal strategy (D1)
// ---------------------------------------------------------------------------

// Expected blended REAL portfolio return (base stock allocation; the glide
// path is ignored for this estimate). Used as the VPW discount rate.
function getExpectedRealReturn(plan: FirePlan): number {
  const nominalBlended =
    plan.assumptions.stockAllocation * getNominalReturn(plan) +
    (1 - plan.assumptions.stockAllocation) * getBondReturn(plan);
  return (1 + nominalBlended) / (1 + plan.assumptions.inflationRate) - 1;
}

// VPW: fraction of the portfolio to spend with `remainingYears` of plan left
// (endAge − age + 1), discounting at the expected blended real return.
// factor = 1/ä(n), annuity-due since spending happens at the start of the
// year before growth. Floored at 1/n so the portfolio still drains to zero
// when the real return is <= 0.
function vpwFactor(remainingYears: number, realReturn: number): number {
  if (remainingYears <= 1) return 1;
  const floor = 1 / remainingYears;
  if (realReturn <= 0) return floor;
  const annuityDue =
    ((1 - Math.pow(1 + realReturn, -remainingYears)) / realReturn) * (1 + realReturn);
  return Math.max(1 / annuityDue, floor);
}

// ---------------------------------------------------------------------------
// Helper: Check if a stress event is active for a given age
// ---------------------------------------------------------------------------

function getEventDuration(event: StressEvent): number {
  return Math.max(
    event.incomeLossDurationYears,
    event.extraExpenseDurationYears,
    event.recoveryYears,
    1,
  );
}

function getActiveStressEvents(plan: FirePlan, age: number): StressEvent[] {
  return plan.stressEvents.filter(
    (event) =>
      event.enabled && age >= event.startAge && age < event.startAge + getEventDuration(event),
  );
}

/** Inflation added this year by all active events (they add up). */
function getInflationSpike(activeStressEvents: StressEvent[], age: number): number {
  let spike = 0;
  for (const event of activeStressEvents) {
    if (age < event.startAge + MAX_INFLATION_SPIKE_YEARS) spike += event.inflationSpike;
  }
  return spike;
}

// Is the income still affected by this stress event?
function isIncomeAffected(event: StressEvent, age: number): boolean {
  return age >= event.startAge && age < event.startAge + event.incomeLossDurationYears;
}

// Are extra expenses still active?
function isExtraExpenseActive(event: StressEvent, age: number): boolean {
  return age >= event.startAge && age < event.startAge + event.extraExpenseDurationYears;
}

// ---------------------------------------------------------------------------
// Helper: Dollar amounts in event text
//
// Always nominal, and always the last dollar amount in the text (names typed by
// the user come first): the results screens convert that one to today's dollars.
// ---------------------------------------------------------------------------

function formatDollars(amount: number): string {
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

// ---------------------------------------------------------------------------
// Helper: Child Education Costs and 529 Savings for a Given Year
// ---------------------------------------------------------------------------

const COLLEGE_START_AGE = 18;
const COLLEGE_YEARS = 4;

function getEducation(
  children: Child[],
  yearsFromStart: number,
  priceIndex: number,
): {
  educationCost: number;
  childrenInCollege: string[];
  planned529: number;
  /** Whether every child who goes to college has finished. */
  collegeDone: boolean;
} {
  let educationCost = 0;
  const childrenInCollege: string[] = [];
  let planned529 = 0;
  let collegeDone = true;

  for (const child of children) {
    if (child.collegeType === 'none') continue;
    const childAge = child.age + yearsFromStart;
    if (childAge >= COLLEGE_START_AGE + COLLEGE_YEARS) continue;
    collegeDone = false;

    if (childAge >= COLLEGE_START_AGE) {
      childrenInCollege.push(child.name);
      educationCost += COLLEGE_COSTS[child.collegeType].total * priceIndex;
    } else {
      planned529 += child.annual529Contribution * priceIndex;
    }
  }

  return { educationCost, childrenInCollege, planned529, collegeDone };
}

// ---------------------------------------------------------------------------
// Helper: Child Post-College Support Costs
// ---------------------------------------------------------------------------

const WEDDING_AGE = 28; // approximate typical age

function calculateChildSupportCosts(
  children: Child[],
  yearsFromStart: number,
  priceIndex: number,
): { supportCost: number; events: string[] } {
  let supportCost = 0;
  const events: string[] = [];
  const payOnce = (child: Child, label: string, amountToday: number) => {
    if (amountToday <= 0) return;
    const amount = amountToday * priceIndex;
    supportCost += amount;
    events.push(`${child.name}: ${label} ${formatDollars(amount)}`);
  };

  for (const child of children) {
    const childAge = child.age + yearsFromStart;

    // Paid whether or not the support period covers this age
    if (childAge === WEDDING_AGE) payOnce(child, 'wedding help', child.weddingHelp);

    if (childAge < child.supportStartAge || childAge > child.supportEndAge) continue;

    // Rent subsidy: spread over support period
    const supportYears = child.supportEndAge - child.supportStartAge + 1;
    supportCost += (Math.max(child.rentSubsidy, 0) / supportYears) * priceIndex;

    if (childAge === child.supportStartAge) {
      payOnce(child, 'grad school help', child.gradSchoolHelp);
    }
    if (childAge === child.supportStartAge + 1) {
      payOnce(child, 'car help', child.carHelp);
    }
    if (childAge === child.supportEndAge) {
      payOnce(child, 'down payment help', child.downPaymentHelp);
    }
  }

  return { supportCost, events };
}

// ---------------------------------------------------------------------------
// Helper: One-Off Expense Costs for a Given Year
// ---------------------------------------------------------------------------

function calculateOneOffExpenses(
  oneOffExpenses: OneOffExpense[],
  age: number,
  priceIndex: number,
): { total: number; events: string[] } {
  let total = 0;
  const events: string[] = [];

  for (const expense of oneOffExpenses) {
    const applies =
      expense.age === age ||
      (expense.recurring &&
        expense.recurringEndAge != null &&
        age >= expense.age &&
        age <= expense.recurringEndAge);

    if (!applies) continue;

    const amount = expense.inflationAdjusted ? expense.amount * priceIndex : expense.amount;

    total += amount;
    events.push(`${expense.name}: ${formatDollars(amount)}`);
  }

  return { total, events };
}

// ---------------------------------------------------------------------------
// Helper: Inheritance events
// ---------------------------------------------------------------------------

// Event-log lines for the fixed projection, which counts the expected value
function getInheritanceEvents(
  inheritances: Inheritance[],
  age: number,
  priceIndex: number,
): string[] {
  return inheritances
    .filter((inh) => inh.expectedAge === age)
    .map(
      (inh) =>
        `Inheritance: ${inh.description} (${formatDollars(inh.amount * priceIndex * inh.probability)}` +
        (inh.probability < 1 ? `, ${Math.round(inh.probability * 100)}% probability` : '') +
        ')',
    );
}

// ---------------------------------------------------------------------------
// Helper: Housing Costs
// ---------------------------------------------------------------------------

function calculateHousingCosts(
  plan: FirePlan,
  age: number,
  yearsFromStart: number,
  priceIndex: number,
): { total: number; downsizeProceeds: number; events: string[] } {
  const { housing } = plan;
  const events: string[] = [];

  if (!housing.ownsHome) {
    return { total: housing.annualRent * priceIndex, downsizeProceeds: 0, events };
  }

  // Check for downsizing. A move dated before today is already part of the
  // entered home value.
  const hasDownsized =
    housing.planToDownsize &&
    housing.downsizeAge >= plan.personal.age &&
    age >= housing.downsizeAge;

  let downsizeProceeds = 0;
  if (hasDownsized && age === housing.downsizeAge) {
    downsizeProceeds = housing.downsizeProceedsNet * priceIndex;
    events.push(`Downsized home (net proceeds: ${formatDollars(downsizeProceeds)})`);
  }

  // Property tax, insurance and maintenance follow the value of the home, which
  // is assumed to grow with inflation
  const homeValue = hasDownsized ? housing.downsizeHomeValue : housing.homeValue;
  const upkeepScale = housing.homeValue > 0 ? homeValue / housing.homeValue : 1;
  let total =
    (homeValue * housing.propertyTaxRate +
      (housing.homeInsurance + housing.maintenanceAnnual) * upkeepScale) *
    priceIndex;

  // Mortgage: a fixed payment, not inflation-adjusted. Net downsize proceeds are
  // what is left after paying it off.
  if (!hasDownsized) {
    if (yearsFromStart < housing.mortgageYearsLeft) {
      total += housing.monthlyMortgagePayment * 12;
    } else if (
      housing.monthlyMortgagePayment > 0 &&
      housing.mortgageYearsLeft > 0 &&
      yearsFromStart === housing.mortgageYearsLeft
    ) {
      events.push('Mortgage paid off');
    }
  }

  return { total, downsizeProceeds, events };
}

// ---------------------------------------------------------------------------
// Helper: Determine Withdrawal Amounts
//
// Required distributions come first. The rest of the need is met from:
//   1. HSA, up to this year's qualified healthcare costs (tax-free)
//   2. Cash, then the taxable account (only gains are taxed)
//   3. Inherited retirement accounts, then traditional money without a penalty
//   4. Before 59½: Roth contributions, then traditional money with a 10% penalty
//   5. From 65: the rest of the HSA, as ordinary income
//   6. Roth. Before 59½ this is earnings: ordinary income plus a 10% penalty
//   7. Before 65: the rest of the HSA, as ordinary income plus a 20% penalty
// 72(t) payments and Roth conversions are not modeled.
// ---------------------------------------------------------------------------

interface Accounts {
  cash: number;
  taxable: number;
  /** Cost basis as a share of the taxable account; above 1 after losses. */
  taxableBasisShare: number;
  /** 401(k)s and traditional IRAs together, without inherited accounts. */
  traditional: number;
  /** The part of `traditional` held in 401(k)s, for the Rule of 55. */
  traditional401k: number;
  /** Inherited retirement accounts; see getInheritedAccountPayout. */
  inherited: number;
  roth: number;
  /** Roth contributions, which come out free of tax and penalty at any age. */
  rothBasis: number;
  hsa: number;
}

/** Everything exposed to the market, i.e. all but cash. */
function getInvested(accounts: Accounts): number {
  return (
    accounts.taxable + accounts.traditional + accounts.inherited + accounts.roth + accounts.hsa
  );
}

interface Withdrawals {
  cash: number;
  taxable: number;
  traditional: number;
  /** The part of `traditional` taken from a 401(k) under the Rule of 55. */
  ruleOf55: number;
  inherited: number;
  roth: number;
  rothBasis: number;
  hsa: number;
  /** Realized capital gains. */
  ltcg: number;
  /** Ordinary income from early Roth earnings and non-medical HSA use. */
  nonRetirementIncome: number;
  penalty: number;
}

function calculateWithdrawals(
  need: number,
  accounts: Accounts,
  { headAge, ruleOf55Applies }: PlanYear,
  rmd: number,
  inheritedPayout: number,
  hsaQualified: number,
): Withdrawals {
  const w: Withdrawals = {
    cash: 0,
    taxable: 0,
    traditional: rmd,
    ruleOf55: 0,
    inherited: inheritedPayout,
    roth: 0,
    rothBasis: 0,
    hsa: 0,
    ltcg: 0,
    nonRetirementIncome: 0,
    penalty: 0,
  };
  let remaining = need - w.traditional - w.inherited;
  if (remaining <= 0) return w;
  const take = (available: number) => {
    const amount = Math.max(Math.min(remaining, available), 0);
    remaining -= amount;
    return amount;
  };

  // Ages are modeled as integers, so age 59 is still "before 59½"
  const isEarly = headAge < 59.5;

  w.hsa = take(Math.min(accounts.hsa, hsaQualified));
  w.cash = take(accounts.cash);
  w.taxable = take(accounts.taxable);
  w.ltcg = w.taxable * Math.max(1 - accounts.taxableBasisShare, 0);
  w.inherited += take(accounts.inherited - w.inherited);

  if (isEarly) {
    if (ruleOf55Applies) w.ruleOf55 = take(accounts.traditional401k);
    w.rothBasis = take(Math.min(accounts.rothBasis, accounts.roth));
    const penalized = take(accounts.traditional - w.ruleOf55);
    w.traditional = w.ruleOf55 + penalized;
    w.penalty = penalized * 0.1;
  } else {
    w.traditional += take(accounts.traditional - w.traditional);
  }

  if (headAge >= 65) {
    const nonMedical = take(accounts.hsa - w.hsa);
    w.hsa += nonMedical;
    w.nonRetirementIncome += nonMedical;
  }

  const otherRoth = take(accounts.roth - w.rothBasis);
  w.roth = w.rothBasis + otherRoth;
  if (isEarly) {
    w.nonRetirementIncome += otherRoth;
    w.penalty += otherRoth * 0.1;
  } else {
    w.rothBasis = Math.min(otherRoth, accounts.rothBasis);
  }

  if (headAge < 65) {
    const nonMedical = take(accounts.hsa - w.hsa);
    w.hsa += nonMedical;
    w.nonRetirementIncome += nonMedical;
    w.penalty += nonMedical * 0.2;
  }

  return w;
}

function totalWithdrawn(w: Withdrawals): number {
  return w.cash + w.taxable + w.traditional + w.inherited + w.roth + w.hsa;
}

// ---------------------------------------------------------------------------
// Compute Earned Income for a Year
// ---------------------------------------------------------------------------

function getSpouseRetirementAge(plan: FirePlan): number {
  return plan.income.spouseRetirementAge ?? plan.assumptions.targetRetirementAge;
}

function getEarnedIncome(
  plan: FirePlan,
  yearsFromStart: number,
  priceIndexes: number[],
  activeStressEvents: StressEvent[],
  primaryAlive: boolean,
  spouseAlive: boolean,
): { primary: number; spouse: number; events: string[] } {
  const events: string[] = [];
  const age = plan.personal.age + yearsFromStart;

  // Spouse income stops at the spouse's independently configured retirement age.
  let spouse = 0;
  if (spouseAlive && plan.personal.spouseAge != null) {
    const spouseAge = plan.personal.spouseAge + yearsFromStart;
    if (spouseAge < getSpouseRetirementAge(plan)) {
      spouse =
        plan.income.spouseEarnedIncome *
        Math.pow(1 + plan.income.spouseAnnualRaisePercent, yearsFromStart);
    }
  }

  if (!primaryAlive || age >= plan.assumptions.targetRetirementAge) {
    return { primary: 0, spouse, events };
  }

  // Planned income changes are in today's dollars: each one resets income to that
  // amount at the prices of its year, and raises compound from there. Changes
  // dated before today are already part of the entered income.
  let baseIncome = plan.income.earnedIncome;
  let baseYear = 0;
  const pastChanges = plan.income.incomeChanges
    .filter((change) => change.age >= plan.personal.age && change.age <= age)
    .sort((a, b) => a.age - b.age);
  for (const change of pastChanges) {
    baseYear = change.age - plan.personal.age;
    baseIncome = change.newIncome * priceIndexes[baseYear];
    if (age === change.age) {
      events.push(`Income changed: ${change.description} (${formatDollars(baseIncome)}/yr)`);
    }
  }
  let primary =
    baseIncome * Math.pow(1 + plan.income.annualRaisePercent, yearsFromStart - baseYear);

  // Apply stress event income reduction
  for (const event of activeStressEvents) {
    if (isIncomeAffected(event, age)) {
      const reduction = Math.abs(event.incomeLossPercent) / 100;
      primary *= 1 - reduction;
      if (age === event.startAge) {
        events.push(
          `${event.name}: income reduced by ${Math.abs(event.incomeLossPercent)}%`,
        );
      }
    }
  }

  return { primary, spouse, events };
}

// ---------------------------------------------------------------------------
// Living and Healthcare Expense Categories for a Year
// ---------------------------------------------------------------------------

function isHealthcareCategory(category: ExpenseCategory): boolean {
  return /health ?care/i.test(category.name);
}

/**
 * Categories with their own inflation rate compound at that rate; everything
 * else tracks the stress-aware price index.
 */
function sumCategories(
  categories: ExpenseCategory[],
  yearsFromStart: number,
  priceIndex: number,
): number {
  let total = 0;
  for (const { annual, inflationRate } of categories) {
    total +=
      annual * (inflationRate != null ? Math.pow(1 + inflationRate, yearsFromStart) : priceIndex);
  }
  return total;
}

/** Living expenses, without housing and healthcare. */
function calculateLivingExpenses(
  plan: FirePlan,
  yearsFromStart: number,
  isRetired: boolean,
  priceIndex: number,
): number {
  const { categories, retirementSpendingOverride, retirementSpendingPercent } = plan.expenses;
  if (isRetired && retirementSpendingOverride != null) {
    return retirementSpendingOverride * priceIndex;
  }
  const total = sumCategories(
    categories.filter((category) => !isHealthcareCategory(category)),
    yearsFromStart,
    priceIndex,
  );
  return isRetired ? (total * retirementSpendingPercent) / 100 : total;
}

// ---------------------------------------------------------------------------
// Social Security Income
//
// Each person's primary insurance amount (PIA) is in TODAY'S dollars, so a year's
// benefit is the today's-dollar amount times the cumulative price index (this
// subsumes post-claim COLA at general inflation).
// ---------------------------------------------------------------------------

interface Beneficiary {
  currentAge: number;
  birthYear: number;
  lifeExpectancy: number;
  claimingAge: number;
  annualPIA: number; // today's dollars
  wages: number[]; // nominal, one per simulated year
}

function getBeneficiary(
  input: {
    currentAge: number;
    lifeExpectancy: number;
    claimingAge: number;
    monthlyBenefit: number | null;
    earnedIncome: number;
    yearsWorked: number | null;
    averagePastEarnings: number | null;
    wages: number[];
  },
  priceIndexes: number[],
): Beneficiary {
  const { currentAge, lifeExpectancy, wages } = input;
  const birthYear = new Date().getFullYear() - currentAge;
  // SS cannot be claimed before 62: clamp instead of silently paying $0
  const claimingAge = Math.max(input.claimingAge, 62);
  const annualPIA =
    input.monthlyBenefit != null
      ? // Entered as the monthly benefit at the claiming age
        (input.monthlyBenefit * 12) / getAgeAdjustmentFactor(claimingAge, birthYear)
      : estimateAnnualPIA({
          yearsWorked: input.yearsWorked ?? Math.max(currentAge - 22, 0),
          averagePastEarnings: input.averagePastEarnings ?? input.earnedIncome,
          futureEarnings: wages
            .slice(0, Math.max(claimingAge - currentAge, 0))
            .map((amount, i) => amount / priceIndexes[i]),
        });
  return { currentAge, birthYear, lifeExpectancy, claimingAge, annualPIA, wages };
}

/**
 * One person's nominal benefits per simulated year, including the spousal top-up
 * while both are alive and have claimed. After the partner's death the survivor
 * gets the larger of the two benefits. The survivor benefit is assumed to start in
 * the first year the survivor is 60 or older and no longer earning, or has reached
 * full retirement age.
 */
function getBenefitsByYear(
  person: Beneficiary,
  partner: Beneficiary | null,
  priceIndexes: number[],
  benefitReduction: number,
): number[] {
  const { currentAge, birthYear, claimingAge, annualPIA, wages } = person;
  const fullRetirementAge = Math.floor(getFullRetirementAge(birthYear));
  let yearsWithheld = 0;
  let survivorStartAge: number | null = null;

  return priceIndexes.map((priceIndex, yearIdx) => {
    const age = currentAge + yearIdx;
    if (age > person.lifeExpectancy) return 0;
    const hasClaimed = age >= claimingAge;
    const isFullAge = age >= fullRetirementAge;

    let benefit = 0;
    if (hasClaimed) {
      // Years withheld by the earnings test are credited back at full retirement age
      const effectiveAge = claimingAge + (isFullAge ? yearsWithheld : 0);
      benefit = annualPIA * getAgeAdjustmentFactor(effectiveAge, birthYear);
    }

    if (partner) {
      const partnerAge = partner.currentAge + yearIdx;
      if (partnerAge > partner.lifeExpectancy) {
        if (survivorStartAge === null && age >= 60 && (isFullAge || wages[yearIdx] <= 0)) {
          survivorStartAge = age;
        }
        if (survivorStartAge !== null) {
          const survivorBenefit = getSurvivorBenefit(
            partner.annualPIA,
            partner.claimingAge,
            partner.lifeExpectancy,
            partner.birthYear,
            survivorStartAge,
            birthYear,
          );
          benefit = Math.max(benefit, survivorBenefit);
        }
      } else if (hasClaimed && partnerAge >= partner.claimingAge) {
        const yearsSinceBothClaimed = Math.min(
          age - claimingAge,
          partnerAge - partner.claimingAge,
        );
        benefit += getSpousalTopUp(
          partner.annualPIA,
          annualPIA,
          age - yearsSinceBothClaimed,
          birthYear,
        );
      }
    }

    const nominal = benefit * priceIndex * (1 - benefitReduction);
    const withheld = getEarningsTestWithholding(
      nominal,
      wages[yearIdx],
      age,
      birthYear,
      priceIndex,
    );
    if (withheld > 0) yearsWithheld += withheld / nominal;
    return nominal - withheld;
  });
}

function getHouseholdBenefits(
  plan: FirePlan,
  incomes: { primary: number; spouse: number }[],
  priceIndexes: number[],
): { primary: number[]; spouse: number[]; events: string[][] } {
  const { personal, income } = plan;
  const primary = getBeneficiary(
    {
      currentAge: personal.age,
      lifeExpectancy: personal.lifeExpectancy,
      claimingAge: income.socialSecurityAge,
      monthlyBenefit: income.estimatedSSBenefit,
      earnedIncome: income.earnedIncome,
      yearsWorked: income.yearsWorked,
      averagePastEarnings: income.averagePastEarnings,
      wages: incomes.map((year) => year.primary),
    },
    priceIndexes,
  );
  const spouse =
    personal.spouseAge != null
      ? getBeneficiary(
          {
            currentAge: personal.spouseAge,
            lifeExpectancy: personal.spouseLifeExpectancy ?? Infinity,
            claimingAge: income.spouseSocialSecurityAge ?? 67,
            monthlyBenefit: income.spouseSSBenefit,
            earnedIncome: income.spouseEarnedIncome,
            yearsWorked: income.spouseYearsWorked,
            averagePastEarnings: income.spouseAveragePastEarnings,
            wages: incomes.map((year) => year.spouse),
          },
          priceIndexes,
        )
      : null;

  const reduction = plan.assumptions.socialSecurityReduction;
  const primaryBenefits = getBenefitsByYear(primary, spouse, priceIndexes, reduction);
  const spouseBenefits = spouse
    ? getBenefitsByYear(spouse, primary, priceIndexes, reduction)
    : priceIndexes.map(() => 0);

  const claimsThisYear = (person: Beneficiary, yearIdx: number) =>
    person.currentAge + yearIdx === person.claimingAge &&
    person.claimingAge <= person.lifeExpectancy;
  const events = priceIndexes.map((_, yearIdx) => {
    const lines: string[] = [];
    if (claimsThisYear(primary, yearIdx)) {
      lines.push(
        `Started Social Security at age ${primary.claimingAge} (${formatDollars(primaryBenefits[yearIdx])}/yr)`,
      );
    }
    if (spouse && claimsThisYear(spouse, yearIdx)) {
      lines.push(`Spouse started Social Security at age ${spouse.claimingAge}`);
    }
    return lines;
  });

  return { primary: primaryBenefits, spouse: spouseBenefits, events };
}

// ---------------------------------------------------------------------------
// SCHEDULE: everything about a year that does not depend on markets
// ---------------------------------------------------------------------------

interface PlannedContributions {
  traditional: number;
  roth: number;
  hsa: number;
  taxable: number;
  total: number;
}

interface PlanYear {
  year: number;
  age: number;
  spouseAge: number | null;
  isRetired: boolean;
  /** Event-log lines that do not depend on the market path. */
  events: string[];
  /** The (surviving) head of household: drives RMDs and the early-withdrawal test. */
  headAge: number;
  headBirthYear: number;
  /** The head stopped working at 55 or later, so 401(k) money has no 10% penalty. */
  ruleOf55Applies: boolean;
  priceIndex: number; // cumulative, 1 = today
  // Income
  income: { primary: number; spouse: number };
  ss: { primary: number; spouse: number };
  pensionIncome: number;
  nonPortfolioIncome: number;
  // Expenses
  /** Living expenses before any withdrawal strategy adjusts them. */
  baselineLiving: number;
  /** The same if the household were retired this year. */
  retiredLiving: number;
  housing: number;
  /** Healthcare to pay this year, before the parts that depend on income. */
  healthcare: HealthcareCosts;
  /** The same if the household were retired this year. */
  retiredHealthcare: HealthcareCosts;
  educationCost: number;
  childSupport: number;
  oneOffs: number;
  stressEventCosts: number;
  // Savings
  downsizeProceeds: number;
  contributions: PlannedContributions;
  planned529: number;
  collegeDone: boolean;
  /** Taxes before portfolio income, withdrawals, contributions and inheritances. */
  taxInput: YearlyTaxInput;
  // Markets
  stockAllocation: number;
  /** Yearly interest and qualified dividends, as shares of the taxable account. */
  interestYield: number;
  dividendYield: number;
  stockShock: StockShock;
  vpwFactor: number;
}

interface PlanSchedule {
  plan: FirePlan;
  years: PlanYear[];
  /** MAGI assumed for the two years before the plan starts, for IRMAA. */
  priorMagi: number;
}

const NO_CONTRIBUTIONS: PlannedContributions = {
  traditional: 0, roth: 0, hsa: 0, taxable: 0, total: 0,
};

/** Yearly contributions while working. Tax-advantaged ones cannot exceed wages. */
function getPlannedContributions(plan: FirePlan, wages: number): PlannedContributions {
  const { assets } = plan;
  const traditional = Math.min(assets.annual401kContribution, wages);
  const hsa = Math.min(assets.annualHSAContribution, wages - traditional);
  const roth = Math.min(assets.annualRothContribution, wages);
  const taxable = assets.annualTaxableContribution;
  return { traditional, roth, hsa, taxable, total: traditional + roth + hsa + taxable };
}

/** Cumulative price indexes per year (1.0 = today). */
function getPriceIndexes(
  plan: FirePlan,
  numYears: number,
): { general: number[]; healthcare: number[] } {
  const { inflationRate, healthcareInflationRate } = plan.assumptions;
  const general = [1];
  const healthcare = [1];
  // Each year's inflation shows in the next year's prices, so a spike raises them
  // from the year after it starts. Stress events add to both rates; prices are
  // kept from falling by half or more in one year.
  for (let yearIdx = 1; yearIdx < numYears; yearIdx++) {
    const lastAge = plan.personal.age + yearIdx - 1;
    const spike = getInflationSpike(getActiveStressEvents(plan, lastAge), lastAge);
    general.push(general[yearIdx - 1] * Math.max(1 + inflationRate + spike, 0.5));
    healthcare.push(
      healthcare[yearIdx - 1] * Math.max(1 + healthcareInflationRate + spike, 0.5),
    );
  }
  return { general, healthcare };
}

export function buildSchedule(plan: FirePlan): PlanSchedule {
  const { personal, assumptions, expenses } = plan;
  const currentYear = new Date().getFullYear();
  const startAge = personal.age;
  // D4: run until the LAST survivor's life expectancy, mapping the spouse's
  // life expectancy onto the primary's age axis
  const endAge = Math.max(
    personal.lifeExpectancy,
    personal.spouseAge != null && personal.spouseLifeExpectancy != null
      ? startAge + (personal.spouseLifeExpectancy - personal.spouseAge)
      : 0,
  );
  const yearIndexes = Array.from({ length: Math.max(endAge - startAge + 1, 0) }, (_, i) => i);
  const priceIndexes = getPriceIndexes(plan, yearIndexes.length);

  // D4: each spouse dies deterministically at their own life expectancy;
  // effects (income/SS/pension stop, single filing, single healthcare)
  // apply from the year AFTER the death year
  const isPrimaryAlive = (yearIdx: number) => startAge + yearIdx <= personal.lifeExpectancy;
  const isSpouseAlive = (yearIdx: number) =>
    personal.spouseAge != null &&
    (personal.spouseLifeExpectancy == null ||
      personal.spouseAge + yearIdx <= personal.spouseLifeExpectancy);

  // Social Security depends on the whole earnings path, so income comes first
  const incomes = yearIndexes.map((yearIdx) =>
    getEarnedIncome(
      plan,
      yearIdx,
      priceIndexes.general,
      getActiveStressEvents(plan, startAge + yearIdx),
      isPrimaryAlive(yearIdx),
      isSpouseAlive(yearIdx),
    ),
  );
  const benefits = getHouseholdBenefits(plan, incomes, priceIndexes.general);

  const spouseRetirementAge = getSpouseRetirementAge(plan);
  const bondReturn = getBondReturn(plan);
  const expectedRealReturn = getExpectedRealReturn(plan);
  const healthcareCategories = expenses.categories.filter(isHealthcareCategory);
  const isExpansionState = isMedicaidExpansionState(personal.stateOfResidence);
  const children = plan.children.map((child, i) => ({
    ...child,
    name: child.name || `Child ${i + 1}`,
  }));
  const collegeNoted = new Set<string>();

  const years = yearIndexes.map((yearIdx): PlanYear => {
    const age = startAge + yearIdx;
    const spouseAge = personal.spouseAge != null ? personal.spouseAge + yearIdx : null;
    const priceIndex = priceIndexes.general[yearIdx];
    const healthcarePriceIndex = priceIndexes.healthcare[yearIdx];
    const primaryAlive = isPrimaryAlive(yearIdx);
    const spouseAlive = isSpouseAlive(yearIdx);

    // The household is retired once nobody who works is left. A spouse without
    // earned income counts as retired.
    const events: string[] = [];
    const spouseWorks = plan.income.spouseEarnedIncome > 0;
    const primaryRetired = !primaryAlive || age >= assumptions.targetRetirementAge;
    const spouseRetired =
      !spouseAlive || !spouseWorks || spouseAge == null || spouseAge >= spouseRetirementAge;
    const isRetired = primaryRetired && spouseRetired;

    if (primaryAlive && age === assumptions.targetRetirementAge) {
      events.push(`Primary retired at age ${age}`);
    }
    if (spouseAlive && spouseWorks && spouseAge === spouseRetirementAge) {
      events.push(`Spouse retired at age ${spouseAge}`);
    }

    if (age === personal.lifeExpectancy && age < endAge) {
      events.push('Primary passes (life expectancy)');
    }
    if (spouseAge != null && spouseAge === personal.spouseLifeExpectancy && age < endAge) {
      events.push('Spouse passes (life expectancy)');
    }

    // After a death the survivor files as single, and their age counts
    const filingStatus =
      spouseAge != null && (!primaryAlive || !spouseAlive) ? 'single' : personal.filingStatus;
    const headAge = primaryAlive ? age : (spouseAge ?? age);
    const headRetirementAge = primaryAlive ? assumptions.targetRetirementAge : spouseRetirementAge;
    const livingSpouseAge = primaryAlive && spouseAlive ? spouseAge : null;

    // Get active stress events + event-log lines ("recovery complete" fires
    // one year AFTER the active window, so check all enabled events)
    const activeStressEvents = getActiveStressEvents(plan, age);
    for (const event of plan.stressEvents) {
      if (!event.enabled) continue;
      if (age === event.startAge) {
        events.push(`${event.name} begins`);
      }
      if (age === event.startAge + getEventDuration(event)) {
        events.push(`${event.name} recovery complete`);
      }
    }

    // ── INCOME ────────────────────────────────────────────────────────────

    const income = incomes[yearIdx];
    const ss = { primary: benefits.primary[yearIdx], spouse: benefits.spouse[yearIdx] };
    events.push(...income.events, ...benefits.events[yearIdx]);

    // Pension (primary's; stops at death). Entered in today's dollars and
    // treated as COLA'd, so it tracks the cumulative price index throughout.
    let pensionIncome = 0;
    if (primaryAlive && plan.income.pension > 0 && age >= plan.income.pensionStartAge) {
      pensionIncome = plan.income.pension * priceIndex;
      if (age === plan.income.pensionStartAge) {
        events.push(`Pension started (${formatDollars(pensionIncome)}/yr)`);
      }
    }

    // ── EXPENSES ──────────────────────────────────────────────────────────

    const housing = calculateHousingCosts(plan, age, yearIdx, priceIndex);
    events.push(...housing.events);

    // While anyone works, healthcare is what the user entered for it. Once
    // retired it is the user's retirement amount, or modeled. An entered amount
    // is taken as HSA-eligible from 65; before then it is mostly premiums.
    const childAges = children.map((c) => c.age + yearIdx).filter((a) => a < 26);
    const adults = (primaryAlive ? 1 : 0) + (spouseAlive ? 1 : 0);
    const retiredHealthcare =
      expenses.retirementHealthcareOverride != null
        ? getEnteredHealthcareCosts(
            expenses.retirementHealthcareOverride * healthcarePriceIndex,
            headAge >= 65,
          )
        : getModeledHealthcareCosts(
            headAge,
            livingSpouseAge,
            Math.max(adults, 1) + childAges.length,
            filingStatus,
            healthcarePriceIndex,
            priceIndex,
            { childAges, assumeMedicaid: assumptions.assumeMedicaid, isExpansionState },
          );
    const healthcare = isRetired
      ? retiredHealthcare
      : getEnteredHealthcareCosts(sumCategories(healthcareCategories, yearIdx, priceIndex), false);

    const education = getEducation(children, yearIdx, priceIndex);
    for (const childName of education.childrenInCollege) {
      if (!collegeNoted.has(childName)) {
        collegeNoted.add(childName);
        events.push(`${childName} in college`);
      }
    }

    // Child post-college support
    const childSupport = calculateChildSupportCosts(children, yearIdx, priceIndex);
    events.push(...childSupport.events);

    // One-off expenses
    const oneOffs = calculateOneOffExpenses(plan.oneOffExpenses, age, priceIndex);
    events.push(...oneOffs.events);

    // Stress event extra expenses
    let stressEventCosts = 0;
    for (const event of activeStressEvents) {
      if (isExtraExpenseActive(event, age)) {
        stressEventCosts += event.extraExpenseAnnual * priceIndex;
      }
    }

    const stockAllocation = getStockAllocation(
      plan,
      isRetired ? age - assumptions.targetRetirementAge : 0,
    );

    return {
      year: currentYear + yearIdx,
      age,
      spouseAge,
      isRetired,
      events,
      headAge,
      headBirthYear: currentYear + yearIdx - headAge,
      ruleOf55Applies: headRetirementAge >= 55 && headAge >= headRetirementAge,
      priceIndex,
      income,
      ss,
      pensionIncome,
      nonPortfolioIncome:
        income.primary + income.spouse + ss.primary + ss.spouse + pensionIncome,
      baselineLiving: calculateLivingExpenses(plan, yearIdx, isRetired, priceIndex),
      retiredLiving: calculateLivingExpenses(plan, yearIdx, true, priceIndex),
      housing: housing.total,
      healthcare,
      retiredHealthcare,
      educationCost: education.educationCost,
      childSupport: childSupport.supportCost,
      oneOffs: oneOffs.total,
      stressEventCosts,
      downsizeProceeds: housing.downsizeProceeds,
      contributions: isRetired
        ? NO_CONTRIBUTIONS
        : getPlannedContributions(plan, income.primary + income.spouse),
      planned529: education.planned529,
      collegeDone: education.collegeDone,
      taxInput: {
        wages: income.primary,
        spouseWages: income.spouse,
        wagesAreSelfEmployment: plan.income.earnedIncomeIsSelfEmployment,
        spouseWagesAreSelfEmployment: plan.income.spouseEarnedIncomeIsSelfEmployment,
        otherOrdinaryIncome: pensionIncome,
        traditionalWithdrawal: 0,
        socialSecurity: ss.primary + ss.spouse,
        ltcg: 0,
        childrenUnder17: childAges.filter((a) => a < 17).length,
        preTaxContributions: 0,
        filingStatus,
        // Working-years rates are for higher incomes than most retirees have
        stateEffectiveRate: isRetired
          ? (personal.stateRetirementTaxRate ??
            getStateInvestmentTaxRate(personal.stateOfResidence))
          : personal.stateEffectiveTaxRate,
        stateRetirementRate:
          personal.stateRetirementTaxRate ??
          getStateRetirementTaxRate(personal.stateOfResidence, headAge),
        age: headAge,
        spouseAge: livingSpouseAge,
        priceLevel: priceIndex,
      },
      stockAllocation,
      interestYield: (1 - stockAllocation) * bondReturn,
      dividendYield: stockAllocation * QUALIFIED_DIVIDEND_YIELD,
      stockShock: getStockShock(plan, age),
      vpwFactor: vpwFactor(endAge - age + 1, expectedRealReturn),
    };
  });

  return {
    plan,
    years,
    priorMagi: years.length > 0 ? estimateYearlyTax(years[0].taxInput).irmaaMagi : 0,
  };
}

// ---------------------------------------------------------------------------
// YEAR-BY-YEAR SIMULATION
//
// Runs one market path through the plan: healthcare, withdrawal strategy,
// taxes, withdrawals, contributions and growth. Returns the index of the first
// year with unfunded expenses (null = every year funded). End-of-year portfolio
// values are written to `portfolioByYear` and full projection rows are
// appended to `rows` when given; Monte Carlo trials skip the rows.
//
// `inheritanceShares` is the share of each inheritance received: the
// probability in the fixed projection (expected value), 0 or 1 in a trial.
// ---------------------------------------------------------------------------

export function simulatePlan(
  { plan, years, priorMagi }: PlanSchedule,
  market: MarketPath,
  inheritanceShares: ArrayLike<number>,
  output: { portfolioByYear?: Float64Array; rows?: YearProjection[] },
): number | null {
  const { portfolioByYear, rows } = output;
  const { assets, inheritances } = plan;
  let firstShortfallYear: number | null = null;

  const accounts: Accounts = {
    cash: assets.cashSavings,
    taxable: assets.taxableBrokerage,
    taxableBasisShare: assets.taxableCostBasisPercent,
    traditional: assets.traditional401k + assets.traditionalIRA,
    traditional401k: assets.traditional401k,
    inherited: 0,
    roth: assets.rothIRA,
    rothBasis: Math.min(assets.rothContributions, assets.rothIRA),
    hsa: assets.hsa,
  };
  // Each inherited retirement account has its own ten-year clock;
  // accounts.inherited is their sum
  const inheritedBalances = inheritances.map(() => 0);
  let balance529 = plan.children.reduce((sum, c) => sum + c.balance529, 0);

  // Add new money to the taxable account at 100% cost basis, blending it into
  // the account's cost-basis share (used for inheritances, downsize proceeds,
  // leftover 529 money, taxable contributions, and surplus redeposits)
  const addToTaxableWithBasis = (amount: number) => {
    if (amount <= 0) return;
    const oldBasis = accounts.taxable * accounts.taxableBasisShare;
    accounts.taxable += amount;
    accounts.taxableBasisShare = (oldBasis + amount) / accounts.taxable;
  };

  // Crash losses still to be regained, per stress event, as a share of the
  // invested balance. Selling gives up its part, and money invested after the
  // crash has none, so a crash can only ever leave a portfolio smaller.
  const openLosses = plan.stressEvents.map(() => 0);

  // IRMAA uses the MAGI of two years earlier
  let magiTwoYearsAgo = priorMagi;
  let magiLastYear = priorMagi;

  // D1: guardrails state. The discretionary spending level is kept in REAL
  // (today's-dollar) terms — multiplying by the price index inflation-adjusts it.
  let guardrailsDiscretionaryReal: number | null = null;
  let guardrailsInitialRate = 0;

  // One-time event-log flags
  let fireAchieved = false;
  let earlyPenaltyNoted = false;

  for (let yearIdx = 0; yearIdx < years.length; yearIdx++) {
    const y = years[yearIdx];
    const { age, isRetired, priceIndex, contributions } = y;

    // Portfolio start of year
    const investedStart = getInvested(accounts);
    const portfolioStart = investedStart + accounts.cash;

    // ── LUMP SUMS ─────────────────────────────────────────────────────────

    // Balance additions, not spendable income (which would double-count them)
    let inheritanceReceived = 0;
    let taxableInheritance = 0;
    let inheritedPayout = 0;
    for (let i = 0; i < inheritances.length; i++) {
      const inh = inheritances[i];
      inheritedPayout += getInheritedAccountPayout(inheritedBalances[i], age - inh.expectedAge);
      if (inh.expectedAge !== age) continue;
      const received = inh.amount * priceIndex * inheritanceShares[i];
      inheritanceReceived += received;
      if (inh.isRetirementAccount) {
        inheritedBalances[i] = received;
        accounts.inherited += received;
      } else {
        addToTaxableWithBasis(received);
        if (inh.taxable) taxableInheritance += received;
      }
    }

    // 529 money left after college joins the portfolio. Simplification: no tax or
    // penalty on its earnings, since the plan doesn't say how much is earnings.
    const leftover529 = y.collegeDone ? balance529 : 0;
    balance529 -= leftover529;
    addToTaxableWithBasis(y.downsizeProceeds + leftover529);

    const rmd = calculateRMD(y.headAge, accounts.traditional, y.headBirthYear);

    // ── EXPENSES ──────────────────────────────────────────────────────────

    // Healthcare without the ACA premium, which depends on this year's income and
    // is solved for below
    const irmaaSurcharge = getIrmaaSurcharge(y.healthcare, magiTwoYearsAgo);
    const fixedHealthcare = y.healthcare.baseCost + irmaaSurcharge;
    const hsaQualified = y.healthcare.hsaQualified + irmaaSurcharge;

    // Pay education from 529 first
    const withdrawal529 = Math.min(balance529, y.educationCost);
    balance529 -= withdrawal529;
    const educationFromPocket = y.educationCost - withdrawal529;

    // Needs that recur every year, and those that come and go
    const recurringNeeds = y.housing + fixedHealthcare;
    const temporaryNeeds =
      educationFromPocket + y.childSupport + y.oneOffs + y.stressEventCosts;

    // ── WITHDRAWAL AND TAX SOLVER ─────────────────────────────────────────

    // Interest and dividends are part of the year's growth, but taxed now. They
    // are counted on the balances before this year's withdrawals.
    const taxInput: YearlyTaxInput = { ...y.taxInput };
    taxInput.interestIncome =
      accounts.cash * CASH_RETURN + accounts.taxable * y.interestYield;
    taxInput.qualifiedDividends = accounts.taxable * y.dividendYield;
    let oneTimeIncome = 0;

    // The withdrawals that meet a need, and the tax they cause. Balances stay
    // unchanged until the withdrawal is final.
    let includeRequired = true;
    const tryNeed = (need: number) => {
      const w = calculateWithdrawals(
        need,
        accounts,
        y,
        includeRequired ? rmd : 0,
        includeRequired ? inheritedPayout : 0,
        hsaQualified,
      );
      taxInput.traditionalWithdrawal = w.traditional;
      taxInput.otherOrdinaryIncome = y.taxInput.otherOrdinaryIncome + w.inherited;
      taxInput.nonRetirementOrdinaryIncome = oneTimeIncome + w.nonRetirementIncome;
      taxInput.ltcg = w.ltcg;
      return { need, w, tax: estimateYearlyTax(taxInput) };
    };
    let current = tryNeed(0); // required distributions only

    // Withdrawals create taxable income and possibly penalties, which raise the
    // amount needed. Find the withdrawal that equals the need it creates. The
    // relationship is close to piecewise linear, so secant steps get there in a
    // few passes; if they have not after 10, plain substitution always
    // converges because each extra dollar withdrawn costs less than a dollar.
    const solveNeed = (expenses: number, acaPremium: number | null) => {
      let priorNeed = 0;
      let priorRequired = 0;
      for (let pass = 0; pass < 100; pass++) {
        const { need, w, tax } = current;
        const required = Math.max(
          expenses +
            (acaPremium ?? getSubsidizedAcaPremium(y.healthcare, tax.acaMagi)) +
            tax.total +
            w.penalty -
            y.nonPortfolioIncome,
          0,
        );
        const gap = required - need;
        if (Math.abs(gap) <= 0.01) break; // converged (within one cent)

        const slope =
          pass > 0 && pass < 10 ? (required - priorRequired) / (need - priorNeed) : 0;
        priorNeed = need;
        priorRequired = required;
        current = tryNeed(Math.max(need + gap / (1 - Math.min(Math.max(slope, 0), 0.9)), 0));
      }
    };

    // Withdraws what the expenses, an ACA premium and the resulting tax need, and
    // returns the premium. The premium jumps where the subsidy range starts and
    // ends, so a direct search could bounce between the two sides. Instead, assume
    // the subsidy first, and only if income then falls outside the range, solve
    // again with the premium for that side. Should that extra withdrawal lift
    // income into the range, the subsidized premium is what is due and the money
    // left over stays invested.
    const withdrawFor = (expenses: number): number => {
      solveNeed(expenses, null);
      const premium = getAcaPremium(y.healthcare, current.tax.acaMagi);
      if (premium === getSubsidizedAcaPremium(y.healthcare, current.tax.acaMagi)) return premium;
      solveNeed(expenses, premium);
      return getAcaPremium(y.healthcare, current.tax.acaMagi);
    };

    // ── WITHDRAWAL STRATEGY (D1) ──────────────────────────────────────────
    //
    // In retirement, the chosen strategy governs the DISCRETIONARY
    // living-expense bucket (category expenses / spending override) only.
    // Healthcare, housing, child/education costs, one-offs, and taxes stay
    // as modeled. 'constant' keeps the inflation-adjusted baseline.

    let livingExpenses = y.baselineLiving;
    if (isRetired) {
      switch (plan.assumptions.withdrawalStrategy) {
        case 'percentOfPortfolio':
          // Fixed fraction of the start-of-year portfolio balance
          livingExpenses = Math.max(plan.assumptions.withdrawalRate * portfolioStart, 0);
          break;

        case 'vpw': {
          // Draw the annuity share of the portfolio (after setting aside this
          // year's temporary needs). Together with other income it pays taxes
          // and recurring needs first; living expenses get what is left.
          const draw =
            temporaryNeeds + Math.max(portfolioStart - temporaryNeeds, 0) * y.vpwFactor;
          current = tryNeed(draw);
          livingExpenses = Math.max(
            y.nonPortfolioIncome +
              Math.min(totalWithdrawn(current.w), draw) -
              current.tax.total -
              current.w.penalty -
              getAcaPremium(y.healthcare, current.tax.acaMagi) -
              recurringNeeds -
              temporaryNeeds,
            0,
          );
          break;
        }

        case 'guardrails': {
          // Simplified Guyton-Klinger. Start from the modeled baseline and the
          // withdrawal rate it implies. Later years: inflation-adjust the prior
          // year's discretionary, cutting 10% when the would-be withdrawal rate
          // exceeds 1.2x the initial rate and raising 10% below 0.8x. Rates
          // cover recurring needs only, so lump sums and one-off costs neither
          // distort the initial rate nor trigger a change. The same goes for
          // required distributions: the rate is what spending would need without
          // them, so neither their tax nor the Medicare surcharge counts.
          if (guardrailsDiscretionaryReal !== null) {
            livingExpenses = guardrailsDiscretionaryReal * priceIndex;
          }
          includeRequired = false;
          current = tryNeed(0);
          withdrawFor(livingExpenses + recurringNeeds - irmaaSurcharge);
          const { need } = current;
          includeRequired = true;
          if (guardrailsInitialRate === 0) {
            guardrailsInitialRate = portfolioStart > 0 ? need / portfolioStart : 0;
          } else if (need > portfolioStart * guardrailsInitialRate * 1.2) {
            livingExpenses *= 0.9;
          } else if (need < portfolioStart * guardrailsInitialRate * 0.8) {
            livingExpenses *= 1.1;
          }
          guardrailsDiscretionaryReal = livingExpenses / priceIndex;
          break;
        }
      }
    }

    // ── CONTRIBUTIONS OR WITHDRAWALS ──────────────────────────────────────

    const expensesBeforeAca = livingExpenses + recurringNeeds + temporaryNeeds;
    oneTimeIncome = taxableInheritance;

    // While working, planned contributions are scaled to the cash available. The
    // pre-tax ones lower the tax and so add to that cash, and only what is really
    // contributed can be deducted, so solve the share and the tax together. Cash
    // left over falls ever faster as the share rises, so a straight line between a
    // share that fits and one that doesn't points at another share that fits.
    const cashLeftAt = (share: number) => {
      taxInput.preTaxContributions = (contributions.traditional + contributions.hsa) * share;
      current = tryNeed(0);
      return (
        y.nonPortfolioIncome +
        totalWithdrawn(current.w) -
        expensesBeforeAca -
        current.tax.total -
        contributions.total * share
      );
    };
    let contributionShare = 0;
    let cashLeft = cashLeftAt(contributions.total > 0 ? 1 : 0);
    if (contributions.total > 0) {
      if (cashLeft >= 0) {
        contributionShare = 1;
      } else {
        let tooHigh = 1;
        let shortage = -cashLeft;
        cashLeft = cashLeftAt(0);
        for (let pass = 0; pass < 50 && cashLeft > 0.01; pass++) {
          const share =
            contributionShare +
            ((tooHigh - contributionShare) * cashLeft) / (cashLeft + shortage);
          const left = cashLeftAt(share);
          if (left >= 0) {
            contributionShare = share;
            cashLeft = left;
          } else {
            tooHigh = share;
            shortage = -left;
          }
        }
        cashLeftAt(contributionShare);
      }
    }

    // Whatever cash does not cover is withdrawn. Contributions imply no shortage,
    // and healthcare is not income-based while anyone works.
    const acaPremium = contributionShare > 0 ? 0 : withdrawFor(expensesBeforeAca);
    const { w: withdrawals, tax } = current;

    const healthcare = fixedHealthcare + acaPremium;
    const totalExpenses = expensesBeforeAca + acaPremium;
    const totalWithdrawals = totalWithdrawn(withdrawals);

    // Total tax bill including early-withdrawal penalties
    const totalTaxThisYear = tax.total + withdrawals.penalty;

    // ── UPDATE BALANCES ───────────────────────────────────────────────────

    // Withdrawals beyond the required payouts come from all inherited accounts
    // in proportion
    const inheritedAfterPayout = accounts.inherited - inheritedPayout;
    const inheritedKept =
      inheritedAfterPayout > 0
        ? (accounts.inherited - withdrawals.inherited) / inheritedAfterPayout
        : 0;

    accounts.cash -= withdrawals.cash;
    accounts.taxable -= withdrawals.taxable;
    accounts.traditional -= withdrawals.traditional;
    // Other traditional withdrawals come from IRAs first
    accounts.traditional401k = Math.min(
      accounts.traditional401k - withdrawals.ruleOf55,
      accounts.traditional,
    );
    accounts.inherited -= withdrawals.inherited;
    accounts.roth -= withdrawals.roth;
    accounts.rothBasis -= withdrawals.rothBasis;
    accounts.hsa -= withdrawals.hsa;

    // ── CASH LEDGER: contributions, 529 funding, surplus redeposit ───────

    // After-tax cash remaining this year
    let availableCash =
      y.nonPortfolioIncome + totalWithdrawals - totalExpenses - totalTaxThisYear;
    const unfundedExpenses = -availableCash > SHORTFALL_TOLERANCE ? -availableCash : 0;
    if (unfundedExpenses > 0 && firstShortfallYear === null) firstShortfallYear = yearIdx;

    accounts.traditional += contributions.traditional * contributionShare;
    accounts.traditional401k += contributions.traditional * contributionShare;
    accounts.roth += contributions.roth * contributionShare;
    accounts.rothBasis += contributions.roth * contributionShare;
    accounts.hsa += contributions.hsa * contributionShare;
    addToTaxableWithBasis(contributions.taxable * contributionShare);
    let totalContributions = contributions.total * contributionShare;
    availableCash = Math.max(availableCash - totalContributions, 0);

    // D10: 529 contributions are a real cash outflow, capped by remaining cash
    const contributions529 = Math.min(y.planned529, availableCash);
    balance529 += contributions529;
    availableCash -= contributions529;

    // D6: redeposit any remaining surplus into taxable at 100% cost basis.
    // Captures excess RMDs, working-year surplus beyond planned
    // contributions, and SS/pension income beyond retirement spending.
    addToTaxableWithBasis(availableCash);
    totalContributions += availableCash;

    // ── INVESTMENT RETURNS ────────────────────────────────────────────────

    // Blended growth factor from the stock/bond allocation
    const stockGrowth = (1 + market.stock[yearIdx]) * y.stockShock.permanentFactor;
    let investedGrowth =
      y.stockAllocation * stockGrowth + (1 - y.stockAllocation) * (1 + market.bond[yearIdx]);

    // Stress events: a drop is an extra loss on the stock share, and a recovery
    // returns part of the losses still open. New money dilutes the open losses.
    const invested = getInvested(accounts);
    if (invested > investedStart) {
      for (let i = 0; i < openLosses.length; i++) openLosses[i] *= investedStart / invested;
    }
    const stockShare = investedGrowth > 0 ? (y.stockAllocation * stockGrowth) / investedGrowth : 0;
    for (const { event, share } of y.stockShock.recoveries) {
      const regained = 1 + openLosses[event] * share;
      investedGrowth *= regained;
      openLosses[event] *= (1 - share) / regained;
    }
    for (const { event, loss } of y.stockShock.drops) {
      const kept = 1 - stockShare * loss;
      investedGrowth *= kept;
      openLosses[event] = kept > 0 ? 1 / kept - 1 : 0;
    }

    // Cost basis stays in dollars, except that reinvested interest and dividends
    // add to it. Growth shrinks its share of the account. After losses the share is
    // above 1: later growth is untaxed up to the basis.
    accounts.taxableBasisShare =
      investedGrowth > 0
        ? (accounts.taxableBasisShare + y.interestYield + y.dividendYield) / investedGrowth
        : 1;

    const portfolioBeforeGrowth = invested + accounts.cash;
    accounts.taxable *= investedGrowth;
    accounts.traditional *= investedGrowth;
    accounts.traditional401k *= investedGrowth;
    accounts.inherited *= investedGrowth;
    accounts.roth *= investedGrowth;
    accounts.hsa *= investedGrowth;
    accounts.cash *= 1 + CASH_RETURN;
    for (let i = 0; i < inheritances.length; i++) {
      const payout = getInheritedAccountPayout(
        inheritedBalances[i],
        age - inheritances[i].expectedAge,
      );
      inheritedBalances[i] = (inheritedBalances[i] - payout) * inheritedKept * investedGrowth;
    }
    balance529 *= 1 + COLLEGE_529_RETURN;

    const portfolioEnd = getInvested(accounts) + accounts.cash;
    if (portfolioByYear) portfolioByYear[yearIdx] = portfolioEnd;

    // ── BUILD PROJECTION ROW ──────────────────────────────────────────────

    if (rows) {
      const events = [...y.events, ...getInheritanceEvents(inheritances, age, priceIndex)];
      if (leftover529 >= 1) {
        events.push(`Unused 529 money moved to the taxable account (${formatDollars(leftover529)})`);
      }
      if (rmd > 0 && y.headAge === getRMDStartAge(y.headBirthYear)) {
        events.push(`RMDs begin at age ${y.headAge}`);
      }
      if (withdrawals.penalty > 0 && !earlyPenaltyNoted) {
        earlyPenaltyNoted = true;
        events.push(`Early-withdrawal penalty: ${formatDollars(withdrawals.penalty)}`);
      }

      // FI = portfolio can sustain RECURRING expenses (living + housing +
      // healthcare) at the stated withdrawal rate indefinitely. One-off,
      // college, and child-support spikes are excluded from the FI number.
      // Living expenses are the baseline, because a strategy that spends a
      // share of the portfolio would move the target along with it. While
      // working, both living and healthcare are what they would cost in
      // retirement, for a household whose income just covers its living and
      // housing costs.
      const livingAndHousing = y.retiredLiving + y.housing;
      const healthcareNeed = isRetired
        ? healthcare
        : y.retiredHealthcare.baseCost + getAcaPremium(y.retiredHealthcare, livingAndHousing);
      const annualExpenseNeed =
        livingAndHousing + healthcareNeed - (y.ss.primary + y.ss.spouse + y.pensionIncome);
      const fiThreshold =
        annualExpenseNeed > 0 ? annualExpenseNeed / plan.assumptions.withdrawalRate : 0;
      const isFinanciallyIndependent = portfolioEnd >= fiThreshold;
      if (isFinanciallyIndependent && !fireAchieved) {
        fireAchieved = true;
        events.push(`Financial Independence achieved at age ${age}`);
      }

      const totalIncomeThisYear = y.nonPortfolioIncome + totalWithdrawals + inheritanceReceived;

      rows.push({
        year: y.year,
        age,
        spouseAge: y.spouseAge,
        // Income
        earnedIncome: Math.round(y.income.primary),
        spouseEarnedIncome: Math.round(y.income.spouse),
        socialSecurity: Math.round(y.ss.primary),
        spouseSocialSecurity: Math.round(y.ss.spouse),
        pension: Math.round(y.pensionIncome),
        investmentIncome: Math.round(totalWithdrawals),
        inheritanceReceived: Math.round(inheritanceReceived),
        totalIncome: Math.round(totalIncomeThisYear),
        // Expenses
        livingExpenses: Math.round(livingExpenses),
        housing: Math.round(y.housing),
        healthcare: Math.round(healthcare),
        childEducation: Math.round(y.educationCost),
        educationFromPocket: Math.round(educationFromPocket),
        childSupport: Math.round(y.childSupport),
        oneOffExpenses: Math.round(y.oneOffs),
        stressEventCosts: Math.round(y.stressEventCosts),
        totalExpenses: Math.round(totalExpenses),
        unfundedExpenses: Math.round(unfundedExpenses),
        // Taxes (early-withdrawal penalties count as federal tax)
        federalTax: Math.round(tax.federal + withdrawals.penalty),
        stateTax: Math.round(tax.state),
        ficaTax: Math.round(tax.fica),
        capitalGainsTax: Math.round(tax.capitalGains + tax.niit),
        totalTax: Math.round(totalTaxThisYear),
        effectiveTaxRate: tax.effectiveRate,
        // Tax detail: income composition
        ordinaryIncome: tax.ordinaryIncome,
        longTermCapitalGains: tax.longTermCapitalGains,
        taxableSocialSecurity: tax.taxableSocialSecurity,
        // Portfolio
        portfolioStart: Math.round(portfolioStart),
        portfolioGrowth: Math.round(portfolioEnd - portfolioBeforeGrowth),
        portfolioWithdrawals: Math.round(-totalWithdrawals),
        portfolioContributions: Math.round(totalContributions),
        contributions529: Math.round(contributions529),
        lumpSumAdditions: Math.round(y.downsizeProceeds + inheritanceReceived + leftover529),
        portfolioEnd: Math.round(portfolioEnd),
        // Real values
        priceIndex,
        portfolioEndReal: Math.round(portfolioEnd / priceIndex),
        totalExpensesReal: Math.round(totalExpenses / priceIndex),
        totalIncomeReal: Math.round(totalIncomeThisYear / priceIndex),
        // Account balances
        taxableBalance: Math.round(accounts.taxable),
        traditionalBalance: Math.round(accounts.traditional + accounts.inherited),
        rothBalance: Math.round(accounts.roth),
        hsaBalance: Math.round(accounts.hsa),
        cashBalance: Math.round(accounts.cash),
        // Events
        events,
        // Status
        isRetired,
        isFinanciallyIndependent,
      });
    }

    magiTwoYearsAgo = magiLastYear;
    magiLastYear = tax.irmaaMagi;
  }

  return firstShortfallYear;
}

// ---------------------------------------------------------------------------
// MONTE CARLO AND FULL SIMULATION
// ---------------------------------------------------------------------------

/** Runs every trial through simulatePlan; volatility can be overridden for tests. */
export function runPlanMonteCarlo(
  schedule: PlanSchedule,
  volatility = DEFAULT_VOLATILITY,
): MonteCarloResult {
  const { plan, years } = schedule;

  // Inheritances use their own random stream so that adding or removing one
  // leaves every trial's market path unchanged
  const inheritanceRng = new XorShift128(MONTE_CARLO_SEED + 1);
  const inheritanceShares = new Float64Array(plan.inheritances.length);

  const result = runMonteCarloSimulation(
    {
      numTrials: plan.assumptions.monteCarloTrials || 10000,
      numYears: years.length,
      seed: MONTE_CARLO_SEED,
      market: {
        stockReturn: getNominalReturn(plan),
        stockVolatility: volatility.stock,
        bondReturn: getBondReturn(plan),
        bondVolatility: volatility.bond,
        correlation: STOCK_BOND_CORRELATION,
      },
    },
    (market, portfolioByYear) => {
      for (let i = 0; i < inheritanceShares.length; i++) {
        inheritanceShares[i] = inheritanceRng.next() < plan.inheritances[i].probability ? 1 : 0;
      }
      return simulatePlan(schedule, market, inheritanceShares, { portfolioByYear });
    },
  );

  // Map 0-based year indexes to calendar years so chart lookups by
  // YearProjection.year line up
  const startYear = years[0].year;
  return {
    successRate: result.successRate,
    percentilePortfolios: result.percentilesByYear.map((p) => ({
      year: startYear + p.year,
      p10: Math.round(p.p10),
      p25: Math.round(p.p25),
      p50: Math.round(p.p50),
      p75: Math.round(p.p75),
      p90: Math.round(p.p90),
    })),
    failureYearDistribution: result.failureYearDistribution.map((f) => ({
      year: startYear + f.year,
      count: f.count,
    })),
  };
}

export function runFullSimulation(plan: FirePlan): SimulationResult {
  const schedule = buildSchedule(plan);
  const { years } = schedule;

  if (years.length === 0) {
    return {
      projections: [],
      successRate: 0,
      fireAge: null,
      fireYear: null,
      medianEndingPortfolio: 0,
      worstCaseEndingPortfolio: 0,
      percentile10Portfolio: 0,
      percentile25Portfolio: 0,
      percentile75Portfolio: 0,
      percentile90Portfolio: 0,
    };
  }

  // 1. Fixed projection: the same expected return every year
  const projections: YearProjection[] = [];
  const firstShortfallYear = simulatePlan(
    schedule,
    {
      stock: years.map(() => getNominalReturn(plan)),
      bond: years.map(() => getBondReturn(plan)),
    },
    plan.inheritances.map((inh) => inh.probability),
    { rows: projections },
  );

  // 2. Monte Carlo, only if the method calls for it
  const monteCarloResults =
    plan.assumptions.simulationMethod === 'monteCarlo' ? runPlanMonteCarlo(schedule) : undefined;

  // Without Monte Carlo, success is binary and every percentile is the fixed path
  const fixedEnding = projections[projections.length - 1].portfolioEnd;
  const ending = monteCarloResults?.percentilePortfolios.at(-1) ?? {
    p10: fixedEnding,
    p25: fixedEnding,
    p50: fixedEnding,
    p75: fixedEnding,
    p90: fixedEnding,
  };

  // Find FI age
  const fiProjection = projections.find((p) => p.isFinanciallyIndependent);

  return {
    projections,
    successRate: monteCarloResults?.successRate ?? (firstShortfallYear === null ? 1 : 0),
    fireAge: fiProjection?.age ?? null,
    fireYear: fiProjection?.year ?? null,
    medianEndingPortfolio: ending.p50,
    worstCaseEndingPortfolio: ending.p10, // worst case is the 10th percentile
    percentile10Portfolio: ending.p10,
    percentile25Portfolio: ending.p25,
    percentile75Portfolio: ending.p75,
    percentile90Portfolio: ending.p90,
    monteCarloResults,
  };
}
