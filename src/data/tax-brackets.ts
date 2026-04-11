// ============================================================================
// 2025 Federal Tax Data
// Source: IRS Revenue Procedure 2024-40
// ============================================================================

// ---------------------------------------------------------------------------
// Filing Status Type
// ---------------------------------------------------------------------------

export type FilingStatus = 'single' | 'married' | 'headOfHousehold';

// ---------------------------------------------------------------------------
// Federal Income Tax Brackets (2025)
// ---------------------------------------------------------------------------

export interface TaxBracket {
  min: number;
  max: number; // Infinity for the top bracket
  rate: number;
}

export const FEDERAL_TAX_BRACKETS: Record<FilingStatus, TaxBracket[]> = {
  single: [
    { min: 0,      max: 11925,   rate: 0.10 },
    { min: 11925,  max: 48475,   rate: 0.12 },
    { min: 48475,  max: 103350,  rate: 0.22 },
    { min: 103350, max: 197300,  rate: 0.24 },
    { min: 197300, max: 250525,  rate: 0.32 },
    { min: 250525, max: 626350,  rate: 0.35 },
    { min: 626350, max: Infinity, rate: 0.37 },
  ],
  married: [
    { min: 0,      max: 23850,   rate: 0.10 },
    { min: 23850,  max: 96950,   rate: 0.12 },
    { min: 96950,  max: 206700,  rate: 0.22 },
    { min: 206700, max: 394600,  rate: 0.24 },
    { min: 394600, max: 501050,  rate: 0.32 },
    { min: 501050, max: 751600,  rate: 0.35 },
    { min: 751600, max: Infinity, rate: 0.37 },
  ],
  headOfHousehold: [
    { min: 0,      max: 17000,   rate: 0.10 },
    { min: 17000,  max: 64850,   rate: 0.12 },
    { min: 64850,  max: 103350,  rate: 0.22 },
    { min: 103350, max: 197300,  rate: 0.24 },
    { min: 197300, max: 250500,  rate: 0.32 },
    { min: 250500, max: 626350,  rate: 0.35 },
    { min: 626350, max: Infinity, rate: 0.37 },
  ],
};

// ---------------------------------------------------------------------------
// Standard Deduction (2025)
// ---------------------------------------------------------------------------

export const STANDARD_DEDUCTION: Record<FilingStatus, number> = {
  single: 15000,
  married: 30000,
  headOfHousehold: 22500,
};

/**
 * Additional standard deduction for taxpayers age 65+ or blind.
 * Per person, per qualifying condition.
 */
export const ADDITIONAL_STANDARD_DEDUCTION: Record<FilingStatus, number> = {
  single: 2000,
  married: 1600, // per qualifying spouse
  headOfHousehold: 2000,
};

// ---------------------------------------------------------------------------
// Long-Term Capital Gains & Qualified Dividends Brackets (2025)
// ---------------------------------------------------------------------------

export const CAPITAL_GAINS_BRACKETS: Record<FilingStatus, TaxBracket[]> = {
  single: [
    { min: 0,      max: 48350,   rate: 0.00 },
    { min: 48350,  max: 533400,  rate: 0.15 },
    { min: 533400, max: Infinity, rate: 0.20 },
  ],
  married: [
    { min: 0,      max: 96700,   rate: 0.00 },
    { min: 96700,  max: 600050,  rate: 0.15 },
    { min: 600050, max: Infinity, rate: 0.20 },
  ],
  headOfHousehold: [
    { min: 0,      max: 64750,   rate: 0.00 },
    { min: 64750,  max: 566700,  rate: 0.15 },
    { min: 566700, max: Infinity, rate: 0.20 },
  ],
};

// ---------------------------------------------------------------------------
// Net Investment Income Tax (NIIT) - 3.8% Surtax
// Applies to lesser of net investment income or excess MAGI over threshold
// ---------------------------------------------------------------------------

export const NIIT_RATE = 0.038;

export const NIIT_THRESHOLDS: Record<FilingStatus, number> = {
  single: 200000,
  married: 250000,
  headOfHousehold: 200000,
};

// ---------------------------------------------------------------------------
// FICA / Payroll Taxes (2025)
// ---------------------------------------------------------------------------

