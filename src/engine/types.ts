// ============================================================================
// FIRE Planning Tool - Complete Type Definitions
// Single source of truth for all TypeScript interfaces
// ============================================================================

// ---------------------------------------------------------------------------
// Plan Input Types
// ---------------------------------------------------------------------------

export interface PersonalInfo {
  age: number;
  spouseAge: number | null;
  filingStatus: 'single' | 'married' | 'headOfHousehold';
  stateOfResidence: string;
  stateEffectiveTaxRate: number; // decimal; applied to working-year income
  /**
   * State rate on all income once retired, and on retirement distributions and pensions
   * before then (decimal); null = look up from stateOfResidence.
   */
  stateRetirementTaxRate: number | null;
  lifeExpectancy: number; // default from actuarial table
  spouseLifeExpectancy: number | null;
}

export interface Child {
  id: string;
  name: string;
  age: number;
  collegeType: 'inStatePublic' | 'outOfStatePublic' | 'private' | 'none';
  balance529: number;
  /** Yearly 529 contribution in today's dollars, until college starts. */
  annual529Contribution: number;
  gradSchoolHelp: number; // one-time
  rentSubsidy: number; // total over support period
  carHelp: number;
  weddingHelp: number;
  downPaymentHelp: number;
  supportStartAge: number; // default 22
  supportEndAge: number; // default 30
}

export interface IncomeInfo {
  earnedIncome: number;
  spouseEarnedIncome: number;
  /** Whether primary earned income is net self-employment income. */
  earnedIncomeIsSelfEmployment: boolean;
  /** Whether spouse earned income is net self-employment income. */
  spouseEarnedIncomeIsSelfEmployment: boolean;
  /** Annual raise as a DECIMAL fraction (0.03 = 3%), not a whole-number percent. */
  annualRaisePercent: number;
  /** Spouse's annual raise as a DECIMAL fraction (0.03 = 3%), not a whole-number percent. */
  spouseAnnualRaisePercent: number;
  /** Spouse's retirement age; null falls back to the household target retirement age. */
  spouseRetirementAge: number | null;
  // Planned income changes
  incomeChanges: IncomeChange[];
  socialSecurityAge: number; // claiming age
  spouseSocialSecurityAge: number | null;
  estimatedSSBenefit: number | null; // monthly at claiming age, null = auto-calculate
  spouseSSBenefit: number | null; // monthly at claiming age, null = auto-calculate
  // Earnings history behind the auto-calculated Social Security benefit
  /** Years with covered earnings so far; null = assume work since age 22. */
  yearsWorked: number | null;
  /** Average past covered earnings in today's dollars; null = current earned income. */
  averagePastEarnings: number | null;
  spouseYearsWorked: number | null;
  spouseAveragePastEarnings: number | null;
  pension: number; // annual
  pensionStartAge: number;
}

export interface IncomeChange {
  age: number;
  newIncome: number; // today's dollars
  description: string;
}

export interface Assets {
  taxableBrokerage: number;
  taxableCostBasisPercent: number; // 0-1, what % is cost basis
  traditional401k: number;
  traditionalIRA: number;
  rothIRA: number;
  rothContributions: number; // portion that's contributions (always accessible)
  hsa: number;
  cashSavings: number;
  otherAssets: number;
  otherAssetsDescription: string;
  annual401kContribution: number;
  annualRothContribution: number;
  annualTaxableContribution: number;
  annualHSAContribution: number;
}

export interface ExpenseCategory {
  name: string;
  annual: number;
  inflationRate?: number; // override general inflation for this category
}

export interface Expenses {
  categories: ExpenseCategory[];
  totalAnnual: number; // computed
  retirementSpendingPercent: number; // % of current, default 85
  retirementSpendingOverride: number | null; // absolute override; excludes housing and healthcare
  /**
   * Household healthcare per year once retired, in today's dollars; null = modeled
   * (ACA before 65, Medicare after). While anyone still works, the 'Healthcare'
   * expense category is used instead.
   */
  retirementHealthcareOverride: number | null;
}

