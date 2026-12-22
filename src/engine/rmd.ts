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
//
// A surviving spouse can treat the inherited account as their own: after a
// death, pass the SURVIVOR's age and birth year.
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
// Inherited Retirement Accounts (Non-Spouse Beneficiary)
//
// The account must be empty by the end of the 10th year after the year of
// death. Level payouts over those 10 years spread the tax, and also cover the
// yearly minimum that applies when the original owner had started RMDs.
// Payouts are ordinary income, with no 10% early-withdrawal penalty at any age.
// ---------------------------------------------------------------------------

const INHERITED_PAYOUT_YEARS = 10;

/**
 * This year's payout from an inherited retirement account.
 *
 * @param balance - Current balance of the inherited account
 * @param yearsSinceInheritance - 0 in the year of inheritance, when nothing is due
 */
export function getInheritedAccountPayout(
  balance: number,
  yearsSinceInheritance: number,
): number {
  if (balance <= 0 || yearsSinceInheritance <= 0) return 0;
  const payoutsLeft = Math.max(INHERITED_PAYOUT_YEARS + 1 - yearsSinceInheritance, 1);
  return balance / payoutsLeft;
}