export const FICA = {
  socialSecurityRate: 0.062, // employee portion
  socialSecurityWageCap: 176100, // 2025 wage base
  medicareRate: 0.0145, // employee portion
  additionalMedicareRate: 0.009, // on earnings above threshold
  additionalMedicareThreshold: {
    single: 200000,
    married: 250000,
    headOfHousehold: 200000,
  } as Record<FilingStatus, number>,
};

/**
 * Self-employment tax rates (combined employer + employee).
 * Self-employed pay both halves but deduct the employer portion.
 */
export const SELF_EMPLOYMENT_TAX = {
  socialSecurityRate: 0.124, // 6.2% x 2
  medicareRate: 0.029, // 1.45% x 2
  deductiblePortion: 0.5, // can deduct 50% of SE tax
};

// ---------------------------------------------------------------------------
// AMT (Alternative Minimum Tax) Exemptions (2025)
// ---------------------------------------------------------------------------

export const AMT_EXEMPTION: Record<FilingStatus, number> = {
  single: 88100,
  married: 137000,
  headOfHousehold: 88100,
};

export const AMT_PHASEOUT_THRESHOLD: Record<FilingStatus, number> = {
  single: 626350,
  married: 1252700,
  headOfHousehold: 626350,
};

export const AMT_RATES = {
  rate1: 0.26,
  rate1Limit: { single: 239100, married: 239100, headOfHousehold: 239100 } as Record<FilingStatus, number>,
  rate2: 0.28,
};

// ---------------------------------------------------------------------------
// Medicare IRMAA Surcharges (2025)
// Income-Related Monthly Adjustment Amount for Medicare Part B & D
// Based on MAGI from 2 years prior
// ---------------------------------------------------------------------------

export interface IRMAABracket {
  magiMin: number;
  magiMax: number;
  partBMonthly: number; // additional monthly premium
  partDMonthly: number; // additional monthly premium
}

export const IRMAA_BRACKETS_SINGLE: IRMAABracket[] = [
  { magiMin: 0,      magiMax: 106000,  partBMonthly: 0,     partDMonthly: 0 },
  { magiMin: 106000, magiMax: 133000,  partBMonthly: 74.0,  partDMonthly: 13.70 },
  { magiMin: 133000, magiMax: 167000,  partBMonthly: 185.0, partDMonthly: 35.30 },
  { magiMin: 167000, magiMax: 200000,  partBMonthly: 295.9, partDMonthly: 56.90 },
  { magiMin: 200000, magiMax: 500000,  partBMonthly: 406.9, partDMonthly: 78.50 },
  { magiMin: 500000, magiMax: Infinity, partBMonthly: 443.9, partDMonthly: 85.80 },
];

export const IRMAA_BRACKETS_MARRIED: IRMAABracket[] = [
  { magiMin: 0,      magiMax: 212000,  partBMonthly: 0,     partDMonthly: 0 },
  { magiMin: 212000, magiMax: 266000,  partBMonthly: 74.0,  partDMonthly: 13.70 },
  { magiMin: 266000, magiMax: 334000,  partBMonthly: 185.0, partDMonthly: 35.30 },
  { magiMin: 334000, magiMax: 400000,  partBMonthly: 295.9, partDMonthly: 56.90 },
  { magiMin: 400000, magiMax: 750000,  partBMonthly: 406.9, partDMonthly: 78.50 },
  { magiMin: 750000, magiMax: Infinity, partBMonthly: 443.9, partDMonthly: 85.80 },
];

// ---------------------------------------------------------------------------
// Retirement Account Contribution Limits (2025)
// ---------------------------------------------------------------------------

