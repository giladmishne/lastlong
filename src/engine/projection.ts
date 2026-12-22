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
} from './types';

import { estimateYearlyTax } from './tax-engine';
import type { YearlyTaxInput } from './tax-engine';
import { estimateSSBenefit } from './social-security';
import { projectedHealthcareCost } from './healthcare';
import { calculateRMD, getRMDStartAge } from './rmd';
import type { MarketPath } from './monte-carlo';
import { XorShift128, runMonteCarloSimulation } from './monte-carlo';
import { COLLEGE_COSTS } from '@/data/college-costs';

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
const COLLEGE_529_RETURN = 0.06;

const MONTE_CARLO_SEED = 42;

/** A stress event raises inflation for its own duration, up to this many years. */
const MAX_INFLATION_SPIKE_YEARS = 5;

/** Yearly shortfalls up to this many dollars are rounding, not failures. */
const SHORTFALL_TOLERANCE = 1;

// ---------------------------------------------------------------------------
// Helper: Inflation Adjustment
//
// Only for expense categories with a custom inflation-rate override. All
// general-inflation amounts use the cumulative, stress-aware price index
// built year-by-year in the main loop.
// ---------------------------------------------------------------------------

function inflationAdjust(baseAmount: number, inflationRate: number, years: number): number {
  return baseAmount * Math.pow(1 + inflationRate, years);
}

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
// Helper: Child Education Costs for a Given Year
// ---------------------------------------------------------------------------

function calculateChildEducationCosts(
  children: Child[],
  yearsFromStart: number,
  priceIndex: number,
): { educationCost: number; childrenInCollege: string[] } {
  let educationCost = 0;
  const childrenInCollege: string[] = [];

  for (const child of children) {
    const childAge = child.age + yearsFromStart;
    const collegeStartAge = 18;
    const collegeDuration = 4;

    if (child.collegeType === 'none') continue;

    // Is this child in college?
    if (childAge >= collegeStartAge && childAge < collegeStartAge + collegeDuration) {
      childrenInCollege.push(child.name);
      const baseCost = COLLEGE_COSTS[child.collegeType].total;
      educationCost += baseCost * priceIndex;
    }
  }

  return { educationCost, childrenInCollege };
}

// ---------------------------------------------------------------------------
// Helper: Child Post-College Support Costs
// ---------------------------------------------------------------------------

