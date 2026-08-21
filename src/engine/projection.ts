// ============================================================================
// FIRE Projection Engine - Main Orchestrator
//
// Year-by-year deterministic projection + Monte Carlo integration.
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
import { estimateSSBenefit } from './social-security';
import { projectedHealthcareCost } from './healthcare';
import { calculateRMD, getRMDStartAge } from './rmd';
import { runMonteCarloSimulation } from './monte-carlo';
import type { MonteCarloParams } from './monte-carlo';
import { COLLEGE_COSTS } from '@/data/college-costs';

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

/** Configured stock return for a crash/recovery year, or null for a sampled/base return. */
function getStressStockReturnOverride(plan: FirePlan, age: number): number | null {
  let override: number | null = null;
  for (const event of plan.stressEvents) {
    if (!event.enabled || event.marketDropPercent === 0) continue;
    const dropFactor = 1 + event.marketDropPercent / 100;
    if (age === event.startAge) {
      override = event.marketDropPercent / 100;
    } else if (
      event.recoveryYears > 0 &&
      age > event.startAge &&
      age <= event.startAge + event.recoveryYears &&
      dropFactor > 0
    ) {
      const normalReturn = getNominalReturn(plan);
      override =
        Math.pow(
          Math.pow(1 + normalReturn, event.recoveryYears + 1) / dropFactor,
          1 / event.recoveryYears,
        ) - 1;
    }
  }
  return override;
}

// ---------------------------------------------------------------------------
// Helpers: Withdrawal strategy (D1)
// ---------------------------------------------------------------------------

