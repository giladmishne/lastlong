// ============================================================================
// Required Minimum Distribution (RMD) Calculator
// SECURE 2.0 Act compliant
// Pure computation - no external API calls
// ============================================================================

// ---------------------------------------------------------------------------
// SECURE 2.0 RMD Starting Age
//
// Born 1951-1959: RMDs start at 73
// Born 1960 or later: RMDs start at 75
// ---------------------------------------------------------------------------

export function getRMDStartAge(birthYear: number): number {
  if (birthYear <= 1950) return 72;
  if (birthYear <= 1959) return 73;
  return 75; // Born 1960+
}

// ---------------------------------------------------------------------------
// Uniform Lifetime Table (IRS Table III)
// Used for most account owners during their lifetime
// Maps age to distribution period (divisor)
// ---------------------------------------------------------------------------

const UNIFORM_LIFETIME_TABLE: Record<number, number> = {
  72: 27.4,
  73: 26.5,
  74: 25.5,
  75: 24.6,
  76: 23.7,
  77: 22.9,
  78: 22.0,
  79: 21.1,
  80: 20.2,
  81: 19.4,
  82: 18.5,
  83: 17.7,
  84: 16.8,
  85: 16.0,
  86: 15.2,
  87: 14.4,
  88: 13.7,
  89: 12.9,
  90: 12.2,
  91: 11.5,
  92: 10.8,
  93: 10.1,
  94: 9.5,
  95: 8.9,
  96: 8.4,
  97: 7.8,
  98: 7.3,
  99: 6.8,
  100: 6.4,
  101: 6.0,
  102: 5.6,
  103: 5.2,
  104: 4.9,
  105: 4.6,
  106: 4.3,
  107: 4.1,
  108: 3.9,
  109: 3.7,
  110: 3.5,
  111: 3.4,
  112: 3.3,
  113: 3.1,
  114: 3.0,
  115: 2.9,
  116: 2.8,
  117: 2.7,
  118: 2.5,
  119: 2.3,
  120: 2.0,
};

// ---------------------------------------------------------------------------
// Get Distribution Period
// For ages beyond 120, use 2.0 (minimum)
// For ages below 72, return 0 (no RMD required)
// ---------------------------------------------------------------------------

export function getDistributionPeriod(age: number): number {
  if (age < 72) return 0;
  if (age > 120) return 2.0;
  return UNIFORM_LIFETIME_TABLE[age] ?? 2.0;
}

// ---------------------------------------------------------------------------
// Calculate RMD
//
// RMD = Prior year-end balance / Distribution period
//
// The balance used is the December 31 balance of the prior year.
// The first RMD can be delayed until April 1 of the year after reaching
// the RMD start age, but then two RMDs would be taken that year.
// For simplicity, we assume RMDs are taken in the year they're due.
// ---------------------------------------------------------------------------

export function calculateRMD(
  age: number,
  traditionalBalance: number,
  birthYear: number,
): number {
  const startAge = getRMDStartAge(birthYear);

  // No RMD required before start age
  if (age < startAge) return 0;

  // No RMD if balance is 0 or negative
  if (traditionalBalance <= 0) return 0;

  const distributionPeriod = getDistributionPeriod(age);

  // Safety check: distribution period should never be 0
  if (distributionPeriod <= 0) return traditionalBalance;

  const rmd = traditionalBalance / distributionPeriod;

  // Round to nearest cent
  return Math.round(rmd * 100) / 100;
}

// ---------------------------------------------------------------------------
// Calculate RMD as Percentage
// Useful for display purposes
// ---------------------------------------------------------------------------

export function getRMDPercentage(age: number): number {
  const period = getDistributionPeriod(age);
  if (period <= 0) return 0;
  return 1 / period;
}

// ---------------------------------------------------------------------------
// Project RMDs Over Time
// Returns array of { age, rmd, remainingBalance } assuming a constant
// growth rate and RMD withdrawals.
// ---------------------------------------------------------------------------

export interface RMDProjection {
  age: number;
  yearStartBalance: number;
  rmd: number;
  yearEndBalance: number;
}

export function projectRMDs(
  startAge: number,
  initialBalance: number,
  birthYear: number,
  annualReturnRate: number,
  endAge: number = 100,
): RMDProjection[] {
  const projections: RMDProjection[] = [];
  let balance = initialBalance;

  for (let age = startAge; age <= endAge; age++) {
    const yearStartBalance = balance;
    const rmd = calculateRMD(age, balance, birthYear);

    // Withdraw RMD
    balance -= rmd;

    // Apply growth to remaining balance
    balance *= 1 + annualReturnRate;

    // Prevent negative balance
    balance = Math.max(balance, 0);

    projections.push({
      age,
      yearStartBalance: Math.round(yearStartBalance * 100) / 100,
      rmd: Math.round(rmd * 100) / 100,
      yearEndBalance: Math.round(balance * 100) / 100,
    });

    if (balance <= 0) break;
  }

  return projections;
}

// ---------------------------------------------------------------------------
// Roth Conversion Analysis Helper
//
// Calculates the tax-optimal Roth conversion amount to fill up a bracket.
// This is not an RMD, but it's often used in conjunction with RMD planning.
// ---------------------------------------------------------------------------

export function calculateRothConversionToFillBracket(
  currentOrdinaryIncome: number,
  bracketCeiling: number,
  standardDeduction: number,
): number {
  const taxableIncome = Math.max(currentOrdinaryIncome - standardDeduction, 0);
  const roomInBracket = Math.max(bracketCeiling - taxableIncome, 0);
  return roomInBracket;
}

// ---------------------------------------------------------------------------
// Check if RMDs apply this year
// ---------------------------------------------------------------------------

export function isRMDRequired(age: number, birthYear: number): boolean {
  return age >= getRMDStartAge(birthYear);
}