export interface Housing {
  ownsHome: boolean;
  annualRent: number; // today's dollars; used when ownsHome is false
  homeValue: number;
  mortgageBalance: number;
  mortgageRate: number;
  mortgageYearsLeft: number;
  monthlyMortgagePayment: number;
  propertyTaxRate: number; // decimal
  homeInsurance: number;
  maintenanceAnnual: number;
  // Planned changes
  planToDownsize: boolean;
  downsizeAge: number;
  downsizeHomeValue: number;
  downsizeProceedsNet: number; // after selling costs and mortgage payoff, today's dollars
}

// ---------------------------------------------------------------------------
// One-Off Events
// ---------------------------------------------------------------------------

export interface OneOffExpense {
  id: string;
  name: string;
  category:
    | 'moving'
    | 'health'
    | 'parentCare'
    | 'homeRenovation'
    | 'legal'
    | 'vehicle'
    | 'business'
    | 'disaster'
    | 'other';
  amount: number;
  age: number; // when it happens
  recurring: boolean;
  recurringEndAge?: number;
  inflationAdjusted: boolean;
}

export interface Inheritance {
  id: string;
  description: string;
  amount: number; // today's dollars
  expectedAge: number; // age when you expect to receive it
  probability: number; // 0-1, likelihood
  taxable: boolean; // whether a non-retirement inheritance is taxable on receipt
  isRetirementAccount: boolean; // kept separate, paid out over ten years; taxable when withdrawn
}

// ---------------------------------------------------------------------------
// Catastrophic / Stress Events
// ---------------------------------------------------------------------------

export interface StressEvent {
  id: string;
  /** Key into STRESS_EVENT_PRESETS for preset-derived events; absent for custom events. */
  presetKey?: string;
  type:
    | 'recession'
    | 'jobLoss'
    | 'aiDisruption'
    | 'extendedBearMarket'
    | 'highInflation'
    | 'healthCrisis'
    | 'housingCrash'
    | 'custom';
  name: string;
  description: string;
  // Effects
  /**
   * Stock drop in the start year, on top of that year's normal return (e.g. -40
   * for 2008). Zero or negative; positive values are ignored.
   */
  marketDropPercent: number;
  incomeLossPercent: number; // e.g., -100 for full job loss
  incomeLossDurationYears: number;
  extraExpenseAnnual: number;
  extraExpenseDurationYears: number;
  /**
   * Decimal ADDED to normal annual inflation, general and healthcare (0.06 with
   * 3% inflation = 9%). Lasts as long as the event, at most
   * MAX_INFLATION_SPIKE_YEARS (see projection.ts). Negative lowers inflation.
   */
  inflationSpike: number;
  /**
   * Years for stocks held through the drop to climb back to where they would
   * have been; 0 = the drop is permanent.
   */
  recoveryYears: number;
  // When
  startAge: number;
  enabled: boolean;
}

// ---------------------------------------------------------------------------
// Assumptions
// ---------------------------------------------------------------------------

export interface Assumptions {
  nominalReturnRate: number; // default 0.07
  conservativeReturnRate: number; // default 0.05
  inflationRate: number; // default 0.03
  healthcareInflationRate: number; // default 0.055
  stockAllocation: number; // 0-1; bond allocation is 1 - stockAllocation
  withdrawalStrategy: 'constant' | 'percentOfPortfolio' | 'guardrails' | 'vpw';
  withdrawalRate: number; // default 0.04
  simulationMethod: 'fixed' | 'monteCarlo';
  monteCarloTrials: number; // default 10000
  targetRetirementAge: number;
  useConservativeReturns: boolean;
  // Glide path
  useGlidePath: boolean;
  /**
   * @deprecated Ignored by the engine — the glide path now starts from
   * `stockAllocation` to avoid an allocation jump at retirement.
   */
  glidPathStartStocks: number;
  glidePathEndStocks: number;
  glidePathYears: number;
  // Social Security reduction (e.g., 0.20 = expect 20% cut from projected benefits)
  socialSecurityReduction: number;
  /** Whether income below the ACA subsidy floor means Medicaid (true) or full-price coverage (false). */
  assumeMedicaid: boolean;
}