export const CONTRIBUTION_LIMITS = {
  traditional401k: 23500,
  traditional401kCatchUp: 7500, // age 50-59 and 64+
  traditional401kSuperCatchUp: 11250, // age 60-63 (SECURE 2.0)
  rothIRA: 7000,
  rothIRACatchUp: 1000, // age 50+
  rothIRAIncomePhaseout: {
    single: { start: 150000, end: 165000 },
    married: { start: 236000, end: 246000 },
    headOfHousehold: { start: 150000, end: 165000 },
  } as Record<FilingStatus, { start: number; end: number }>,
  traditionalIRADeductionPhaseout: {
    // When covered by employer plan
    single: { start: 79000, end: 89000 },
    married: { start: 126000, end: 146000 }, // active participant
    headOfHousehold: { start: 79000, end: 89000 },
  } as Record<FilingStatus, { start: number; end: number }>,
  hsaFamily: 8550,
  hsaIndividual: 4300,
  hsaCatchUp: 1000, // age 55+
};

// ---------------------------------------------------------------------------
// Social Security (2025)
// ---------------------------------------------------------------------------

export const SOCIAL_SECURITY = {
  // Maximum taxable earnings
  maxTaxableEarnings: 176100,
  // Full retirement age by birth year (simplified)
  fullRetirementAge: 67, // for those born 1960+
  // Benefit reduction for early claiming (per month before FRA)
  earlyReductionFirst36Months: 5 / 900, // ~0.5556% per month
  earlyReductionAfter36Months: 5 / 1200, // ~0.4167% per month
  // Delayed retirement credits (per month after FRA, up to age 70)
  delayedRetirementCredit: 2 / 300, // ~0.6667% per month = 8% per year
  // Earnings test (before FRA)
  earningsTestExemptAmount: 23400, // 2025
  earningsTestWithholdRate: 0.50, // $1 for every $2 over limit
  earningsTestExemptAmountYearOfFRA: 62160,
  earningsTestWithholdRateYearOfFRA: 1 / 3, // $1 for every $3 over limit
  // Taxation of benefits thresholds
  taxThresholds: {
    single: { tier1: 25000, tier2: 34000 },
    married: { tier1: 32000, tier2: 44000 },
    headOfHousehold: { tier1: 25000, tier2: 34000 },
  } as Record<FilingStatus, { tier1: number; tier2: number }>,
  // Up to 50% taxable if between tier1 and tier2, up to 85% taxable above tier2
  tier1TaxablePercent: 0.50,
  tier2TaxablePercent: 0.85,
  // Maximum monthly benefit at FRA (2025)
  maxMonthlyBenefitAtFRA: 4018,
  // COLA assumption
  colaAssumption: 0.025, // 2.5% annual COLA
};

// ---------------------------------------------------------------------------
// Tax Calculation Utilities
// ---------------------------------------------------------------------------

/**
 * Calculate progressive tax using a bracket schedule.
 *
 * @param taxableIncome - The taxable income amount
 * @param brackets - The bracket schedule to apply
 * @returns Total tax owed
 */
export function calculateProgressiveTax(
  taxableIncome: number,
  brackets: TaxBracket[],
): number {
  if (taxableIncome <= 0) return 0;

  let tax = 0;
  for (const bracket of brackets) {
    if (taxableIncome <= bracket.min) break;
    const taxableInBracket = Math.min(taxableIncome, bracket.max) - bracket.min;
    tax += taxableInBracket * bracket.rate;
  }
  return tax;
}

/**
 * Calculate the marginal tax rate for a given income level.
 *
 * @param taxableIncome - The taxable income
 * @param brackets - The bracket schedule
 * @returns The marginal rate
 */
export function getMarginalRate(
  taxableIncome: number,
  brackets: TaxBracket[],
): number {
  if (taxableIncome <= 0) return 0;
  for (const bracket of brackets) {
    if (taxableIncome > bracket.min && taxableIncome <= bracket.max) {
      return bracket.rate;
    }
  }
  return brackets[brackets.length - 1].rate;
}

/**
 * Calculate federal income tax for a given taxable income and filing status.
 * Does NOT include capital gains, FICA, or NIIT.
 *
 * @param taxableIncome - Ordinary taxable income (after deductions)
 * @param filingStatus - Filing status
 * @returns Federal income tax on ordinary income
 */
export function calculateFederalIncomeTax(
  taxableIncome: number,
  filingStatus: FilingStatus,
): number {
  return calculateProgressiveTax(taxableIncome, FEDERAL_TAX_BRACKETS[filingStatus]);
}