// Expected blended REAL portfolio return (base stock allocation; the glide
// path is ignored for this estimate). Used as the VPW discount rate.
function getExpectedRealReturn(plan: FirePlan): number {
  const bondReturn = plan.assumptions.useConservativeReturns ? 0.03 : 0.04;
  const nominalBlended =
    plan.assumptions.stockAllocation * getNominalReturn(plan) +
    (1 - plan.assumptions.stockAllocation) * bondReturn;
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

function getActiveStressEvents(plan: FirePlan, age: number): StressEvent[] {
  return plan.stressEvents.filter((event) => {
    if (!event.enabled) return false;
    const eventDuration = Math.max(
      event.incomeLossDurationYears,
      event.extraExpenseDurationYears,
      event.recoveryYears,
      1,
    );
    return age >= event.startAge && age < event.startAge + eventDuration;
  });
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
): {
  amount: number;
  taxableAccountAmount: number;
  retirementAccountAmount: number;
  taxableAmount: number;
  events: string[];
} {
  let amount = 0;
  let taxableAccountAmount = 0;
  let retirementAccountAmount = 0;
  let taxableAmount = 0;
  const events: string[] = [];

  for (const inh of inheritances) {
    if (inh.expectedAge !== age) continue;

    // Weight by probability for deterministic projection
    const weightedAmount = inh.amount * inh.probability;
    amount += weightedAmount;
    if (inh.isRetirementAccount) {
      retirementAccountAmount += weightedAmount;
    } else {
      taxableAccountAmount += weightedAmount;
    }
    if (inh.taxable && !inh.isRetirementAccount) {
      taxableAmount += weightedAmount;
    }

    events.push(
      `Inheritance: ${inh.description} ($${Math.round(weightedAmount).toLocaleString()}` +
        (inh.probability < 1
          ? `, ${Math.round(inh.probability * 100)}% probability`
          : '') +
        ')',
    );
  }

  return { amount, taxableAccountAmount, retirementAccountAmount, taxableAmount, events };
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

  // Check for downsizing
  const hasDownsized = housing.planToDownsize && age >= housing.downsizeAge;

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
  const sortedChanges = [...plan.income.incomeChanges].sort((a, b) => a.age - b.age);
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
// MAIN PROJECTION ENGINE
// ---------------------------------------------------------------------------

export function runProjection(plan: FirePlan): YearProjection[] {
  const projections: YearProjection[] = [];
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
  const birthYear = currentYear - startAge;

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
    const oldBalance = taxableBalance;
    taxableBalance += amount;
    if (taxableBalance > 0) {
      const oldBasis = oldBalance * taxableCostBasisPercent;
      taxableCostBasisPercent = (oldBasis + amount) / taxableBalance;
    }
  };

  // D3: cumulative price indexes (1.0 = today), built year-by-year in the loop
  let priceIndex = 1;
  let healthcarePriceIndex = 1;

  // D5: healthcare (ACA/IRMAA) income basis = PRIOR simulation year's income,
  // which is closer to IRMAA's actual 2-year MAGI lookback. Year 0 uses
  // current earned income.
  let priorYearHealthcareIncome: number | null = null;

  // Track FI status
  let fireAchievedAge: number | null = null;

  // D1: withdrawal-strategy state. Guardrails tracks its discretionary
  // spending level in REAL (today's-dollar) terms — multiplying by the price
  // index inflation-adjusts it — plus the initial withdrawal rate set in the
  // first retirement year. VPW discounts at the expected blended real return.
  let guardrailsDiscretionaryReal: number | null = null;
  let guardrailsInitialWR = 0;
  const expectedRealReturn = getExpectedRealReturn(plan);

  // One-time event-log flags
  let earlyPenaltyNoted = false;
  const collegeNoted = new Set<string>();

  for (let yearIdx = 0; yearIdx <= endAge - startAge; yearIdx++) {
    const age = startAge + yearIdx;
    const year = currentYear + yearIdx;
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
    const primaryRetired = age >= plan.assumptions.targetRetirementAge;
    const spouseRetirementAge =
      plan.income.spouseRetirementAge ?? plan.assumptions.targetRetirementAge;
    const spouseRetired = !spouseAlive || spouseAge == null || spouseAge >= spouseRetirementAge;
    const isRetired = primaryRetired && spouseRetired;

    if (age === plan.assumptions.targetRetirementAge) {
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
    const filingStatusThisYear =
      spouseAge != null && (!primaryAlive || !spouseAlive)
        ? 'single'
        : plan.personal.filingStatus;

    // Ages of living household members: the (surviving) head plus the living
    // spouse (or null). Used for taxes (65+ deduction) and healthcare.
    const headAge = primaryAlive ? age : (spouseAge ?? age);
    const livingSpouseAge = primaryAlive && spouseAlive ? spouseAge : null;

    // Portfolio start of year
    const portfolioStart =
      taxableBalance + traditionalBalance + rothBalance + hsaBalance + cashBalance;

    // Get active stress events + event-log lines ("recovery complete" fires
    // one year AFTER the active window, so check all enabled events)
    const activeStressEvents = getActiveStressEvents(plan, age);
    for (const event of plan.stressEvents) {
      if (!event.enabled) continue;
      if (age === event.startAge) {
        events.push(`${event.name} begins`);
      }
      const eventDuration = Math.max(
        event.recoveryYears,
        event.incomeLossDurationYears,
        event.extraExpenseDurationYears,
        1,
      );
      if (age === event.startAge + eventDuration) {
        events.push(`${event.name} recovery complete`);
      }
    }

    // D3: advance the cumulative price indexes. A stress event with a
    // non-zero inflationSpike overrides the year's TOTAL inflation rate for
    // both indexes while active (negative spike = deflation).
    if (yearIdx > 0) {
      let yearInflation = plan.assumptions.inflationRate;
      let yearHealthcareInflation = plan.assumptions.healthcareInflationRate;
      for (const event of activeStressEvents) {
        if (event.inflationSpike !== 0) {
          yearInflation = event.inflationSpike;
          yearHealthcareInflation = event.inflationSpike;
        }
      }
      priceIndex *= 1 + yearInflation;
      healthcarePriceIndex *= 1 + yearHealthcareInflation;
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

    // Baseline discretionary living expenses; in retirement a non-constant
    // withdrawal strategy may replace this below (D1)
    let livingExpenses = calculateLivingExpenses(plan, yearIdx, isRetired, priceIndex);

    const housingResult = calculateHousingCosts(plan, age, yearIdx, priceIndex);
    events.push(...housingResult.events);

    // Healthcare (household-level: covers the living adults with a single ACA
    // income cap; Medicare for anyone 65+). Income basis is the PRIOR year's
    // earned + pension + taxable SS + traditional withdrawals + realized LTCG
    // (Roth conversions would count too, but the engine doesn't model them).
    const householdSize =
      Math.max((primaryAlive ? 1 : 0) + (spouseAlive ? 1 : 0), 1) +
      plan.children.filter((c) => c.age + yearIdx < 26).length;
    const healthcareIncome = priorYearHealthcareIncome ?? income.primary + income.spouse;

    const totalHealthcare = projectedHealthcareCost(
      headAge,
      livingSpouseAge,
      healthcareIncome,
      householdSize,
      filingStatusThisYear,
      healthcarePriceIndex,
      priceIndex,
    );

    // Child education
    const education = calculateChildEducationCosts(plan.children, yearIdx, priceIndex);
    for (const childName of education.childrenInCollege) {
      if (!collegeNoted.has(childName)) {
        collegeNoted.add(childName);
        events.push(`${childName} in college`);
      }
    }

    // Pay education from 529 first
    let educationFromPocket = education.educationCost;
    let withdrawal529 = 0;
    if (balance529Total > 0 && education.educationCost > 0) {
      withdrawal529 = Math.min(balance529Total, education.educationCost);
      balance529Total -= withdrawal529;
      educationFromPocket -= withdrawal529;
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

    // Lump-sum additions to the taxable account (reported for MC cash flows)
    let lumpSumAdditions = 0;

    // Housing downsize proceeds (added to taxable at 100% cost basis)
    if (plan.housing.planToDownsize && age === plan.housing.downsizeAge) {
      addToTaxableWithBasis(plan.housing.downsizeProceedsNet);
      lumpSumAdditions += plan.housing.downsizeProceedsNet;
    }

    // ── INHERITANCE ───────────────────────────────────────────────────────

    // Inheritance is a balance addition, not spendable income (which would
    // double-count it). Inherited retirement assets retain tax deferral.
    const inheritance = calculateInheritance(plan.inheritances, age);
    events.push(...inheritance.events);

    if (inheritance.amount > 0) {
      addToTaxableWithBasis(inheritance.taxableAccountAmount);
      traditionalBalance += inheritance.retirementAccountAmount;
      lumpSumAdditions += inheritance.amount;
    }

    // ── RMD ───────────────────────────────────────────────────────────────

    const rmd = calculateRMD(age, traditionalBalance, birthYear);
    if (rmd > 0 && age === getRMDStartAge(birthYear)) {
      events.push(`RMDs begin at age ${age}`);
    }

    // ── INCOME TOTALS & PRELIMINARY TAX ───────────────────────────────────
    // (computed before expenses are finalized: the withdrawal-strategy
    // adjustment below needs the income and preliminary-tax picture)

    const totalNonPortfolioIncome =
      income.primary + income.spouse + ss.primary + ss.spouse + pensionIncome;

    // Pre-tax contributions (traditional 401k + HSA) reduce ordinary taxable
    // income. One-step approximation: taxes use the PLANNED amounts, while
    // the actual contributions below remain capped by after-tax cash flow.
    const plannedPreTaxContributions = isRetired
      ? 0
      : plan.assets.annual401kContribution + plan.assets.annualHSAContribution;

    // Shared tax inputs for this year (survivor-aware filing status and ages)
    const taxInputBase = {
      wages: income.primary,
      spouseWages: income.spouse,
      wagesAreSelfEmployment: plan.income.earnedIncomeIsSelfEmployment,
      spouseWagesAreSelfEmployment: plan.income.spouseEarnedIncomeIsSelfEmployment,
      socialSecurity: ss.primary + ss.spouse,
      preTaxContributions: plannedPreTaxContributions,
      filingStatus: filingStatusThisYear,
      stateEffectiveRate: plan.personal.stateEffectiveTaxRate,
      age: headAge,
      spouseAge: livingSpouseAge,
      priceLevel: priceIndex,
    };

    // Preliminary tax estimate (on earned income only, before withdrawals)
    const prelimTax = estimateYearlyTax({
      ...taxInputBase,
      otherOrdinaryIncome: 0,
      traditionalWithdrawal: 0,
      ltcg: 0,
    });

    // ── WITHDRAWAL STRATEGY (D1) ──────────────────────────────────────────
    //
    // In retirement, the chosen strategy governs the DISCRETIONARY
    // living-expense bucket (category expenses / spending override) only.
    // Healthcare, housing, child/education costs, one-offs, and taxes stay
    // as modeled. 'constant' keeps the inflation-adjusted baseline above.

    if (isRetired && plan.assumptions.withdrawalStrategy !== 'constant') {
      const nonDiscretionaryExpenses =
        housingResult.total +
        totalHealthcare +
        educationFromPocket +
        childSupport.supportCost +
        oneOffs.total +
        stressEventCosts;

      switch (plan.assumptions.withdrawalStrategy) {
        case 'percentOfPortfolio':
          // Fixed fraction of the start-of-year portfolio balance
          livingExpenses = plan.assumptions.withdrawalRate * portfolioStart;
          break;

        case 'vpw':
          // Balance × annuity factor over the remaining plan years
          livingExpenses = portfolioStart * vpwFactor(endAge - age + 1, expectedRealReturn);
          break;

        case 'guardrails':
          // Simplified Guyton-Klinger. First retirement year: spend the
          // modeled baseline and record the initial withdrawal rate. Later
          // years: inflation-adjust the prior year's discretionary, cutting
          // 10% when the would-be withdrawal rate exceeds 1.2x the initial
          // rate and raising 10% below 0.8x. Rates use the pre-withdrawal
          // (preliminary) tax estimate, since the final tax depends on the
          // withdrawal being decided here.
          if (guardrailsDiscretionaryReal === null) {
            const initialNeed = Math.max(
              livingExpenses +
                nonDiscretionaryExpenses +
                prelimTax.total -
                totalNonPortfolioIncome,
              0,
            );
            guardrailsInitialWR = portfolioStart > 0 ? initialNeed / portfolioStart : 0;
          } else {
            const candidate = guardrailsDiscretionaryReal * priceIndex;
            const candidateNeed = Math.max(
              candidate + nonDiscretionaryExpenses + prelimTax.total - totalNonPortfolioIncome,
              0,
            );
            const currentWR = portfolioStart > 0 ? candidateNeed / portfolioStart : Infinity;
            livingExpenses = candidate;
            if (guardrailsInitialWR > 0) {
              if (currentWR > guardrailsInitialWR * 1.2) livingExpenses = candidate * 0.9;
              else if (currentWR < guardrailsInitialWR * 0.8) livingExpenses = candidate * 1.1;
            }
          }
          guardrailsDiscretionaryReal = livingExpenses / priceIndex;
          break;
      }
    }

    const totalExpenses =
      livingExpenses +
      housingResult.total +
      totalHealthcare +
      educationFromPocket +
      childSupport.supportCost +
      oneOffs.total +
      stressEventCosts;

    // ── DETERMINE WITHDRAWAL NEED ─────────────────────────────────────────

    // Total need = expenses + taxes - non-portfolio income
    let totalNeedWithTax = Math.max(
      totalExpenses + prelimTax.total - totalNonPortfolioIncome,
      0,
    );

    // ── WITHDRAWALS (iterative to resolve tax-withdrawal circularity) ────
    //
    // Withdrawals create taxable income (traditional -> ordinary, taxable ->
    // LTCG) and possibly an early-withdrawal penalty, which raises the bill
    // beyond the preliminary estimate. We iterate 2-3 times: withdraw,
    // compute full tax + penalty, withdraw more to cover the delta,
    // recompute. Converges quickly because the marginal tax on the
    // incremental withdrawal is a fraction of it.

    const needsWithdrawal =
      isRetired || totalNonPortfolioIncome < totalExpenses + prelimTax.total;

    // Snapshot of balances for iterative withdrawal sizing
    const iterTaxable = taxableBalance;
    const iterTraditional = traditionalBalance;
    const iterRoth = rothBalance;
    const iterHSA = hsaBalance;
    const iterCash = cashBalance;

    const sizeWithdrawals = (need: number) =>
      calculateWithdrawals(
        needsWithdrawal ? need : 0, // RMD is still taken even when 0
        iterTaxable,
        taxableCostBasisPercent,
        iterTraditional,
        iterRoth,
        rothBasis,
        iterHSA,
        iterCash,
        rmd,
        age,
      );

    const fullTaxOn = (w: WithdrawalResult) =>
      estimateYearlyTax({
        ...taxInputBase,
        otherOrdinaryIncome: pensionIncome + inheritance.taxableAmount,
        traditionalWithdrawal: w.ordinaryFromWithdrawal,
        ltcg: w.ltcg,
      });

    let withdrawals = sizeWithdrawals(totalNeedWithTax);
    let fullTax = fullTaxOn(withdrawals);

    // Iterate to close the tax-withdrawal gap. High-gain taxable accounts can
    // need more than three passes because each added withdrawal realizes more
    // gains and tax.
    for (let taxIter = 0; taxIter < 12; taxIter++) {
      const newNeed = Math.max(
        totalExpenses +
          fullTax.total +
          withdrawals.earlyWithdrawalPenalty -
          totalNonPortfolioIncome,
        0,
      );
      if (newNeed - totalNeedWithTax <= 0.01) break; // converged (within one cent)

      totalNeedWithTax = newNeed;
      withdrawals = sizeWithdrawals(totalNeedWithTax);
      fullTax = fullTaxOn(withdrawals);
    }

    const totalWithdrawals =
      withdrawals.taxableWithdrawal +
      withdrawals.traditionalWithdrawal +
      withdrawals.rothWithdrawal +
      withdrawals.hsaWithdrawal +
      withdrawals.cashWithdrawal;

    // Total tax bill including the early-withdrawal penalty
    const totalTaxThisYear = fullTax.total + withdrawals.earlyWithdrawalPenalty;
    if (withdrawals.earlyWithdrawalPenalty > 0 && !earlyPenaltyNoted) {
      earlyPenaltyNoted = true;
      events.push(
        `Early-withdrawal penalty (10% before age 59½): $${Math.round(withdrawals.earlyWithdrawalPenalty).toLocaleString()}`,
      );
    }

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
      totalNonPortfolioIncome + totalWithdrawals - totalExpenses - totalTaxThisYear;
    const unfundedExpenses = Math.max(-availableCash, 0);
    availableCash = Math.max(availableCash, 0);

    // Contributions (only while working, capped by available after-tax cash flow)
    let totalContributions = 0;
    if (!isRetired) {
      // Planned contributions (401k is pre-tax so fund it first)
      const planned401k = plan.assets.annual401kContribution;
      const plannedRoth = plan.assets.annualRothContribution;
      const plannedHSA = plan.assets.annualHSAContribution;
      const plannedTaxable = plan.assets.annualTaxableContribution;
      const totalPlanned = planned401k + plannedRoth + plannedHSA + plannedTaxable;

      // Scale contributions proportionally if cash flow can't support them all
      const scale =
        totalPlanned > 0 ? Math.min(1, Math.max(availableCash, 0) / totalPlanned) : 0;

      const actual401k = Math.round(planned401k * scale);
      const actualRoth = Math.round(plannedRoth * scale);
      const actualHSA = Math.round(plannedHSA * scale);
      const actualTaxable = Math.round(plannedTaxable * scale);

      traditionalBalance += actual401k;
      rothBalance += actualRoth;
      rothBasis += actualRoth;
      hsaBalance += actualHSA;
      addToTaxableWithBasis(actualTaxable); // new money enters at 100% basis
      totalContributions = actual401k + actualRoth + actualHSA + actualTaxable;
      availableCash -= totalContributions;
    }

    // D10: 529 contributions are a real cash outflow, capped by remaining
    // cash (while working and children pre-college)
    const anyChildPreCollege = plan.children.some((c) => c.age + yearIdx < 22);
    if (!isRetired && anyChildPreCollege) {
      // Simple model: $5,000/yr per child with a 529
      const planned529 = plan.children.filter((c) => c.balance529 > 0).length * 5000;
      const contribution529 = Math.min(planned529, Math.max(availableCash, 0));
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

    const returnRate = getStressStockReturnOverride(plan, age) ?? getNominalReturn(plan);

    // Apply glide path based on years in retirement
    const yearsInRetirement = isRetired
      ? age - plan.assumptions.targetRetirementAge
      : 0;
    const stockAlloc = getStockAllocation(plan, yearsInRetirement);
    const bondReturn = plan.assumptions.useConservativeReturns ? 0.03 : 0.04;

    // Blended return based on stock/bond allocation
    const effectiveReturn = stockAlloc * returnRate + (1 - stockAlloc) * bondReturn;

    // Apply returns to each account
    const growthTaxable = taxableBalance * effectiveReturn;
    const growthTraditional = traditionalBalance * effectiveReturn;
    const growthRoth = rothBalance * effectiveReturn;
    const growthHSA = hsaBalance * effectiveReturn;
    const growthCash = cashBalance * 0.04; // money market / high-yield savings rate
    const growth529 = balance529Total * 0.06; // moderate growth for 529

    taxableBalance += growthTaxable;
    traditionalBalance += growthTraditional;
    rothBalance += growthRoth;
    hsaBalance += growthHSA;
    cashBalance += growthCash;
    balance529Total += growth529;

    // Ensure non-negative
    taxableBalance = Math.max(taxableBalance, 0);
    traditionalBalance = Math.max(traditionalBalance, 0);
    rothBalance = Math.max(rothBalance, 0);
    hsaBalance = Math.max(hsaBalance, 0);
    cashBalance = Math.max(cashBalance, 0);
    balance529Total = Math.max(balance529Total, 0);

    // Update cost basis percent (gains reduce the basis proportion)
    if (taxableBalance > 0 && growthTaxable !== 0) {
      const priorBalance = taxableBalance - growthTaxable;
      const totalBasis = priorBalance > 0 ? priorBalance * taxableCostBasisPercent : 0;
      taxableCostBasisPercent = Math.max(0, Math.min(1, totalBasis / taxableBalance));
    }

    const portfolioEnd =
      taxableBalance + traditionalBalance + rothBalance + hsaBalance + cashBalance;
    const totalPortfolioGrowth =
      growthTaxable + growthTraditional + growthRoth + growthHSA + growthCash;

    // ── REAL (TODAY'S-DOLLAR) VALUES ──────────────────────────────────────

    const portfolioEndReal = priceIndex > 0 ? portfolioEnd / priceIndex : portfolioEnd;
    const totalExpensesReal = priceIndex > 0 ? totalExpenses / priceIndex : totalExpenses;

    const totalIncomeThisYear =
      income.primary +
      income.spouse +
      ss.primary +
      ss.spouse +
      pensionIncome +
      totalWithdrawals +
      inheritance.amount;

    const totalIncomeReal =
      priceIndex > 0 ? totalIncomeThisYear / priceIndex : totalIncomeThisYear;

    // ── FINANCIAL INDEPENDENCE CHECK ──────────────────────────────────────

    // FI = portfolio can sustain RECURRING expenses (living + housing +
    // healthcare) at the stated withdrawal rate indefinitely. One-off,
    // college, and child-support spikes are excluded from the FI number.
    const sustainableExpenses = livingExpenses + housingResult.total + totalHealthcare;
    const annualExpenseNeed =
      sustainableExpenses - (ss.primary + ss.spouse + pensionIncome);
    const fiThreshold =
      annualExpenseNeed > 0 ? annualExpenseNeed / plan.assumptions.withdrawalRate : 0;
    const isFinanciallyIndependent = portfolioEnd >= fiThreshold;

    if (isFinanciallyIndependent && fireAchievedAge === null) {
      fireAchievedAge = age;
      events.push(`Financial Independence achieved at age ${age}`);
    }

    // ── BUILD PROJECTION ROW ──────────────────────────────────────────────

    const projection: YearProjection = {
      year,
      age,
      spouseAge,
      // Income
      earnedIncome: Math.round(income.primary),
      spouseEarnedIncome: Math.round(income.spouse),
      socialSecurity: Math.round(ss.primary),
      spouseSocialSecurity: Math.round(ss.spouse),
      pension: Math.round(pensionIncome),
      investmentIncome: Math.round(totalWithdrawals),
      inheritanceReceived: Math.round(inheritance.amount),
      totalIncome: Math.round(totalIncomeThisYear),
      // Expenses
      livingExpenses: Math.round(livingExpenses),
      housing: Math.round(housingResult.total),
      healthcare: Math.round(totalHealthcare),
      childEducation: Math.round(education.educationCost),
      educationFromPocket: Math.round(educationFromPocket),
      childSupport: Math.round(childSupport.supportCost),
      oneOffExpenses: Math.round(oneOffs.total),
      stressEventCosts: Math.round(stressEventCosts),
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
      portfolioGrowth: Math.round(totalPortfolioGrowth),
      portfolioWithdrawals: Math.round(-totalWithdrawals),
      portfolioContributions: Math.round(totalContributions),
      lumpSumAdditions: Math.round(lumpSumAdditions),
      portfolioEnd: Math.round(portfolioEnd),
      // Real values
      priceIndex,
      portfolioEndReal: Math.round(portfolioEndReal),
      totalExpensesReal: Math.round(totalExpensesReal),
      totalIncomeReal: Math.round(totalIncomeReal),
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
    };

    projections.push(projection);

    // D5: record this year's MAGI-like income as next year's healthcare basis
    priorYearHealthcareIncome =
      income.primary +
      income.spouse +
      pensionIncome +
      fullTax.taxableSocialSecurity +
      withdrawals.traditionalWithdrawal +
      withdrawals.ltcg;
  }

  return projections;
}

// ---------------------------------------------------------------------------
// MONTE CARLO INTEGRATION
// ---------------------------------------------------------------------------

function buildMonteCarloCashFlows(projections: YearProjection[]): number[] {
  return projections.map((p) => {
    // Cash flow = contributions + lump sums (inheritance/downsize deposits)
    // - withdrawals (withdrawals are stored negative)
    return (
      p.portfolioContributions +
      p.lumpSumAdditions +
      p.portfolioWithdrawals -
      p.unfundedExpenses
    );
  });
}

export function runFullSimulation(plan: FirePlan): SimulationResult {
  // 1. Run deterministic projection
  const projections = runProjection(plan);

  if (projections.length === 0) {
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

  // 2. Build Monte Carlo parameters from the deterministic cash flows
  const numYears = projections.length;
  const cashFlows = buildMonteCarloCashFlows(projections);

  const initialPortfolio =
    plan.assets.taxableBrokerage +
    plan.assets.traditional401k +
    plan.assets.traditionalIRA +
    plan.assets.rothIRA +
    plan.assets.hsa +
    plan.assets.cashSavings;

  // Default volatility assumptions
  const stockVol = 0.17;
  const bondVol = 0.06;
  const correlation = -0.2;

  const nominalReturn = plan.assumptions.useConservativeReturns
    ? plan.assumptions.conservativeReturnRate
    : plan.assumptions.nominalReturnRate;

  const stockAlloc = projections.map((p) =>
    getStockAllocation(
      plan,
      p.isRetired ? p.age - plan.assumptions.targetRetirementAge : 0,
    ),
  );
  const stockReturnOverrides = projections.map((p) =>
    getStressStockReturnOverride(plan, p.age),
  );
  const bondReturn = plan.assumptions.useConservativeReturns ? 0.03 : 0.04;

  const numTrials = plan.assumptions.monteCarloTrials || 10000;
  const seed = 42;

  // Only run Monte Carlo if the method calls for it
  const shouldRunMC = plan.assumptions.simulationMethod === 'monteCarlo';

  let monteCarloResults: MonteCarloResult | undefined;
  let successRate = 0;
  let medianEnding = 0;
  let p10Ending = 0;
  let p25Ending = 0;
  let p75Ending = 0;
  let p90Ending = 0;

  if (shouldRunMC) {
    // D1: balance-dependent withdrawal strategies (everything but 'constant')
    // are recomputed inside each trial from the trial's own balance. The
    // deterministic run supplies the per-year non-discretionary net flow
    // (income - fixed expenses - taxes +/- contributions and lump sums), so
    // taxes inside MC trials are approximated by the deterministic year's
    // tax. 'constant' keeps the precomputed cash-flow path unchanged.
    let strategy: MonteCarloParams['strategy'];
    if (plan.assumptions.withdrawalStrategy !== 'constant') {
      const startYearIdx = projections.findIndex((p) => p.isRetired);
      if (startYearIdx !== -1) {
        // In retirement, YearProjection.livingExpenses IS the deterministic
        // discretionary spend; adding it back to the cash flow isolates the
        // non-discretionary net flow for per-trial recomputation.
        const discretionaryBaseline = projections.map((p) =>
          p.isRetired ? p.livingExpenses : 0,
        );
        const expectedRealReturn = getExpectedRealReturn(plan);
        strategy = {
          type: plan.assumptions.withdrawalStrategy,
          startYearIdx,
          withdrawalRate: plan.assumptions.withdrawalRate,
          discretionaryBaseline,
          nonDiscretionaryNetFlow: cashFlows.map((cf, i) => cf + discretionaryBaseline[i]),
          inflationFactors: projections.map((p, i) =>
            i === 0 ? 1 : p.priceIndex / projections[i - 1].priceIndex,
          ),
          vpwFactors:
            plan.assumptions.withdrawalStrategy === 'vpw'
              ? projections.map((p, i) =>
                  // remaining years to endAge = numYears - i (same axis as
                  // the deterministic path's endAge - age + 1)
                  p.isRetired ? vpwFactor(numYears - i, expectedRealReturn) : 0,
                )
              : undefined,
        };
      }
    }

    const mcParams: MonteCarloParams = {
      numTrials,
      numYears,
      seed,
      // Same convention as the deterministic path: nominalReturnRate is the
      // STOCK return, blended with the bond return by allocation
      stockMean: nominalReturn,
      stockVol,
      bondMean: bondReturn,
      bondVol,
      correlation,
      stockAllocation: stockAlloc,
      stockReturnOverrides,
      initialPortfolio,
      annualCashFlows: cashFlows,
      strategy,
    };

    const mcResult = runMonteCarloSimulation(mcParams);

    // MC emits 0-based year indexes; map both percentiles and failure years
    // to calendar years so chart lookups by YearProjection.year line up
    const startYear = projections[0].year;

    monteCarloResults = {
      successRate: mcResult.successRate,
      percentilePortfolios: mcResult.percentilesByYear.map((p) => ({
        year: startYear + p.year,
        p10: Math.round(p.p10),
        p25: Math.round(p.p25),
        p50: Math.round(p.p50),
        p75: Math.round(p.p75),
        p90: Math.round(p.p90),
      })),
      failureYearDistribution: mcResult.failureYearDistribution.map((f) => ({
        year: startYear + f.year,
        count: f.count,
      })),
    };

    successRate = mcResult.successRate;
    medianEnding = mcResult.medianEndingPortfolio;
    p10Ending = mcResult.p10EndingPortfolio;
    p25Ending = mcResult.p25EndingPortfolio;
    p75Ending = mcResult.p75EndingPortfolio;
    p90Ending = mcResult.p90EndingPortfolio;
  } else {
    // For fixed/historical, success is binary from deterministic
    const lastProjection = projections[projections.length - 1];
    const portfolioSurvived = projections.every((p) => p.unfundedExpenses === 0);
    successRate = portfolioSurvived ? 1.0 : 0.0;
    medianEnding = lastProjection.portfolioEnd;
    p10Ending = lastProjection.portfolioEnd;
    p25Ending = lastProjection.portfolioEnd;
    p75Ending = lastProjection.portfolioEnd;
    p90Ending = lastProjection.portfolioEnd;
  }

  // Find FI age
  const fiProjection = projections.find((p) => p.isFinanciallyIndependent);
  const fireAge = fiProjection?.age ?? null;
  const fireYear = fiProjection?.year ?? null;

  // Worst case is the 10th percentile (or deterministic if no MC)
  const worstCase = p10Ending;

  return {
    projections,
    successRate,
    fireAge,
    fireYear,
    medianEndingPortfolio: Math.round(medianEnding),
    worstCaseEndingPortfolio: Math.round(worstCase),
    percentile10Portfolio: Math.round(p10Ending),
    percentile25Portfolio: Math.round(p25Ending),
    percentile75Portfolio: Math.round(p75Ending),
    percentile90Portfolio: Math.round(p90Ending),
    monteCarloResults,
  };
}