// ---------------------------------------------------------------------------
// Full Plan
// ---------------------------------------------------------------------------

export interface FirePlan {
  personal: PersonalInfo;
  children: Child[];
  income: IncomeInfo;
  assets: Assets;
  expenses: Expenses;
  housing: Housing;
  oneOffExpenses: OneOffExpense[];
  inheritances: Inheritance[];
  stressEvents: StressEvent[];
  assumptions: Assumptions;
}

// ---------------------------------------------------------------------------
// Output Types
// ---------------------------------------------------------------------------

export interface YearProjection {
  year: number;
  age: number;
  spouseAge: number | null;
  // Income
  earnedIncome: number;
  spouseEarnedIncome: number;
  socialSecurity: number;
  spouseSocialSecurity: number;
  pension: number;
  investmentIncome: number; // withdrawals
  inheritanceReceived: number;
  totalIncome: number;
  // Expenses
  livingExpenses: number;
  housing: number;
  healthcare: number;
  childEducation: number;
  /** Out-of-pocket education actually paid from cash flow after 529 coverage (nominal). */
  educationFromPocket: number;
  childSupport: number;
  oneOffExpenses: number;
  stressEventCosts: number;
  totalExpenses: number;
  /** Expenses/taxes that could not be funded after exhausting all modeled accounts. */
  unfundedExpenses: number;
  // Taxes
  federalTax: number;
  stateTax: number;
  ficaTax: number;
  capitalGainsTax: number;
  totalTax: number;
  effectiveTaxRate: number;
  // Tax detail: income composition
  ordinaryIncome: number;
  longTermCapitalGains: number; // realized gains and qualified dividends
  taxableSocialSecurity: number;
  // Portfolio
  portfolioStart: number;
  portfolioGrowth: number;
  portfolioWithdrawals: number;
  portfolioContributions: number; // planned contributions + surplus redeposited into taxable
  /** Paid into 529 plans this year. 529 balances are not part of the portfolio. */
  contributions529: number;
  /**
   * Lump sums deposited into investment accounts this year: inheritances, downsize
   * proceeds, and 529 money left over after college.
   */
  lumpSumAdditions: number;
  portfolioEnd: number;
  // In today's dollars
  /** Cumulative stress-aware price index for this year (1.0 = simulation start; unrounded). */
  priceIndex: number;
  portfolioEndReal: number;
  totalExpensesReal: number;
  totalIncomeReal: number;
  // Breakdown by account
  taxableBalance: number;
  traditionalBalance: number; // includes inherited retirement accounts
  rothBalance: number;
  hsaBalance: number;
  cashBalance: number;
  // Events
  events: string[]; // descriptions of what happened this year
  // Status
  isRetired: boolean;
  isFinanciallyIndependent: boolean;
}

export interface SimulationResult {
  projections: YearProjection[];
  successRate: number; // 0-1
  fireAge: number | null; // age FI is achieved
  fireYear: number | null;
  medianEndingPortfolio: number;
  worstCaseEndingPortfolio: number;
  percentile10Portfolio: number;
  percentile25Portfolio: number;
  percentile75Portfolio: number;
  percentile90Portfolio: number;
  // Monte Carlo specific
  monteCarloResults?: MonteCarloResult;
}

export interface MonteCarloResult {
  successRate: number;
  percentilePortfolios: {
    year: number;
    p10: number;
    p25: number;
    p50: number;
    p75: number;
    p90: number;
  }[];
  failureYearDistribution: { year: number; count: number }[];
}