/**
 * Calculate long-term capital gains tax.
 * The capital gains brackets stack on top of ordinary income.
 *
 * @param ordinaryTaxableIncome - Ordinary taxable income (for stacking)
 * @param longTermGains - Long-term capital gains amount
 * @param filingStatus - Filing status
 * @returns Capital gains tax
 */
export function calculateCapitalGainsTax(
  ordinaryTaxableIncome: number,
  longTermGains: number,
  filingStatus: FilingStatus,
): number {
  if (longTermGains <= 0) return 0;

  const brackets = CAPITAL_GAINS_BRACKETS[filingStatus];
  let tax = 0;
  // Capital gains stack on top of ordinary income
  let filled = Math.max(0, ordinaryTaxableIncome);
  let remaining = longTermGains;

  for (const bracket of brackets) {
    if (remaining <= 0) break;
    if (filled >= bracket.max) continue;

    const spaceInBracket = bracket.max - Math.max(filled, bracket.min);
    const taxableInBracket = Math.min(remaining, spaceInBracket);

    if (taxableInBracket > 0) {
      tax += taxableInBracket * bracket.rate;
      remaining -= taxableInBracket;
      filled += taxableInBracket;
    }
  }

  return tax;
}

/**
 * Calculate Net Investment Income Tax (NIIT).
 * 3.8% on the lesser of net investment income or excess MAGI over threshold.
 *
 * @param magi - Modified Adjusted Gross Income
 * @param netInvestmentIncome - Total net investment income (dividends, interest, cap gains, etc.)
 * @param filingStatus - Filing status
 * @returns NIIT amount
 */
export function calculateNIIT(
  magi: number,
  netInvestmentIncome: number,
  filingStatus: FilingStatus,
): number {
  const threshold = NIIT_THRESHOLDS[filingStatus];
  const excessMagi = Math.max(0, magi - threshold);
  if (excessMagi <= 0 || netInvestmentIncome <= 0) return 0;
  return Math.min(excessMagi, netInvestmentIncome) * NIIT_RATE;
}

/**
 * Calculate FICA taxes (employee portion only).
 *
 * @param earnedIncome - W-2 earned income
 * @param filingStatus - Filing status
 * @returns Object with Social Security tax, Medicare tax, and total
 */
export function calculateFICA(
  earnedIncome: number,
  filingStatus: FilingStatus,
): { socialSecurity: number; medicare: number; additionalMedicare: number; total: number } {
  if (earnedIncome <= 0) {
    return { socialSecurity: 0, medicare: 0, additionalMedicare: 0, total: 0 };
  }

  const socialSecurity = Math.min(earnedIncome, FICA.socialSecurityWageCap) * FICA.socialSecurityRate;
  const medicare = earnedIncome * FICA.medicareRate;

  const additionalMedicareThreshold = FICA.additionalMedicareThreshold[filingStatus];
  const additionalMedicare =
    earnedIncome > additionalMedicareThreshold
      ? (earnedIncome - additionalMedicareThreshold) * FICA.additionalMedicareRate
      : 0;

  return {
    socialSecurity,
    medicare,
    additionalMedicare,
    total: socialSecurity + medicare + additionalMedicare,
  };
}

/**
 * Calculate the taxable portion of Social Security benefits.
 *
 * @param ssBenefits - Total annual Social Security benefits
 * @param otherIncome - All other income (for provisional income calculation)
 * @param filingStatus - Filing status
 * @returns The portion of SS benefits that is taxable
 */
export function calculateTaxableSSBenefits(
  ssBenefits: number,
  otherIncome: number,
  filingStatus: FilingStatus,
): number {
  if (ssBenefits <= 0) return 0;

  // Provisional income = other income + 50% of SS benefits
  const provisionalIncome = otherIncome + ssBenefits * 0.5;
  const thresholds = SOCIAL_SECURITY.taxThresholds[filingStatus];

  if (provisionalIncome <= thresholds.tier1) {
    return 0;
  }

  if (provisionalIncome <= thresholds.tier2) {
    // Up to 50% of benefits are taxable
    const excess = provisionalIncome - thresholds.tier1;
    return Math.min(ssBenefits * 0.5, excess * 0.5);
  }

  // Up to 85% of benefits are taxable
  const tier1Taxable = Math.min(
    ssBenefits * 0.5,
    (thresholds.tier2 - thresholds.tier1) * 0.5,
  );
  const tier2Excess = provisionalIncome - thresholds.tier2;
  const tier2Taxable = tier2Excess * 0.85;

  return Math.min(ssBenefits * 0.85, tier1Taxable + tier2Taxable);
}

