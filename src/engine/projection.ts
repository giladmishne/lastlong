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
import type { FilingStatus } from './tax-engine';
import {
  estimateSSBenefit,
  adjustSSBenefitForAge,
  applyCOLA,
} from './social-security';
import { projectedHealthcareCost } from './healthcare';
import { calculateRMD, getRMDStartAge } from './rmd';
import { runMonteCarloSimulation } from './monte-carlo';
import type { MonteCarloParams } from './monte-carlo';

// ---------------------------------------------------------------------------
// College Cost Constants (annual, in today's dollars)
// ---------------------------------------------------------------------------

const COLLEGE_COST_BY_TYPE: Record<string, number> = {
  inStatePublic: 28000,
  outOfStatePublic: 46000,
  private: 62000,
  none: 0,
};

// ---------------------------------------------------------------------------
// Helper: Inflation Adjustment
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

  const progress = Math.min(yearsInRetirement / assumptions.glidePathYears, 1);
  return (
    assumptions.glidPathStartStocks +
    (assumptions.glidePathEndStocks - assumptions.glidPathStartStocks) * progress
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

// Is the market still in a stress-event drop/recovery phase?
function isMarketStressed(event: StressEvent, age: number): boolean {
  return age >= event.startAge && age < event.startAge + event.recoveryYears;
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
  inflationRate: number,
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
      const baseCost = COLLEGE_COST_BY_TYPE[child.collegeType] ?? 0;
      const adjustedCost = inflationAdjust(baseCost, inflationRate, yearsFromStart);
      educationCost += adjustedCost;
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
  inflationRate: number,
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
      supportCost += inflationAdjust(annualRentSubsidy, inflationRate, yearsFromStart);
    }

    // One-time events at specific child ages
    if (childAge === child.supportStartAge) {
      // Grad school help (one-time at support start)
      if (child.gradSchoolHelp > 0) {
        supportCost += inflationAdjust(child.gradSchoolHelp, inflationRate, yearsFromStart);
        events.push(`${child.name}: grad school help $${Math.round(inflationAdjust(child.gradSchoolHelp, inflationRate, yearsFromStart)).toLocaleString()}`);
      }
    }

    if (childAge === child.supportStartAge + 1) {
      // Car help (one year after support start)
      if (child.carHelp > 0) {
        supportCost += inflationAdjust(child.carHelp, inflationRate, yearsFromStart);
        events.push(`${child.name}: car help $${Math.round(inflationAdjust(child.carHelp, inflationRate, yearsFromStart)).toLocaleString()}`);
      }
    }

    if (childAge === 28) {
      // Wedding help (approximate typical age)
      if (child.weddingHelp > 0) {
        supportCost += inflationAdjust(child.weddingHelp, inflationRate, yearsFromStart);
        events.push(`${child.name}: wedding help $${Math.round(inflationAdjust(child.weddingHelp, inflationRate, yearsFromStart)).toLocaleString()}`);
      }
    }

    if (childAge === child.supportEndAge) {
      // Down payment help at end of support period
      if (child.downPaymentHelp > 0) {
        supportCost += inflationAdjust(child.downPaymentHelp, inflationRate, yearsFromStart);
        events.push(`${child.name}: down payment help $${Math.round(inflationAdjust(child.downPaymentHelp, inflationRate, yearsFromStart)).toLocaleString()}`);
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
  yearsFromStart: number,
  inflationRate: number,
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

    const amount = expense.inflationAdjusted
      ? inflationAdjust(expense.amount, inflationRate, yearsFromStart)
      : expense.amount;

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
): { amount: number; taxableAmount: number; events: string[] } {
  let amount = 0;
  let taxableAmount = 0;
  const events: string[] = [];

  for (const inh of inheritances) {
    if (inh.expectedAge !== age) continue;

    // Weight by probability for deterministic projection
    const weightedAmount = inh.amount * inh.probability;
    amount += weightedAmount;

    if (inh.taxable) {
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

  return { amount, taxableAmount, events };
}

// ---------------------------------------------------------------------------
// Helper: Housing Costs
// ---------------------------------------------------------------------------

function calculateHousingCosts(
  plan: FirePlan,
  age: number,
  yearsFromStart: number,
  inflationRate: number,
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
  const propertyTax = inflationAdjust(
    homeValue * housing.propertyTaxRate,
    inflationRate,
    yearsFromStart,
  );

  // Insurance
  const insurance = inflationAdjust(housing.homeInsurance, inflationRate, yearsFromStart);

  // Maintenance
  const maintenance = inflationAdjust(
    housing.maintenanceAnnual,
    inflationRate,
    yearsFromStart,
  );

  // Mortgage (fixed payment, not inflation-adjusted)
  const mortgagePaidOff = yearsFromStart >= housing.mortgageYearsLeft;
  const mortgage = mortgagePaidOff ? 0 : housing.monthlyMortgagePayment * 12;

  if (mortgagePaidOff && yearsFromStart === housing.mortgageYearsLeft) {
    events.push('Mortgage paid off');
  }

  const total = propertyTax + insurance + maintenance + mortgage;

  return { total, events };
}

// ---------------------------------------------------------------------------
// Helper: Determine Withdrawal Amounts
//
// Strategy: Cash -> Taxable -> HSA (65+) -> Traditional -> Roth
// Respects RMD requirements (forced from traditional first)
// ---------------------------------------------------------------------------

interface WithdrawalResult {
  taxableWithdrawal: number;
  traditionalWithdrawal: number;
  rothWithdrawal: number;
  hsaWithdrawal: number;
  cashWithdrawal: number;
  ltcg: number;
  ordinaryFromWithdrawal: number;
}

function calculateWithdrawals(
  amountNeeded: number,
  taxableBalance: number,
  taxableCostBasisPercent: number,
  traditionalBalance: number,
  rothBalance: number,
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
  };

  // First, honor RMD (forced distribution from traditional)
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

  // 4. Draw from traditional (taxed as ordinary income)
  const remainingTraditional = traditionalBalance - result.traditionalWithdrawal;
  if (remainingTraditional > 0 && remaining > 0) {
    const fromTraditional = Math.min(remaining, remainingTraditional);
    result.traditionalWithdrawal += fromTraditional;
    result.ordinaryFromWithdrawal += fromTraditional;
    remaining -= fromTraditional;
  }

  // 5. Draw from Roth (tax-free; last resort to preserve tax-free growth)
  if (rothBalance > 0 && remaining > 0) {
    const fromRoth = Math.min(remaining, rothBalance);
    result.rothWithdrawal = fromRoth;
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
  isRetired: boolean,
  activeStressEvents: StressEvent[],
): { primary: number; spouse: number; events: string[] } {
  const events: string[] = [];

  if (isRetired) {
    // Check if spouse is still working
    // TODO: Spouse retirement currently uses the same targetRetirementAge threshold
    // as the primary person. A future enhancement should allow separate spouse
    // retirement age configuration (e.g. via a spouseRetirementAge field or by
    // recognizing spouse-specific entries in incomeChanges that set newIncome=0).
    const spouseAge =
      plan.personal.spouseAge != null ? plan.personal.spouseAge + yearsFromStart : null;
    const spouseRetired =
      spouseAge == null || spouseAge >= plan.assumptions.targetRetirementAge;

    let spouseIncome = 0;
    if (!spouseRetired && plan.income.spouseEarnedIncome > 0) {
      spouseIncome =
        plan.income.spouseEarnedIncome *
        Math.pow(1 + plan.income.spouseAnnualRaisePercent / 100, yearsFromStart);
    }

    return { primary: 0, spouse: spouseIncome, events };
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

  // Apply annual raises compounding from the age the income last changed,
  // not from the start of the simulation (Bug fix: prevents e.g. (1.03)^12
  // being applied immediately when switching to a new base income at age 57).
  const raiseYears = incomeChangeAge != null
    ? age - incomeChangeAge
    : yearsFromStart;
  let primary = baseIncome * Math.pow(1 + plan.income.annualRaisePercent / 100, raiseYears);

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

  // Spouse income
  let spouse = 0;
  if (plan.personal.spouseAge != null && plan.income.spouseEarnedIncome > 0) {
    const spouseAge = plan.personal.spouseAge + yearsFromStart;
    const spouseRetired = spouseAge >= plan.assumptions.targetRetirementAge;
    if (!spouseRetired) {
      spouse =
        plan.income.spouseEarnedIncome *
        Math.pow(1 + plan.income.spouseAnnualRaisePercent / 100, yearsFromStart);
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
  activeStressEvents: StressEvent[],
  age: number,
): number {
  const { expenses, assumptions } = plan;

  // Calculate category-by-category with specific inflation rates
  let total = 0;
  for (const category of expenses.categories) {
    // Skip healthcare category -- calculated separately
    if (
      category.name.toLowerCase().includes('healthcare') ||
      category.name.toLowerCase().includes('health care')
    ) {
      continue;
    }
    const rate = category.inflationRate ?? assumptions.inflationRate;
    total += inflationAdjust(category.annual, rate, yearsFromStart);
  }

  // Apply retirement spending adjustment
  if (isRetired) {
    if (expenses.retirementSpendingOverride != null) {
      total = inflationAdjust(
        expenses.retirementSpendingOverride,
        assumptions.inflationRate,
        yearsFromStart,
      );
    } else {
      total *= expenses.retirementSpendingPercent / 100;
    }
  }

  // Stress event inflation override
  for (const event of activeStressEvents) {
    if (event.inflationSpike > 0 && isExtraExpenseActive(event, age)) {
      const extraInflation = event.inflationSpike - assumptions.inflationRate;
      if (extraInflation > 0) {
        total *= 1 + extraInflation;
      }
    }
  }

  return total;
}

// ---------------------------------------------------------------------------
// Social Security Income for a Year
// ---------------------------------------------------------------------------

function getSocialSecurityIncome(
  plan: FirePlan,
  age: number,
  yearsFromStart: number,
): { primary: number; spouse: number; events: string[] } {
  const events: string[] = [];
  let primary = 0;
  let spouse = 0;

  const currentYear = new Date().getFullYear();
  const ssClaimingAge = plan.income.socialSecurityAge;

  if (age >= ssClaimingAge) {
    const birthYear = currentYear - plan.personal.age;

    if (plan.income.estimatedSSBenefit != null) {
      // User provided monthly SSA estimate (at FRA)
      const annualAtClaimAge = adjustSSBenefitForAge(
        plan.income.estimatedSSBenefit,
        ssClaimingAge,
        birthYear,
      );
      const yearsReceiving = age - ssClaimingAge;
      primary = applyCOLA(annualAtClaimAge, yearsReceiving, plan.assumptions.inflationRate);
    } else {
      // Auto-calculate from earnings
      const annualBenefit = estimateSSBenefit(
        plan.income.earnedIncome,
        ssClaimingAge,
        birthYear,
      );
      const yearsReceiving = age - ssClaimingAge;
      primary = applyCOLA(annualBenefit, yearsReceiving, plan.assumptions.inflationRate);
    }

    if (age === ssClaimingAge) {
      events.push(
        `Started Social Security at age ${ssClaimingAge} ($${Math.round(primary).toLocaleString()}/yr)`,
      );
    }
  }

  // Spouse Social Security
  if (plan.income.spouseSocialSecurityAge != null && plan.personal.spouseAge != null) {
    const spouseAge = plan.personal.spouseAge + yearsFromStart;
    const spouseClaimAge = plan.income.spouseSocialSecurityAge;

    if (spouseAge >= spouseClaimAge) {
      const spouseBirthYear = currentYear - plan.personal.spouseAge;

      if (plan.income.spouseSSBenefit != null) {
        const annualAtClaimAge = adjustSSBenefitForAge(
          plan.income.spouseSSBenefit,
          spouseClaimAge,
          spouseBirthYear,
        );
        const yearsReceiving = spouseAge - spouseClaimAge;
        spouse = applyCOLA(
          annualAtClaimAge,
          yearsReceiving,
          plan.assumptions.inflationRate,
        );
      } else if (plan.income.spouseEarnedIncome > 0) {
        const annualBenefit = estimateSSBenefit(
          plan.income.spouseEarnedIncome,
          spouseClaimAge,
          spouseBirthYear,
        );
        const yearsReceiving = spouseAge - spouseClaimAge;
        spouse = applyCOLA(
          annualBenefit,
          yearsReceiving,
          plan.assumptions.inflationRate,
        );
      }

      if (spouseAge === spouseClaimAge) {
        events.push(
          `Spouse started Social Security at age ${spouseClaimAge}`,
        );
      }
    }
  }

  // Apply Social Security reduction (e.g., expected future benefit cuts)
  const ssReduction = plan.assumptions.socialSecurityReduction ?? 0;
  if (ssReduction > 0) {
    primary *= 1 - ssReduction;
    spouse *= 1 - ssReduction;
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
  const endAge = Math.max(
    plan.personal.lifeExpectancy,
    plan.personal.spouseLifeExpectancy ?? 0,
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

  // Track FI status
  let fireAchievedAge: number | null = null;

  for (let yearIdx = 0; yearIdx <= endAge - startAge; yearIdx++) {
    const age = startAge + yearIdx;
    const year = currentYear + yearIdx;
    const spouseAge =
      plan.personal.spouseAge != null ? plan.personal.spouseAge + yearIdx : null;

    const events: string[] = [];
    const isRetired = age >= plan.assumptions.targetRetirementAge;

    if (age === plan.assumptions.targetRetirementAge) {
      events.push(`Retired at age ${age}`);
    }

    // Portfolio start of year
    const portfolioStart =
      taxableBalance + traditionalBalance + rothBalance + hsaBalance + cashBalance;

    // Get active stress events
    const activeStressEvents = getActiveStressEvents(plan, age);
    for (const event of activeStressEvents) {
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

    // Effective inflation rate for this year
    let effectiveInflation = plan.assumptions.inflationRate;
    for (const event of activeStressEvents) {
      if (event.inflationSpike > 0) {
        effectiveInflation = Math.max(effectiveInflation, event.inflationSpike);
      }
    }

    // ── INCOME ────────────────────────────────────────────────────────────

    const income = getEarnedIncome(plan, age, yearIdx, isRetired, activeStressEvents);
    events.push(...income.events);

    const ss = getSocialSecurityIncome(plan, age, yearIdx);
    events.push(...ss.events);

    let pensionIncome = 0;
    if (plan.income.pension > 0 && age >= plan.income.pensionStartAge) {
      const yearsReceiving = age - plan.income.pensionStartAge;
      pensionIncome = applyCOLA(
        plan.income.pension,
        yearsReceiving,
        plan.assumptions.inflationRate,
      );
      if (age === plan.income.pensionStartAge) {
        events.push(
          `Pension started ($${Math.round(pensionIncome).toLocaleString()}/yr)`,
        );
      }
    }

    // ── EXPENSES ──────────────────────────────────────────────────────────

    const livingExpenses = calculateLivingExpenses(
      plan,
      yearIdx,
      isRetired,
      activeStressEvents,
      age,
    );

    const housingResult = calculateHousingCosts(plan, age, yearIdx, effectiveInflation);
    events.push(...housingResult.events);

    // Healthcare
    const householdSize =
      1 +
      (plan.personal.spouseAge != null ? 1 : 0) +
      plan.children.filter((c) => c.age + yearIdx < 26).length;
    const totalIncomeForHealthcare =
      income.primary + income.spouse + ss.primary + ss.spouse + pensionIncome;

    let totalHealthcare = projectedHealthcareCost(
      age,
      totalIncomeForHealthcare,
      householdSize,
      plan.personal.filingStatus,
      yearIdx,
      plan.assumptions.healthcareInflationRate,
    );

    // Spouse healthcare (different age may mean different coverage type)
    if (spouseAge != null) {
      totalHealthcare += projectedHealthcareCost(
        spouseAge,
        totalIncomeForHealthcare,
        householdSize,
        plan.personal.filingStatus,
        yearIdx,
        plan.assumptions.healthcareInflationRate,
      );
    }

    // Child education
    const education = calculateChildEducationCosts(
      plan.children,
      yearIdx,
      effectiveInflation,
    );
    for (const childName of education.childrenInCollege) {
      const alreadyNoted =
        yearIdx > 0 &&
        projections[yearIdx - 1]?.events.some((e) =>
          e.includes(`${childName} in college`),
        );
      if (!alreadyNoted) {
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
    const childSupport = calculateChildSupportCosts(
      plan.children,
      yearIdx,
      effectiveInflation,
    );
    events.push(...childSupport.events);

    // One-off expenses
    const oneOffs = calculateOneOffExpenses(
      plan.oneOffExpenses,
      age,
      yearIdx,
      effectiveInflation,
    );
    events.push(...oneOffs.events);

    // Stress event extra expenses
    let stressEventCosts = 0;
    for (const event of activeStressEvents) {
      if (isExtraExpenseActive(event, age)) {
        stressEventCosts += inflationAdjust(
          event.extraExpenseAnnual,
          effectiveInflation,
          yearIdx,
        );
      }
    }

    // Housing downsize proceeds (added to taxable account)
    if (plan.housing.planToDownsize && age === plan.housing.downsizeAge) {
      const proceeds = plan.housing.downsizeProceedsNet;
      const oldBalance = taxableBalance;
      taxableBalance += proceeds;
      // New money from sale is 100% cost basis (stepped up)
      if (taxableBalance > 0) {
        const oldBasis = oldBalance * taxableCostBasisPercent;
        taxableCostBasisPercent = (oldBasis + proceeds) / taxableBalance;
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

    // ── INHERITANCE ───────────────────────────────────────────────────────

    const inheritance = calculateInheritance(plan.inheritances, age);
    events.push(...inheritance.events);

    if (inheritance.amount > 0) {
      const oldBalance = taxableBalance;
      taxableBalance += inheritance.amount;
      // Inherited assets get stepped-up basis
      if (taxableBalance > 0) {
        const oldBasis = oldBalance * taxableCostBasisPercent;
        taxableCostBasisPercent = (oldBasis + inheritance.amount) / taxableBalance;
      }
    }

    // ── RMD ───────────────────────────────────────────────────────────────

    const rmd = calculateRMD(age, traditionalBalance, birthYear);
    if (rmd > 0 && age === getRMDStartAge(birthYear)) {
      events.push(`RMDs begin at age ${age}`);
    }

    // ── DETERMINE WITHDRAWAL NEED ─────────────────────────────────────────

    const totalNonPortfolioIncome =
      income.primary +
      income.spouse +
      ss.primary +
      ss.spouse +
      pensionIncome +
      inheritance.taxableAmount;

    // Preliminary tax estimate (on earned income only, before withdrawals)
    const prelimTax = estimateYearlyTax(
      income.primary + income.spouse,
      0, // no traditional withdrawal yet
      ss.primary + ss.spouse, // social security
      0, // no LTCG yet
      plan.personal.filingStatus as FilingStatus,
      plan.personal.stateEffectiveTaxRate,
    );

    // Total need = expenses + taxes - non-portfolio income
    let totalNeedWithTax = Math.max(
      totalExpenses + prelimTax.total - totalNonPortfolioIncome,
      0,
    );

    // ── WITHDRAWALS (iterative to resolve tax-withdrawal circularity) ────
    //
    // Withdrawals create taxable income (traditional -> ordinary, taxable ->
    // LTCG), which raises the tax bill beyond the preliminary estimate.
    // We iterate 2-3 times: withdraw, compute full tax, check for shortfall,
    // withdraw more to cover the delta, recompute. Converges quickly because
    // the marginal tax on the incremental withdrawal is a fraction of it.

    const needsWithdrawal =
      isRetired || totalNonPortfolioIncome < totalExpenses + prelimTax.total;

    // Snapshot of balances for iterative withdrawal sizing
    const iterTaxable = taxableBalance;
    const iterTraditional = traditionalBalance;
    const iterRoth = rothBalance;
    const iterHSA = hsaBalance;
    const iterCash = cashBalance;

    let withdrawals = needsWithdrawal
      ? calculateWithdrawals(
          totalNeedWithTax,
          iterTaxable,
          taxableCostBasisPercent,
          iterTraditional,
          iterRoth,
          iterHSA,
          iterCash,
          rmd,
          age,
        )
      : calculateWithdrawals(
          0,
          iterTaxable,
          taxableCostBasisPercent,
          iterTraditional,
          iterRoth,
          iterHSA,
          iterCash,
          rmd, // Still must take RMD even if not retired
          age,
        );

    // Iterate to close the tax-withdrawal gap (max 3 iterations)
    let fullTax = estimateYearlyTax(
      income.primary + income.spouse + pensionIncome + inheritance.taxableAmount,
      withdrawals.ordinaryFromWithdrawal,
      ss.primary + ss.spouse,
      withdrawals.ltcg,
      plan.personal.filingStatus as FilingStatus,
      plan.personal.stateEffectiveTaxRate,
    );

    for (let taxIter = 0; taxIter < 3; taxIter++) {
      const taxShortfall = fullTax.total - prelimTax.total;
      if (taxShortfall <= 1) break; // converged (within $1)

      // Need to withdraw more to cover the additional tax liability
      totalNeedWithTax = Math.max(
        totalExpenses + fullTax.total - totalNonPortfolioIncome,
        0,
      );

      withdrawals = needsWithdrawal
        ? calculateWithdrawals(
            totalNeedWithTax,
            iterTaxable,
            taxableCostBasisPercent,
            iterTraditional,
            iterRoth,
            iterHSA,
            iterCash,
            rmd,
            age,
          )
        : calculateWithdrawals(
            0,
            iterTaxable,
            taxableCostBasisPercent,
            iterTraditional,
            iterRoth,
            iterHSA,
            iterCash,
            rmd,
            age,
          );

      fullTax = estimateYearlyTax(
        income.primary + income.spouse + pensionIncome + inheritance.taxableAmount,
        withdrawals.ordinaryFromWithdrawal,
        ss.primary + ss.spouse,
        withdrawals.ltcg,
        plan.personal.filingStatus as FilingStatus,
        plan.personal.stateEffectiveTaxRate,
      );
    }

    const totalWithdrawals =
      withdrawals.taxableWithdrawal +
      withdrawals.traditionalWithdrawal +
      withdrawals.rothWithdrawal +
      withdrawals.hsaWithdrawal +
      withdrawals.cashWithdrawal;

    // ── UPDATE BALANCES ───────────────────────────────────────────────────

    // Apply withdrawals
    taxableBalance -= withdrawals.taxableWithdrawal;
    traditionalBalance -= withdrawals.traditionalWithdrawal;
    rothBalance -= withdrawals.rothWithdrawal;
    hsaBalance -= withdrawals.hsaWithdrawal;
    cashBalance -= withdrawals.cashWithdrawal;

    // Contributions (only while working, capped by available after-tax cash flow)
    let totalContributions = 0;
    if (!isRetired) {
      // After-tax cash flow = earned income - taxes - living expenses
      const afterTaxCashFlow = Math.max(
        0,
        income.primary + income.spouse - fullTax.total - totalExpenses,
      );

      // Planned contributions (401k is pre-tax so fund it first)
      const planned401k = plan.assets.annual401kContribution;
      const plannedRoth = plan.assets.annualRothContribution;
      const plannedHSA = plan.assets.annualHSAContribution;
      const plannedTaxable = plan.assets.annualTaxableContribution;
      const totalPlanned = planned401k + plannedRoth + plannedHSA + plannedTaxable;

      // Scale contributions proportionally if cash flow can't support them all
      const scale = totalPlanned > 0 ? Math.min(1, afterTaxCashFlow / totalPlanned) : 0;

      const actual401k = Math.round(planned401k * scale);
      const actualRoth = Math.round(plannedRoth * scale);
      const actualHSA = Math.round(plannedHSA * scale);
      const actualTaxable = Math.round(plannedTaxable * scale);

      traditionalBalance += actual401k;
      rothBalance += actualRoth;
      hsaBalance += actualHSA;
      taxableBalance += actualTaxable;
      totalContributions = actual401k + actualRoth + actualHSA + actualTaxable;
    }

    // 529 contributions (while working and children pre-college)
    const anyChildPreCollege = plan.children.some((c) => c.age + yearIdx < 22);
    if (!isRetired && anyChildPreCollege && plan.children.length > 0) {
      // Simple model: $5,000/yr per child with a 529
      const contribution529 = plan.children.filter((c) => c.balance529 > 0).length * 5000;
      balance529Total += contribution529;
    }

    // ── INVESTMENT RETURNS ────────────────────────────────────────────────

    let returnRate = getNominalReturn(plan);

    // Apply stress event market impact
    for (const event of activeStressEvents) {
      if (age === event.startAge) {
        // Year of the shock: apply the market drop
        returnRate = event.marketDropPercent / 100;
      } else if (isMarketStressed(event, age)) {
        // Recovery years: linear interpolation back to normal
        const yearsIntoEvent = age - event.startAge;
        const recoveryProgress = yearsIntoEvent / event.recoveryYears;
        const normalReturn = getNominalReturn(plan);
        // Gradually recover: start from a modest positive return, converge to normal
        returnRate =
          normalReturn * 0.5 * (1 - recoveryProgress) +
          normalReturn * recoveryProgress;
      }
    }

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

    // ── INFLATION ADJUSTMENT ──────────────────────────────────────────────

    const cumulativeInflation = Math.pow(1 + plan.assumptions.inflationRate, yearIdx);
    const portfolioEndReal = cumulativeInflation > 0 ? portfolioEnd / cumulativeInflation : portfolioEnd;
    const totalExpensesReal = cumulativeInflation > 0 ? totalExpenses / cumulativeInflation : totalExpenses;

    const totalIncomeThisYear =
      income.primary +
      income.spouse +
      ss.primary +
      ss.spouse +
      pensionIncome +
      totalWithdrawals +
      inheritance.amount;

    const totalIncomeReal = cumulativeInflation > 0 ? totalIncomeThisYear / cumulativeInflation : totalIncomeThisYear;

    // ── FINANCIAL INDEPENDENCE CHECK ──────────────────────────────────────

    // FI = portfolio can sustain expenses at the stated withdrawal rate indefinitely
    const annualExpenseNeed = totalExpenses - (ss.primary + ss.spouse + pensionIncome);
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
      childSupport: Math.round(childSupport.supportCost),
      oneOffExpenses: Math.round(oneOffs.total),
      stressEventCosts: Math.round(stressEventCosts),
      totalExpenses: Math.round(totalExpenses),
      // Taxes
      federalTax: Math.round(fullTax.federal),
      stateTax: Math.round(fullTax.state),
      ficaTax: Math.round(fullTax.fica),
      capitalGainsTax: Math.round(fullTax.capitalGains + fullTax.niit),
      totalTax: Math.round(fullTax.total),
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
      portfolioEnd: Math.round(portfolioEnd),
      // Real values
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
  }

  return projections;
}

// ---------------------------------------------------------------------------
// MONTE CARLO INTEGRATION
// ---------------------------------------------------------------------------

function buildMonteCarloCashFlows(projections: YearProjection[]): number[] {
  return projections.map((p) => {
    // Cash flow = contributions - withdrawals (withdrawals are stored negative)
    return p.portfolioContributions + p.portfolioWithdrawals;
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

  const stockAlloc = plan.assumptions.stockAllocation;
  const bondReturn = plan.assumptions.useConservativeReturns ? 0.03 : 0.04;
  // Solve for implied stock return from blended nominal return
  const impliedStockReturn =
    stockAlloc > 0
      ? (nominalReturn - bondReturn * (1 - stockAlloc)) / stockAlloc
      : nominalReturn;

  const numTrials = plan.assumptions.monteCarloTrials || 10000;
  const seed = 42;

  // Only run Monte Carlo if the method calls for it
  const shouldRunMC =
    plan.assumptions.simulationMethod === 'monteCarlo' ||
    plan.assumptions.simulationMethod === 'both';

  let monteCarloResults: MonteCarloResult | undefined;
  let successRate = 0;
  let medianEnding = 0;
  let p10Ending = 0;
  let p25Ending = 0;
  let p75Ending = 0;
  let p90Ending = 0;

  if (shouldRunMC) {
    const mcParams: MonteCarloParams = {
      numTrials,
      numYears,
      seed,
      stockMean: impliedStockReturn,
      stockVol,
      bondMean: bondReturn,
      bondVol,
      correlation,
      stockAllocation: stockAlloc,
      initialPortfolio,
      annualCashFlows: cashFlows,
      inflationRate: plan.assumptions.inflationRate,
    };

    const mcResult = runMonteCarloSimulation(mcParams);

    monteCarloResults = {
      successRate: mcResult.successRate,
      percentilePortfolios: mcResult.percentilesByYear.map((p) => ({
        year: p.year,
        p10: Math.round(p.p10),
        p25: Math.round(p.p25),
        p50: Math.round(p.p50),
        p75: Math.round(p.p75),
        p90: Math.round(p.p90),
      })),
      failureYearDistribution: mcResult.failureYearDistribution,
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
    const portfolioSurvived = lastProjection.portfolioEnd > 0;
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