// ---------------------------------------------------------------------------
// Location Presets
// ---------------------------------------------------------------------------

export interface LocationPreset {
  name: string;
  region: string;
  homeValue: number;
  propertyTaxRate: number;
  stateIncomeTaxRate: number;
  foodMultiplier: number; // 1.0 = national average
  utilitiesAnnual: number;
  homeInsurance: number;
  transportMultiplier: number;
}

// ---------------------------------------------------------------------------
// Default Expense Categories
// ---------------------------------------------------------------------------

export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { name: 'Groceries & Household', annual: 18000 },
  { name: 'Dining Out', annual: 7200 },
  { name: 'Transportation', annual: 12000 },
  // While working: your share of employer premiums plus out-of-pocket costs
  { name: 'Healthcare', annual: 4000, inflationRate: 0.055 },
  { name: 'Utilities', annual: 4800 },
  { name: 'Internet & Phone', annual: 3600 },
  { name: 'Clothing', annual: 4000 },
  { name: 'Entertainment & Streaming', annual: 3000 },
  { name: 'Personal Care', annual: 2400 },
  { name: 'Travel (Domestic)', annual: 5000 },
  { name: 'Travel (International)', annual: 10000 },
  { name: 'Gifts & Holidays', annual: 3000 },
  { name: 'Charitable Giving', annual: 3000 },
  { name: 'Gym & Fitness', annual: 2000 },
  { name: 'Professional Fees', annual: 1000 },
  { name: 'Miscellaneous', annual: 5000 },
];

// ---------------------------------------------------------------------------
// Stress Event Presets
//
// inflationSpike is on top of normal inflation. Recessions whose inflation was
// normal or lower use 0, so that a crash never makes a plan cheaper.
// ---------------------------------------------------------------------------

export const STRESS_EVENT_PRESETS: Record<
  string,
  Omit<StressEvent, 'id' | 'startAge' | 'enabled'>
> = {
  recession2008: {
    type: 'recession',
    name: '2008-Style Recession',
    description:
      'Major financial crisis with ~40% market drop, job losses, 4-5 year recovery',
    marketDropPercent: -40,
    incomeLossPercent: -20,
    incomeLossDurationYears: 1,
    extraExpenseAnnual: 0,
    extraExpenseDurationYears: 0,
    inflationSpike: 0,
    recoveryYears: 5,
  },
  greatDepression: {
    type: 'extendedBearMarket',
    name: 'Extended Bear Market (Depression-Scale)',
    description:
      '50%+ market decline over several years with slow recovery',
    marketDropPercent: -55,
    incomeLossPercent: -30,
    incomeLossDurationYears: 3,
    extraExpenseAnnual: 0,
    extraExpenseDurationYears: 0,
    inflationSpike: 0,
    recoveryYears: 10,
  },
  aiDisruption: {
    type: 'aiDisruption',
    name: 'AI-Driven Job Market Collapse',
    description:
      'Widespread job displacement from AI. Prolonged income loss, moderate market impact.',
    marketDropPercent: -15,
    incomeLossPercent: -100,
    incomeLossDurationYears: 3,
    extraExpenseAnnual: 10000,
    extraExpenseDurationYears: 3,
    inflationSpike: 0.01,
    recoveryYears: 5,
  },
  stagflation: {
    type: 'highInflation',
    name: '1970s-Style Stagflation',
    description:
      'High inflation (8-12%) with stagnant markets for a decade',
    marketDropPercent: -15,
    incomeLossPercent: 0,
    incomeLossDurationYears: 0,
    extraExpenseAnnual: 15000,
    extraExpenseDurationYears: 5,
    inflationSpike: 0.06,
    recoveryYears: 8,
  },
  healthCrisis: {
    type: 'healthCrisis',
    name: 'Major Health Crisis',
    description:
      'Serious health event requiring extended treatment and reduced work capacity',
    marketDropPercent: 0,
    incomeLossPercent: -50,
    incomeLossDurationYears: 2,
    extraExpenseAnnual: 50000,
    extraExpenseDurationYears: 3,
    inflationSpike: 0,
    recoveryYears: 0,
  },
  housingCrash: {
    type: 'housingCrash',
    name: 'Housing Market Crash',
    description:
      'Home values drop 30%, overall market impact, extended recovery',
    marketDropPercent: -30,
    incomeLossPercent: -10,
    incomeLossDurationYears: 2,
    extraExpenseAnnual: 0,
    extraExpenseDurationYears: 0,
    inflationSpike: 0,
    recoveryYears: 6,
  },
  pandemic: {
    type: 'recession',
    name: 'Pandemic / Black Swan Event',
    description:
      'Sudden severe disruption with fast recovery but lasting effects',
    marketDropPercent: -35,
    incomeLossPercent: -30,
    incomeLossDurationYears: 1,
    extraExpenseAnnual: 5000,
    extraExpenseDurationYears: 2,
    inflationSpike: 0.02,
    recoveryYears: 2,
  },
};