/**
 * Get annual IRMAA surcharge based on MAGI (from 2 years prior).
 *
 * @param magi - Modified Adjusted Gross Income from 2 years prior
 * @param filingStatus - Filing status
 * @returns Annual surcharge (Part B + Part D combined, for one person)
 */
export function calculateIRMAA(
  magi: number,
  filingStatus: FilingStatus,
): number {
  const brackets =
    filingStatus === 'married' ? IRMAA_BRACKETS_MARRIED : IRMAA_BRACKETS_SINGLE;

  for (const bracket of brackets) {
    if (magi >= bracket.magiMin && magi < bracket.magiMax) {
      return (bracket.partBMonthly + bracket.partDMonthly) * 12;
    }
  }

  // Above all thresholds - use the highest bracket
  const top = brackets[brackets.length - 1];
  return (top.partBMonthly + top.partDMonthly) * 12;
}

/**
 * Determine the standard deduction, including additional deduction for age 65+.
 *
 * @param filingStatus - Filing status
 * @param age - Taxpayer's age
 * @param spouseAge - Spouse's age (null if no spouse)
 * @returns Total standard deduction
 */
export function getStandardDeduction(
  filingStatus: FilingStatus,
  age: number,
  spouseAge: number | null,
): number {
  let deduction = STANDARD_DEDUCTION[filingStatus];

  if (age >= 65) {
    deduction += ADDITIONAL_STANDARD_DEDUCTION[filingStatus];
  }

  if (filingStatus === 'married' && spouseAge !== null && spouseAge >= 65) {
    deduction += ADDITIONAL_STANDARD_DEDUCTION.married;
  }

  return deduction;
}

/**
 * Get the 401k contribution limit, accounting for catch-up provisions.
 *
 * @param age - Taxpayer's age
 * @returns Maximum employee 401k contribution
 */
export function get401kLimit(age: number): number {
  if (age >= 60 && age <= 63) {
    return CONTRIBUTION_LIMITS.traditional401k + CONTRIBUTION_LIMITS.traditional401kSuperCatchUp;
  }
  if (age >= 50) {
    return CONTRIBUTION_LIMITS.traditional401k + CONTRIBUTION_LIMITS.traditional401kCatchUp;
  }
  return CONTRIBUTION_LIMITS.traditional401k;
}

/**
 * Get the Roth IRA contribution limit, accounting for income phaseout.
 *
 * @param magi - Modified Adjusted Gross Income
 * @param age - Taxpayer's age
 * @param filingStatus - Filing status
 * @returns Maximum Roth IRA contribution allowed
 */
export function getRothIRALimit(
  magi: number,
  age: number,
  filingStatus: FilingStatus,
): number {
  const baseLimit = CONTRIBUTION_LIMITS.rothIRA + (age >= 50 ? CONTRIBUTION_LIMITS.rothIRACatchUp : 0);
  const phaseout = CONTRIBUTION_LIMITS.rothIRAIncomePhaseout[filingStatus];

  if (magi <= phaseout.start) return baseLimit;
  if (magi >= phaseout.end) return 0;

  const ratio = (phaseout.end - magi) / (phaseout.end - phaseout.start);
  // Round up to nearest $10 per IRS rules
  return Math.ceil((baseLimit * ratio) / 10) * 10;
}

/**
 * Get the HSA contribution limit.
 *
 * @param age - Taxpayer's age
 * @param isFamily - Whether the HDHP covers a family
 * @returns Maximum HSA contribution
 */
export function getHSALimit(age: number, isFamily: boolean): number {
  const base = isFamily ? CONTRIBUTION_LIMITS.hsaFamily : CONTRIBUTION_LIMITS.hsaIndividual;
  return base + (age >= 55 ? CONTRIBUTION_LIMITS.hsaCatchUp : 0);
}