function calculateChildSupportCosts(
  children: Child[],
  yearsFromStart: number,
  priceIndex: number,
): { supportCost: number; events: string[] } {
  let supportCost = 0;
  const events: string[] = [];

  for (const child of children) {
    const childAge = child.age + yearsFromStart;

    if (childAge < child.supportStartAge || childAge > child.supportEndAge) continue;

    // Rent subsidy: spread over support period
    const supportYears = child.supportEndAge - child.supportStartAge + 1;
    if (supportYears > 0 && child.rentSubsidy > 0) {
      const annualRentSubsidy = child.rentSubsidy / supportYears;
      supportCost += annualRentSubsidy * priceIndex;
    }

    // One-time events at specific child ages
    if (childAge === child.supportStartAge) {
      // Grad school help (one-time at support start)
      if (child.gradSchoolHelp > 0) {
        const amount = child.gradSchoolHelp * priceIndex;
        supportCost += amount;
        events.push(`${child.name}: grad school help $${Math.round(amount).toLocaleString()}`);
      }
    }

    if (childAge === child.supportStartAge + 1) {
      // Car help (one year after support start)
      if (child.carHelp > 0) {
        const amount = child.carHelp * priceIndex;
        supportCost += amount;
        events.push(`${child.name}: car help $${Math.round(amount).toLocaleString()}`);
      }
    }

    if (childAge === 28) {
      // Wedding help (approximate typical age)
      if (child.weddingHelp > 0) {
        const amount = child.weddingHelp * priceIndex;
        supportCost += amount;
        events.push(`${child.name}: wedding help $${Math.round(amount).toLocaleString()}`);
      }
    }

    if (childAge === child.supportEndAge) {
      // Down payment help at end of support period
      if (child.downPaymentHelp > 0) {
        const amount = child.downPaymentHelp * priceIndex;
        supportCost += amount;
        events.push(`${child.name}: down payment help $${Math.round(amount).toLocaleString()}`);
      }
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
    events.push(`${expense.name}: $${Math.round(amount).toLocaleString()}`);
  }

  return { total, events };
}

// ---------------------------------------------------------------------------
// Helper: Inheritance for a Given Year
// ---------------------------------------------------------------------------

function calculateInheritance(
  inheritances: Inheritance[],
  age: number,
  receivedShares: ArrayLike<number>,
): {
  amount: number;
  taxableAccountAmount: number;
  retirementAccountAmount: number;
  taxableAmount: number;
} {
  let taxableAccountAmount = 0;
  let retirementAccountAmount = 0;
  let taxableAmount = 0;

  for (let i = 0; i < inheritances.length; i++) {
    const inh = inheritances[i];
    if (inh.expectedAge !== age) continue;

    const received = inh.amount * receivedShares[i];
    if (inh.isRetirementAccount) {
      retirementAccountAmount += received;
    } else {
      taxableAccountAmount += received;
      if (inh.taxable) taxableAmount += received;
    }
  }

  return {
    amount: taxableAccountAmount + retirementAccountAmount,
    taxableAccountAmount,
    retirementAccountAmount,
    taxableAmount,
  };
}

// Event-log lines for the fixed projection, which counts the expected value
function getInheritanceEvents(inheritances: Inheritance[], age: number): string[] {
  return inheritances
    .filter((inh) => inh.expectedAge === age)
    .map(
      (inh) =>
        `Inheritance: ${inh.description} ($${Math.round(inh.amount * inh.probability).toLocaleString()}` +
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
): { total: number; events: string[] } {
  const { housing } = plan;
  const events: string[] = [];

  if (!housing.ownsHome) return { total: 0, events };

  // Check for downsizing. A move dated before today is already part of the
  // entered home value.
  const hasDownsized =
    housing.planToDownsize &&
    housing.downsizeAge >= plan.personal.age &&
    age >= housing.downsizeAge;

  if (housing.planToDownsize && age === housing.downsizeAge) {
    events.push(
      `Downsized home (net proceeds: $${Math.round(housing.downsizeProceedsNet).toLocaleString()})`,
    );
  }

  const homeValue = hasDownsized ? housing.downsizeHomeValue : housing.homeValue;

  // Property tax (grows with home value, approximated by inflation)
  const propertyTax = homeValue * housing.propertyTaxRate * priceIndex;

  // Insurance
  const insurance = housing.homeInsurance * priceIndex;

  // Maintenance
  const maintenance = housing.maintenanceAnnual * priceIndex;

  // Mortgage (fixed payment, not inflation-adjusted)
  const mortgagePaidOff = yearsFromStart >= housing.mortgageYearsLeft;
  const mortgage = mortgagePaidOff ? 0 : housing.monthlyMortgagePayment * 12;

  if (
    housing.monthlyMortgagePayment > 0 &&
    housing.mortgageYearsLeft > 0 &&
    yearsFromStart === housing.mortgageYearsLeft
  ) {
    events.push('Mortgage paid off');
  }

  const total = propertyTax + insurance + maintenance + mortgage;

  return { total, events };
}

// ---------------------------------------------------------------------------
// Helper: Determine Withdrawal Amounts
//
// Strategy: Cash -> Taxable -> HSA (65+) -> Traditional -> Roth
// Respects RMD requirements (forced from traditional first).
// Tracks the 10% early-withdrawal penalty (before age 59½) on traditional
// distributions and on Roth earnings beyond the contribution basis.
// ---------------------------------------------------------------------------

interface WithdrawalResult {
  taxableWithdrawal: number;
  traditionalWithdrawal: number;
  rothWithdrawal: number;
  hsaWithdrawal: number;
  cashWithdrawal: number;
  ltcg: number;
  ordinaryFromWithdrawal: number;
  rothBasisUsed: number;
  earlyWithdrawalPenalty: number;
}

function calculateWithdrawals(
  amountNeeded: number,
  taxableBalance: number,
  taxableCostBasisPercent: number,
  traditionalBalance: number,
  rothBalance: number,
  rothBasis: number,
  hsaBalance: number,
  cashBalance: number,
  rmdAmount: number,
  age: number,
): WithdrawalResult {
  const result: WithdrawalResult = {
    taxableWithdrawal: 0,
    traditionalWithdrawal: 0,
    rothWithdrawal: 0,
    hsaWithdrawal: 0,
    cashWithdrawal: 0,
    ltcg: 0,
    ordinaryFromWithdrawal: 0,
    rothBasisUsed: 0,
    earlyWithdrawalPenalty: 0,
  };

  // Ages are modeled as integers, so age 59 is still "before 59½"
  const isEarly = age < 59.5;

  // First, honor RMD (forced distribution from traditional; RMDs only start
  // at 73+, so never subject to the early-withdrawal penalty)
  if (rmdAmount > 0) {
    const actualRMD = Math.min(rmdAmount, traditionalBalance);
    result.traditionalWithdrawal = actualRMD;
    result.ordinaryFromWithdrawal = actualRMD;
  }

  // Reduce amount needed by RMD already taken
  let remaining = Math.max(amountNeeded - result.traditionalWithdrawal, 0);

  if (remaining <= 0) return result;

  // 1. Draw from cash first (no tax impact)
  if (cashBalance > 0 && remaining > 0) {
    const fromCash = Math.min(remaining, cashBalance);
    result.cashWithdrawal = fromCash;
    remaining -= fromCash;
  }

  // 2. Draw from taxable brokerage (only gains portion taxed as LTCG)
  if (taxableBalance > 0 && remaining > 0) {
    const fromTaxable = Math.min(remaining, taxableBalance);
    result.taxableWithdrawal = fromTaxable;

    // Capital gains = withdrawal * (1 - costBasisPercent)
    const gainsPercent = Math.max(1 - taxableCostBasisPercent, 0);
    result.ltcg = fromTaxable * gainsPercent;

    remaining -= fromTaxable;
  }

  // 3. Draw from HSA (tax-free for medical; after 65, any purpose taxed as ordinary)
  if (hsaBalance > 0 && remaining > 0 && age >= 65) {
    const fromHSA = Math.min(remaining, hsaBalance);
    result.hsaWithdrawal = fromHSA;
    result.ordinaryFromWithdrawal += fromHSA;
    remaining -= fromHSA;
  }

  // 4. Draw from traditional (taxed as ordinary income; 10% penalty before 59½)
  const remainingTraditional = traditionalBalance - result.traditionalWithdrawal;
  if (remainingTraditional > 0 && remaining > 0) {
    const fromTraditional = Math.min(remaining, remainingTraditional);
    result.traditionalWithdrawal += fromTraditional;
    result.ordinaryFromWithdrawal += fromTraditional;
    if (isEarly) {
      result.earlyWithdrawalPenalty += fromTraditional * 0.1;
    }
    remaining -= fromTraditional;
  }

  // 5. Draw from Roth (last resort to preserve tax-free growth). Contribution
  // basis comes out first and is tax/penalty-free at any age; earnings beyond
  // basis before 59½ incur the 10% penalty.
  if (rothBalance > 0 && remaining > 0) {
    const fromRoth = Math.min(remaining, rothBalance);
    result.rothWithdrawal = fromRoth;
    result.rothBasisUsed = Math.min(fromRoth, rothBasis);
    if (isEarly) {
      result.earlyWithdrawalPenalty += (fromRoth - result.rothBasisUsed) * 0.1;
    }
    remaining -= fromRoth;
  }

  return result;
}

function totalWithdrawn(w: WithdrawalResult): number {
  return (
    w.taxableWithdrawal +
    w.traditionalWithdrawal +
    w.rothWithdrawal +
    w.hsaWithdrawal +
    w.cashWithdrawal
  );
}

// ---------------------------------------------------------------------------
// Compute Earned Income for a Year
// ---------------------------------------------------------------------------

function getEarnedIncome(
  plan: FirePlan,
  age: number,
  yearsFromStart: number,
  primaryRetired: boolean,
  activeStressEvents: StressEvent[],
  primaryAlive: boolean,
  spouseAlive: boolean,
): { primary: number; spouse: number; events: string[] } {
  const events: string[] = [];

  // Spouse income stops at the spouse's independently configured retirement age.
  let spouse = 0;
  if (spouseAlive && plan.personal.spouseAge != null && plan.income.spouseEarnedIncome > 0) {
    const spouseAge = plan.personal.spouseAge + yearsFromStart;
    const spouseRetired =
      spouseAge >= (plan.income.spouseRetirementAge ?? plan.assumptions.targetRetirementAge);
    if (!spouseRetired) {
      spouse =
        plan.income.spouseEarnedIncome *
        Math.pow(1 + plan.income.spouseAnnualRaisePercent, yearsFromStart);
    }
  }

  if (primaryRetired || !primaryAlive) {
    return { primary: 0, spouse, events };
  }

  // Check for planned income changes
  let baseIncome = plan.income.earnedIncome;
  let incomeChangeAge: number | null = null; // track when income last changed
  // Changes dated before today are already part of the entered income
  const sortedChanges = plan.income.incomeChanges
    .filter((change) => change.age >= plan.personal.age)
    .sort((a, b) => a.age - b.age);
  for (const change of sortedChanges) {
    if (age >= change.age) {
      baseIncome = change.newIncome;
      incomeChangeAge = change.age;
      if (age === change.age) {
        events.push(
          `Income changed: ${change.description} ($${Math.round(change.newIncome).toLocaleString()}/yr)`,
        );
      }
    }
  }

  // Apply annual raises (decimal fraction, e.g. 0.03 = 3%) compounding from
  // the age the income last changed, not from the start of the simulation
  // (Bug fix: prevents e.g. (1.03)^12 being applied immediately when
  // switching to a new base income at age 57).
  const raiseYears = incomeChangeAge != null
    ? age - incomeChangeAge
    : yearsFromStart;
  let primary = baseIncome * Math.pow(1 + plan.income.annualRaisePercent, raiseYears);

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
// Calculate Living Expenses for a Year
// ---------------------------------------------------------------------------

function calculateLivingExpenses(
  plan: FirePlan,
  yearsFromStart: number,
  isRetired: boolean,
  priceIndex: number,
): number {
  const { expenses } = plan;

  // Category-by-category: categories with an explicit inflation override keep
  // their own compounding; everything else tracks the stress-aware price index
  let total = 0;
  for (const category of expenses.categories) {
    // Skip healthcare category -- calculated separately
    if (
      category.name.toLowerCase().includes('healthcare') ||
      category.name.toLowerCase().includes('health care')
    ) {
      continue;
    }
    total +=
      category.inflationRate != null
        ? inflationAdjust(category.annual, category.inflationRate, yearsFromStart)
        : category.annual * priceIndex;
  }

  // Apply retirement spending adjustment
  if (isRetired) {
    if (expenses.retirementSpendingOverride != null) {
      total = expenses.retirementSpendingOverride * priceIndex;
    } else {
      total *= expenses.retirementSpendingPercent / 100;
    }
  }

  return total;
}

// ---------------------------------------------------------------------------
// Social Security Income for a Year
//
// Benefits are estimated in TODAY'S dollars, so each year's benefit is the
// today's-dollar amount times the cumulative price index from simulation
// start (this subsumes post-claim COLA at general inflation). Survivor rule
// (D4): after one spouse dies, the survivor keeps the larger of the two
// benefits.
// ---------------------------------------------------------------------------

function getSocialSecurityIncome(
  plan: FirePlan,
  age: number,
  yearsFromStart: number,
  priceIndex: number,
  primaryAlive: boolean,
  spouseAlive: boolean,
): { primary: number; spouse: number; events: string[] } {
  const events: string[] = [];
  const currentYear = new Date().getFullYear();

  // Each person's own entitlement this year (nominal), computed even for a
  // deceased spouse so the survivor benefit below can use it
  let primaryEntitled = 0;
  const ssClaimingAge = plan.income.socialSecurityAge;
  if (age >= ssClaimingAge) {
    const birthYear = currentYear - plan.personal.age;
    const annualTodayDollars =
      plan.income.estimatedSSBenefit != null
        ? // Manual estimate is explicitly the monthly benefit at claiming age.
          plan.income.estimatedSSBenefit * 12
        : // Auto-calculate from earnings
          estimateSSBenefit(plan.income.earnedIncome, ssClaimingAge, birthYear);
    primaryEntitled = annualTodayDollars * priceIndex;
  }

  let spouseEntitled = 0;
  const spouseAgeThisYear =
    plan.personal.spouseAge != null ? plan.personal.spouseAge + yearsFromStart : null;
  const spouseClaimAge =
    plan.income.spouseSocialSecurityAge ?? (spouseAgeThisYear != null ? 67 : null);
  if (spouseAgeThisYear != null && spouseClaimAge != null && spouseAgeThisYear >= spouseClaimAge) {
    const spouseBirthYear = currentYear - plan.personal.spouseAge!;
    let annualTodayDollars = 0;
    if (plan.income.spouseSSBenefit != null) {
      annualTodayDollars = plan.income.spouseSSBenefit * 12;
    } else if (plan.income.spouseEarnedIncome > 0) {
      annualTodayDollars = estimateSSBenefit(
        plan.income.spouseEarnedIncome,
        spouseClaimAge,
        spouseBirthYear,
      );
    }
    spouseEntitled = annualTodayDollars * priceIndex;
  }

  // Apply Social Security reduction (e.g., expected future benefit cuts)
  const ssReduction = plan.assumptions.socialSecurityReduction ?? 0;
  if (ssReduction > 0) {
    primaryEntitled *= 1 - ssReduction;
    spouseEntitled *= 1 - ssReduction;
  }

  // Survivor benefit: deceased's benefit stops; survivor keeps max(own, deceased's)
  let primary = primaryAlive ? primaryEntitled : 0;
  let spouse = spouseAlive ? spouseEntitled : 0;
  if (!primaryAlive && spouseAlive) {
    spouse = Math.max(spouseEntitled, primaryEntitled);
  } else if (!spouseAlive && primaryAlive && spouseAgeThisYear != null) {
    primary = Math.max(primaryEntitled, spouseEntitled);
  }

  if (primaryAlive && age === ssClaimingAge) {
    events.push(
      `Started Social Security at age ${ssClaimingAge} ($${Math.round(primary).toLocaleString()}/yr)`,
    );
  }
  if (spouseAlive && spouseAgeThisYear != null && spouseAgeThisYear === spouseClaimAge) {
    events.push(`Spouse started Social Security at age ${spouseClaimAge}`);
  }

  return { primary, spouse, events };
}

// ---------------------------------------------------------------------------
// SCHEDULE: everything about a year that does not depend on markets
// ---------------------------------------------------------------------------

interface PlanYear {
  year: number;
  age: number;
  spouseAge: number | null;
  isRetired: boolean;
  /** Event-log lines that do not depend on the market path. */
  events: string[];
  filingStatus: FirePlan['personal']['filingStatus'];
  /** The (surviving) head of household and the living spouse, for taxes and healthcare. */
  headAge: number;
  livingSpouseAge: number | null;
  /** People on the household's health coverage: living adults and children under 26. */
  householdSize: number;
  priceIndex: number; // cumulative, 1 = today
  healthcarePriceIndex: number;
  // Income
  income: { primary: number; spouse: number };
  ss: { primary: number; spouse: number };
  pensionIncome: number;
  nonPortfolioIncome: number;
  // Expenses
  /** Living expenses before any withdrawal strategy adjusts them. */
  baselineLiving: number;
  housing: number;
  educationCost: number;
  childSupport: number;
  oneOffs: number;
  stressEventCosts: number;
  // Savings
  downsizeProceeds: number;
  planned529: number;
  // Taxes before portfolio withdrawals and lump sums
  taxInput: YearlyTaxInput;
  baseTax: number;
  // Markets
  stockAllocation: number;
  stockShock: StockShock;
  vpwFactor: number;
}

interface PlanSchedule {
  plan: FirePlan;
  birthYear: number;
  years: PlanYear[];
}

export function buildSchedule(plan: FirePlan): PlanSchedule {
  const { assumptions, housing } = plan;
  const years: PlanYear[] = [];
  const currentYear = new Date().getFullYear();
  const startAge = plan.personal.age;
  // D4: run until the LAST survivor's life expectancy, mapping the spouse's
  // life expectancy onto the primary's age axis
  const endAge = Math.max(
    plan.personal.lifeExpectancy,
    plan.personal.spouseAge != null && plan.personal.spouseLifeExpectancy != null
      ? startAge + (plan.personal.spouseLifeExpectancy - plan.personal.spouseAge)
      : 0,
  );

  // D3: cumulative price indexes (1.0 = today), built year-by-year in the loop
  let priceIndex = 1;
  let healthcarePriceIndex = 1;
  const expectedRealReturn = getExpectedRealReturn(plan);
  const collegeNoted = new Set<string>();

  for (let yearIdx = 0; yearIdx <= endAge - startAge; yearIdx++) {
    const age = startAge + yearIdx;
    const spouseAge =
      plan.personal.spouseAge != null ? plan.personal.spouseAge + yearIdx : null;

    // D4: each spouse dies deterministically at their own life expectancy;
    // effects (income/SS/pension stop, single filing, single healthcare)
    // apply from the year AFTER the death year
    const primaryAlive = age <= plan.personal.lifeExpectancy;
    const spouseAlive =
      spouseAge != null &&
      (plan.personal.spouseLifeExpectancy == null ||
        spouseAge <= plan.personal.spouseLifeExpectancy);

    const events: string[] = [];
    const primaryRetired = age >= assumptions.targetRetirementAge;
    const spouseRetirementAge =
      plan.income.spouseRetirementAge ?? assumptions.targetRetirementAge;
    const spouseRetired = !spouseAlive || spouseAge == null || spouseAge >= spouseRetirementAge;
    const isRetired = primaryRetired && spouseRetired;

    if (age === assumptions.targetRetirementAge) {
      events.push(`Primary retired at age ${age}`);
    }
    if (spouseAlive && spouseAge === spouseRetirementAge) {
      events.push(`Spouse retired at age ${spouseAge}`);
    }

    if (age === plan.personal.lifeExpectancy && age < endAge) {
      events.push('Primary passes (life expectancy)');
    }
    if (
      spouseAge != null &&
      spouseAge === plan.personal.spouseLifeExpectancy &&
      age < endAge
    ) {
      events.push('Spouse passes (life expectancy)');
    }

    // After a death the survivor files as single
    const filingStatus =
      spouseAge != null && (!primaryAlive || !spouseAlive)
        ? 'single'
        : plan.personal.filingStatus;

    const headAge = primaryAlive ? age : (spouseAge ?? age);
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

    // D3: advance the cumulative price indexes by last year's inflation, so a
    // spike raises prices from the year after it starts. Stress events add to both
    // rates; prices are kept from falling by half or more in one year.
    if (yearIdx > 0) {
      const spike = getInflationSpike(getActiveStressEvents(plan, age - 1), age - 1);
      priceIndex *= Math.max(1 + assumptions.inflationRate + spike, 0.5);
      healthcarePriceIndex *= Math.max(1 + assumptions.healthcareInflationRate + spike, 0.5);
    }

    // ── INCOME ────────────────────────────────────────────────────────────

    const income = getEarnedIncome(
      plan,
      age,
      yearIdx,
      primaryRetired,
      activeStressEvents,
      primaryAlive,
      spouseAlive,
    );
    events.push(...income.events);

    const ss = getSocialSecurityIncome(
      plan,
      age,
      yearIdx,
      priceIndex,
      primaryAlive,
      spouseAlive,
    );
    events.push(...ss.events);

    // Pension (primary's; stops at death). Entered in today's dollars and
    // treated as COLA'd — the prior engine applied COLA from the start age —
    // so it tracks the cumulative price index throughout.
    let pensionIncome = 0;
    if (primaryAlive && plan.income.pension > 0 && age >= plan.income.pensionStartAge) {
      pensionIncome = plan.income.pension * priceIndex;
      if (age === plan.income.pensionStartAge) {
        events.push(
          `Pension started ($${Math.round(pensionIncome).toLocaleString()}/yr)`,
        );
      }
    }

    // ── EXPENSES ──────────────────────────────────────────────────────────

    const housingResult = calculateHousingCosts(plan, age, yearIdx, priceIndex);
    events.push(...housingResult.events);

    const education = calculateChildEducationCosts(plan.children, yearIdx, priceIndex);
    for (const childName of education.childrenInCollege) {
      if (!collegeNoted.has(childName)) {
        collegeNoted.add(childName);
        events.push(`${childName} in college`);
      }
    }

    // Child post-college support
    const childSupport = calculateChildSupportCosts(plan.children, yearIdx, priceIndex);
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

    // D10: 529 contributions while working and children are pre-college.
    // Simple model: $5,000/yr per child with a 529
    const anyChildPreCollege = plan.children.some((c) => c.age + yearIdx < 22);
    const planned529 =
      !isRetired && anyChildPreCollege
        ? plan.children.filter((c) => c.balance529 > 0).length * 5000
        : 0;

    // ── TAXES BEFORE WITHDRAWALS ──────────────────────────────────────────

    // Pre-tax contributions (traditional 401k + HSA) reduce ordinary taxable
    // income. One-step approximation: taxes use the PLANNED amounts, while
    // the actual contributions remain capped by after-tax cash flow.
    const plannedPreTaxContributions = isRetired
      ? 0
      : plan.assets.annual401kContribution + plan.assets.annualHSAContribution;

    // Survivor-aware filing status and ages
    const taxInput: YearlyTaxInput = {
      wages: income.primary,
      spouseWages: income.spouse,
      wagesAreSelfEmployment: plan.income.earnedIncomeIsSelfEmployment,
      spouseWagesAreSelfEmployment: plan.income.spouseEarnedIncomeIsSelfEmployment,
      otherOrdinaryIncome: pensionIncome,
      traditionalWithdrawal: 0,
      socialSecurity: ss.primary + ss.spouse,
      ltcg: 0,
      preTaxContributions: plannedPreTaxContributions,
      filingStatus,
      stateEffectiveRate: plan.personal.stateEffectiveTaxRate,
      age: headAge,
      spouseAge: livingSpouseAge,
      priceLevel: priceIndex,
    };

    years.push({
      year: currentYear + yearIdx,
      age,
      spouseAge,
      isRetired,
      events,
      filingStatus,
      headAge,
      livingSpouseAge,
      householdSize:
        Math.max((primaryAlive ? 1 : 0) + (spouseAlive ? 1 : 0), 1) +
        plan.children.filter((c) => c.age + yearIdx < 26).length,
      priceIndex,
      healthcarePriceIndex,
      income,
      ss,
      pensionIncome,
      nonPortfolioIncome:
        income.primary + income.spouse + ss.primary + ss.spouse + pensionIncome,
      baselineLiving: calculateLivingExpenses(plan, yearIdx, isRetired, priceIndex),
      housing: housingResult.total,
      educationCost: education.educationCost,
      childSupport: childSupport.supportCost,
      oneOffs: oneOffs.total,
      stressEventCosts,
      downsizeProceeds:
        housing.planToDownsize && age === housing.downsizeAge ? housing.downsizeProceedsNet : 0,
      planned529,
      taxInput,
      baseTax: estimateYearlyTax(taxInput).total,
      stockAllocation: getStockAllocation(
        plan,
        isRetired ? age - assumptions.targetRetirementAge : 0,
      ),
      stockShock: getStockShock(plan, age),
      vpwFactor: vpwFactor(endAge - age + 1, expectedRealReturn),
    });
  }

  return { plan, birthYear: currentYear - startAge, years };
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
  { plan, birthYear, years }: PlanSchedule,
  market: MarketPath,
  inheritanceShares: ArrayLike<number>,
  output: { portfolioByYear?: Float64Array; rows?: YearProjection[] },
): number | null {
  const { portfolioByYear, rows } = output;
  let firstShortfallYear: number | null = null;

  // Mutable account balances
  let taxableBalance = plan.assets.taxableBrokerage;
  let taxableCostBasisPercent = plan.assets.taxableCostBasisPercent;
  let traditionalBalance = plan.assets.traditional401k + plan.assets.traditionalIRA;
  let rothBalance = plan.assets.rothIRA;
  let hsaBalance = plan.assets.hsa;
  let cashBalance = plan.assets.cashSavings;
  let balance529Total = plan.children.reduce((sum, c) => sum + c.balance529, 0);

  // Running Roth contribution basis (withdrawable tax/penalty-free at any age)
  let rothBasis = Math.min(plan.assets.rothContributions, rothBalance);

  // Add new money to the taxable account at 100% cost basis, blending it into
  // the account's cost-basis percentage (used for inheritances, downsize
  // proceeds, taxable contributions, and surplus redeposits)
  const addToTaxableWithBasis = (amount: number) => {
    if (amount <= 0) return;
    const oldBasis = taxableBalance * taxableCostBasisPercent;
    taxableBalance += amount;
    taxableCostBasisPercent = (oldBasis + amount) / taxableBalance;
  };

  // Crash losses still to be regained, per stress event, as a share of the
  // invested balance. Selling gives up its part, and money invested after the
  // crash has none, so a crash can only ever leave a portfolio smaller.
  const openLosses = plan.stressEvents.map(() => 0);

  // D5: healthcare (ACA/IRMAA) income basis = PRIOR simulation year's income,
  // which is closer to IRMAA's actual 2-year MAGI lookback. Year 0 uses
  // current earned income.
  let priorYearHealthcareIncome: number | null = null;

  // D1: guardrails state. The discretionary spending level is kept in REAL
  // (today's-dollar) terms — multiplying by the price index inflation-adjusts it.
  let guardrailsDiscretionaryReal: number | null = null;
  let guardrailsInitialRate = 0;

  // One-time event-log flags
  let fireAchieved = false;
  let earlyPenaltyNoted = false;

  for (let yearIdx = 0; yearIdx < years.length; yearIdx++) {
    const y = years[yearIdx];
    const { age, isRetired, priceIndex } = y;

    // Portfolio start of year
    const investedStart = taxableBalance + traditionalBalance + rothBalance + hsaBalance;
    const portfolioStart = investedStart + cashBalance;

    // ── LUMP SUMS ─────────────────────────────────────────────────────────

    // Balance additions, not spendable income (which would double-count them).
    // Inherited retirement assets retain tax deferral.
    const inheritance = calculateInheritance(plan.inheritances, age, inheritanceShares);
    addToTaxableWithBasis(y.downsizeProceeds + inheritance.taxableAccountAmount);
    traditionalBalance += inheritance.retirementAccountAmount;

    const rmd = calculateRMD(age, traditionalBalance, birthYear);

    // ── EXPENSES ──────────────────────────────────────────────────────────

    // Healthcare (household-level: covers the living adults with a single ACA
    // income cap; Medicare for anyone 65+). Income basis is the PRIOR year's
    // earned + pension + taxable SS + traditional withdrawals + realized LTCG
    // (Roth conversions would count too, but the engine doesn't model them).
    const healthcare = projectedHealthcareCost(
      y.headAge,
      y.livingSpouseAge,
      priorYearHealthcareIncome ?? y.income.primary + y.income.spouse,
      y.householdSize,
      y.filingStatus,
      y.healthcarePriceIndex,
      priceIndex,
    );

    // Pay education from 529 first
    const withdrawal529 = Math.min(balance529Total, y.educationCost);
    balance529Total -= withdrawal529;
    const educationFromPocket = y.educationCost - withdrawal529;

    // Fixed needs that recur every year, and those that come and go
    const recurringNeeds = y.housing + healthcare;
    const temporaryNeeds =
      educationFromPocket + y.childSupport + y.oneOffs + y.stressEventCosts;

    // ── WITHDRAWAL AND TAX HELPERS ────────────────────────────────────────

    // Balances stay unchanged until the withdrawal is final
    const sizeWithdrawals = (need: number) =>
      calculateWithdrawals(
        need, // RMD is still taken even when 0
        taxableBalance,
        taxableCostBasisPercent,
        traditionalBalance,
        rothBalance,
        rothBasis,
        hsaBalance,
        cashBalance,
        rmd,
        age,
      );

    const taxInput = { ...y.taxInput };
    const fullTaxOn = (w: WithdrawalResult) => {
      taxInput.traditionalWithdrawal = w.ordinaryFromWithdrawal;
      taxInput.ltcg = w.ltcg;
      return estimateYearlyTax(taxInput);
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
          // and fixed needs first; living expenses get what is left.
          const draw =
            temporaryNeeds + Math.max(portfolioStart - temporaryNeeds, 0) * y.vpwFactor;
          const w = sizeWithdrawals(draw);
          livingExpenses = Math.max(
            y.nonPortfolioIncome +
              Math.min(totalWithdrawn(w), draw) -
              fullTaxOn(w).total -
              w.earlyWithdrawalPenalty -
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
          // distort the initial rate nor trigger a change. They use the tax
          // before withdrawals, since the final tax depends on the withdrawal
          // being decided here.
          if (guardrailsDiscretionaryReal !== null) {
            livingExpenses = guardrailsDiscretionaryReal * priceIndex;
          }
          const need = Math.max(
            livingExpenses + recurringNeeds + y.baseTax - y.nonPortfolioIncome,
            0,
          );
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

    const totalExpenses = livingExpenses + recurringNeeds + temporaryNeeds;

    // ── WITHDRAWALS (solved together with the tax they cause) ─────────────
    //
    // Withdrawals create taxable income (traditional -> ordinary, taxable ->
    // LTCG) and possibly an early-withdrawal penalty, which raises the amount
    // needed. Find the withdrawal that equals the need it creates. The
    // relationship is close to piecewise linear, so secant steps get there in a
    // few passes; if they have not after 10, plain substitution always
    // converges because each extra dollar withdrawn costs less than a dollar.

    taxInput.otherOrdinaryIncome += inheritance.taxableAmount;
    let need = Math.max(totalExpenses + y.baseTax - y.nonPortfolioIncome, 0);
    let withdrawals = sizeWithdrawals(need);
    let fullTax = fullTaxOn(withdrawals);
    let priorNeed = 0;
    let priorRequired = 0;
    for (let pass = 0; pass < 100; pass++) {
      const required = Math.max(
        totalExpenses +
          fullTax.total +
          withdrawals.earlyWithdrawalPenalty -
          y.nonPortfolioIncome,
        0,
      );
      const gap = required - need;
      if (Math.abs(gap) <= 0.01) break; // converged (within one cent)

      const slope =
        pass > 0 && pass < 10 ? (required - priorRequired) / (need - priorNeed) : 0;
      priorNeed = need;
      priorRequired = required;
      need = Math.max(need + gap / (1 - Math.min(Math.max(slope, 0), 0.9)), 0);
      withdrawals = sizeWithdrawals(need);
      fullTax = fullTaxOn(withdrawals);
    }

    const totalWithdrawals = totalWithdrawn(withdrawals);

    // Total tax bill including the early-withdrawal penalty
    const totalTaxThisYear = fullTax.total + withdrawals.earlyWithdrawalPenalty;

    // ── UPDATE BALANCES ───────────────────────────────────────────────────

    // Apply withdrawals
    taxableBalance -= withdrawals.taxableWithdrawal;
    traditionalBalance -= withdrawals.traditionalWithdrawal;
    rothBalance -= withdrawals.rothWithdrawal;
    hsaBalance -= withdrawals.hsaWithdrawal;
    cashBalance -= withdrawals.cashWithdrawal;

    // Withdrawn Roth contributions consume the running basis
    rothBasis = Math.max(0, rothBasis - withdrawals.rothBasisUsed);

    // ── CASH LEDGER: contributions, 529 funding, surplus redeposit ───────

    // After-tax cash remaining this year
    let availableCash =
      y.nonPortfolioIncome + totalWithdrawals - totalExpenses - totalTaxThisYear;
    const unfundedExpenses = -availableCash > SHORTFALL_TOLERANCE ? -availableCash : 0;
    if (unfundedExpenses > 0 && firstShortfallYear === null) firstShortfallYear = yearIdx;
    availableCash = Math.max(availableCash, 0);

    // Contributions (only while working, capped by available after-tax cash flow)
    let totalContributions = 0;
    if (!isRetired) {
      const planned401k = plan.assets.annual401kContribution;
      const plannedRoth = plan.assets.annualRothContribution;
      const plannedHSA = plan.assets.annualHSAContribution;
      const plannedTaxable = plan.assets.annualTaxableContribution;
      const totalPlanned = planned401k + plannedRoth + plannedHSA + plannedTaxable;

      // Scale contributions proportionally if cash flow can't support them all
      const scale = totalPlanned > 0 ? Math.min(1, availableCash / totalPlanned) : 0;

      traditionalBalance += planned401k * scale;
      rothBalance += plannedRoth * scale;
      rothBasis += plannedRoth * scale;
      hsaBalance += plannedHSA * scale;
      addToTaxableWithBasis(plannedTaxable * scale); // new money enters at 100% basis
      totalContributions = totalPlanned * scale;
      availableCash -= totalContributions;

      // D10: 529 contributions are a real cash outflow, capped by remaining cash
      const contribution529 = Math.min(y.planned529, Math.max(availableCash, 0));
      balance529Total += contribution529;
      availableCash -= contribution529;
    }

    // D6: redeposit any remaining surplus into taxable at 100% cost basis.
    // Captures excess RMDs, working-year surplus beyond planned
    // contributions, and SS/pension income beyond retirement spending.
    if (availableCash > 0) {
      addToTaxableWithBasis(availableCash);
      totalContributions += availableCash;
    }

    // ── INVESTMENT RETURNS ────────────────────────────────────────────────

    // Blended growth factor from the stock/bond allocation
    const stockGrowth = (1 + market.stock[yearIdx]) * y.stockShock.permanentFactor;
    let investedGrowth =
      y.stockAllocation * stockGrowth + (1 - y.stockAllocation) * (1 + market.bond[yearIdx]);

    // Stress events: a drop is an extra loss on the stock share, and a recovery
    // returns part of the losses still open. New money dilutes the open losses.
    const invested = taxableBalance + traditionalBalance + rothBalance + hsaBalance;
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

    // Cost basis stays in dollars, so growth shrinks its share of the account.
    // After losses the share is above 1: later growth is untaxed up to the basis.
    taxableCostBasisPercent = investedGrowth > 0 ? taxableCostBasisPercent / investedGrowth : 1;

    const portfolioBeforeGrowth = invested + cashBalance;
    taxableBalance *= investedGrowth;
    traditionalBalance *= investedGrowth;
    rothBalance *= investedGrowth;
    hsaBalance *= investedGrowth;
    cashBalance *= 1 + CASH_RETURN;
    balance529Total *= 1 + COLLEGE_529_RETURN;

    const portfolioEnd =
      taxableBalance + traditionalBalance + rothBalance + hsaBalance + cashBalance;
    if (portfolioByYear) portfolioByYear[yearIdx] = portfolioEnd;

    // ── BUILD PROJECTION ROW ──────────────────────────────────────────────

    if (rows) {
      const events = [...y.events, ...getInheritanceEvents(plan.inheritances, age)];
      if (rmd > 0 && age === getRMDStartAge(birthYear)) {
        events.push(`RMDs begin at age ${age}`);
      }
      if (withdrawals.earlyWithdrawalPenalty > 0 && !earlyPenaltyNoted) {
        earlyPenaltyNoted = true;
        events.push(
          `Early-withdrawal penalty (10% before age 59½): $${Math.round(withdrawals.earlyWithdrawalPenalty).toLocaleString()}`,
        );
      }

      // FI = portfolio can sustain RECURRING expenses (living + housing +
      // healthcare) at the stated withdrawal rate indefinitely. One-off,
      // college, and child-support spikes are excluded from the FI number.
      // Living expenses are the baseline, because a strategy that spends a
      // share of the portfolio would move the target along with it.
      const annualExpenseNeed =
        y.baselineLiving + recurringNeeds - (y.ss.primary + y.ss.spouse + y.pensionIncome);
      const fiThreshold =
        annualExpenseNeed > 0 ? annualExpenseNeed / plan.assumptions.withdrawalRate : 0;
      const isFinanciallyIndependent = portfolioEnd >= fiThreshold;
      if (isFinanciallyIndependent && !fireAchieved) {
        fireAchieved = true;
        events.push(`Financial Independence achieved at age ${age}`);
      }

      const totalIncomeThisYear = y.nonPortfolioIncome + totalWithdrawals + inheritance.amount;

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
        inheritanceReceived: Math.round(inheritance.amount),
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
        // Taxes (early-withdrawal penalty counts as federal tax)
        federalTax: Math.round(fullTax.federal + withdrawals.earlyWithdrawalPenalty),
        stateTax: Math.round(fullTax.state),
        ficaTax: Math.round(fullTax.fica),
        capitalGainsTax: Math.round(fullTax.capitalGains + fullTax.niit),
        totalTax: Math.round(totalTaxThisYear),
        effectiveTaxRate: fullTax.effectiveRate,
        // Tax detail: income composition
        ordinaryIncome: fullTax.ordinaryIncome,
        longTermCapitalGains: fullTax.longTermCapitalGains,
        taxableSocialSecurity: fullTax.taxableSocialSecurity,
        // Portfolio
        portfolioStart: Math.round(portfolioStart),
        portfolioGrowth: Math.round(portfolioEnd - portfolioBeforeGrowth),
        portfolioWithdrawals: Math.round(-totalWithdrawals),
        portfolioContributions: Math.round(totalContributions),
        lumpSumAdditions: Math.round(y.downsizeProceeds + inheritance.amount),
        portfolioEnd: Math.round(portfolioEnd),
        // Real values
        priceIndex,
        portfolioEndReal: Math.round(portfolioEnd / priceIndex),
        totalExpensesReal: Math.round(totalExpenses / priceIndex),
        totalIncomeReal: Math.round(totalIncomeThisYear / priceIndex),
        // Account balances
        taxableBalance: Math.round(taxableBalance),
        traditionalBalance: Math.round(traditionalBalance),
        rothBalance: Math.round(rothBalance),
        hsaBalance: Math.round(hsaBalance),
        cashBalance: Math.round(cashBalance),
        // Events
        events,
        // Status
        isRetired,
        isFinanciallyIndependent,
      });
    }

    // D5: record this year's MAGI-like income as next year's healthcare basis
    priorYearHealthcareIncome =
      y.income.primary +
      y.income.spouse +
      y.pensionIncome +
      fullTax.taxableSocialSecurity +
      withdrawals.traditionalWithdrawal +
      withdrawals.ltcg;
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