// ---------------------------------------------------------------------------
// One-Off Expense Presets
// ---------------------------------------------------------------------------

export const ONE_OFF_EXPENSE_PRESETS: Record<
  string,
  {
    category: OneOffExpense['category'];
    name: string;
    amount: number;
    description: string;
  }
> = {
  relocation: {
    category: 'moving',
    name: 'Major Relocation',
    amount: 30000,
    description: 'Moving costs, temporary housing, travel',
  },
  localMove: {
    category: 'moving',
    name: 'Local Move',
    amount: 10000,
    description: 'Moving within same metro area',
  },
  majorSurgery: {
    category: 'health',
    name: 'Major Surgery (with insurance)',
    amount: 25000,
    description: 'Out-of-pocket max + recovery costs',
  },
  chronicDiagnosis: {
    category: 'health',
    name: 'Chronic Condition (annual)',
    amount: 15000,
    description: 'Ongoing treatment, medications, specialists',
  },
  parentCareAssisted: {
    category: 'parentCare',
    name: 'Parent Assisted Living (annual)',
    amount: 60000,
    description: 'Assisted living facility contribution per parent',
  },
  parentCareInHome: {
    category: 'parentCare',
    name: 'Parent In-Home Care (annual)',
    amount: 40000,
    description: 'Home health aide support per parent',
  },
  parentEmergency: {
    category: 'parentCare',
    name: 'Parent Medical Emergency',
    amount: 30000,
    description: 'Emergency travel, medical bills, support',
  },
  kitchenRenovation: {
    category: 'homeRenovation',
    name: 'Kitchen Renovation',
    amount: 50000,
    description: 'Major kitchen remodel',
  },
  roofReplacement: {
    category: 'homeRenovation',
    name: 'Roof Replacement',
    amount: 20000,
    description: 'Full roof replacement',
  },
  newCar: {
    category: 'vehicle',
    name: 'New Car Purchase',
    amount: 45000,
    description: 'New vehicle purchase',
  },
  usedCar: {
    category: 'vehicle',
    name: 'Used Car Purchase',
    amount: 25000,
    description: 'Used vehicle purchase',
  },
  startBusiness: {
    category: 'business',
    name: 'Start Small Business',
    amount: 50000,
    description: 'Initial business investment',
  },
  legalDispute: {
    category: 'legal',
    name: 'Legal Dispute',
    amount: 30000,
    description: 'Attorney fees and legal costs',
  },
  divorceSettlement: {
    category: 'legal',
    name: 'Divorce Settlement',
    amount: 100000,
    description: 'Legal fees, settlement costs, restructuring',
  },
  naturalDisaster: {
    category: 'disaster',
    name: 'Natural Disaster Recovery',
    amount: 40000,
    description: 'Insurance deductible + uncovered losses',
  },
};
