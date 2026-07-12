// ============================================================================
// 2025 Federal Tax Data
// Sources: IRS Revenue Procedure 2024-40; One Big Beautiful Bill Act (OBBBA,
//          enacted 2025-07-04) for standard deduction amounts.
//
// src/data/ is the single source of truth for these tables. They are consumed
// by src/engine and src/components — do not redefine these values elsewhere.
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
// Standard Deduction (2025, as amended by OBBBA)
// ---------------------------------------------------------------------------

export const STANDARD_DEDUCTION: Record<FilingStatus, number> = {
  single: 15750,
  married: 31500,
  headOfHousehold: 23625,
};

/**
 * Additional standard deduction for taxpayers age 65+ or blind (2025).
 * Per person, per qualifying condition.
 *
 * Note: the temporary OBBBA "senior bonus" deduction ($6,000 per person 65+,
 * tax years 2025-2028, income-phased) is deliberately NOT modeled — it is
 * temporary and would overstate after-tax income over a long planning horizon.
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

/**
 * 2025 Social Security taxable wage base. Single source for both FICA
 * withholding and the SS earnings cap (do not repeat this value).
 */
export const SS_WAGE_BASE_2025 = 176100;

export const FICA = {
  socialSecurityRate: 0.062, // employee portion
  socialSecurityWageCap: SS_WAGE_BASE_2025,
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
  { magiMin: 167000, magiMax: 200000,  partBMonthly: 295.9, partDMonthly: 57.00 },
  { magiMin: 200000, magiMax: 500000,  partBMonthly: 406.9, partDMonthly: 78.60 },
  { magiMin: 500000, magiMax: Infinity, partBMonthly: 443.9, partDMonthly: 85.80 },
];

export const IRMAA_BRACKETS_MARRIED: IRMAABracket[] = [
  { magiMin: 0,      magiMax: 212000,  partBMonthly: 0,     partDMonthly: 0 },
  { magiMin: 212000, magiMax: 266000,  partBMonthly: 74.0,  partDMonthly: 13.70 },
  { magiMin: 266000, magiMax: 334000,  partBMonthly: 185.0, partDMonthly: 35.30 },
  { magiMin: 334000, magiMax: 400000,  partBMonthly: 295.9, partDMonthly: 57.00 },
  { magiMin: 400000, magiMax: 750000,  partBMonthly: 406.9, partDMonthly: 78.60 },
  { magiMin: 750000, magiMax: Infinity, partBMonthly: 443.9, partDMonthly: 85.80 },
];

// ---------------------------------------------------------------------------
// Federal Poverty Level (2025 HHS Poverty Guidelines, Continental US)
// Used for ACA premium subsidy calculations.
// ---------------------------------------------------------------------------

export const FPL_BASE_2025 = 15650; // 1-person household
export const FPL_PER_ADDITIONAL_PERSON_2025 = 5500; // per additional person

export function getFederalPovertyLevel(householdSize: number): number {
  return FPL_BASE_2025 + Math.max(householdSize - 1, 0) * FPL_PER_ADDITIONAL_PERSON_2025;
}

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
//
// The taxable wage base is SS_WAGE_BASE_2025 above. Full retirement age and
// early/delayed claiming adjustment factors are NOT duplicated here — use
// getFullRetirementAge / getAgeAdjustmentFactor in src/engine/social-security.ts,
// which model the full birth-year schedule.
// ---------------------------------------------------------------------------

export const SOCIAL_SECURITY = {
  // Earnings test (before FRA)
  earningsTestExemptAmount: 23400, // 2025
  earningsTestWithholdRate: 0.50, // $1 for every $2 over limit
  earningsTestExemptAmountYearOfFRA: 62160,
  earningsTestWithholdRateYearOfFRA: 1 / 3, // $1 for every $3 over limit
  // Taxation of benefits thresholds (fixed in nominal dollars by law)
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
// Table Lookup Utilities
//
// Tax *computation* (progressive brackets, LTCG stacking, NIIT, FICA, IRMAA)
// lives in src/engine/tax-engine.ts and src/engine/healthcare.ts. Only
// table-driven lookups belong here.
// ---------------------------------------------------------------------------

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
 * Determine the standard deduction, including the additional deduction for
 * age 65+. Deliberately excludes the temporary OBBBA senior bonus deduction
 * (see ADDITIONAL_STANDARD_DEDUCTION note).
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
