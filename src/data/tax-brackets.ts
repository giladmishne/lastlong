// ============================================================================
// 2026 Federal Tax Data
// Sources: IRS Revenue Procedure 2025-32 and 2026 agency releases.
//
// src/data/ is the single source of truth for these tables. They are consumed
// by src/engine and src/components — do not redefine these values elsewhere.
// ============================================================================

// ---------------------------------------------------------------------------
// Filing Status Type
// ---------------------------------------------------------------------------

export type FilingStatus = 'single' | 'married' | 'headOfHousehold';

// ---------------------------------------------------------------------------
// Federal Income Tax Brackets (2026)
// ---------------------------------------------------------------------------

export interface TaxBracket {
  min: number;
  max: number; // Infinity for the top bracket
  rate: number;
}

export const FEDERAL_TAX_BRACKETS: Record<FilingStatus, TaxBracket[]> = {
  single: [
    { min: 0, max: 12400, rate: 0.10 },
    { min: 12400, max: 50400, rate: 0.12 },
    { min: 50400, max: 105700, rate: 0.22 },
    { min: 105700, max: 201775, rate: 0.24 },
    { min: 201775, max: 256225, rate: 0.32 },
    { min: 256225, max: 640600, rate: 0.35 },
    { min: 640600, max: Infinity, rate: 0.37 },
  ],
  married: [
    { min: 0, max: 24800, rate: 0.10 },
    { min: 24800, max: 100800, rate: 0.12 },
    { min: 100800, max: 211400, rate: 0.22 },
    { min: 211400, max: 403550, rate: 0.24 },
    { min: 403550, max: 512450, rate: 0.32 },
    { min: 512450, max: 768700, rate: 0.35 },
    { min: 768700, max: Infinity, rate: 0.37 },
  ],
  headOfHousehold: [
    { min: 0, max: 17700, rate: 0.10 },
    { min: 17700, max: 67450, rate: 0.12 },
    { min: 67450, max: 105700, rate: 0.22 },
    { min: 105700, max: 201750, rate: 0.24 },
    { min: 201750, max: 256200, rate: 0.32 },
    { min: 256200, max: 640600, rate: 0.35 },
    { min: 640600, max: Infinity, rate: 0.37 },
  ],
};

// ---------------------------------------------------------------------------
// Standard Deduction (2026)
// ---------------------------------------------------------------------------

export const STANDARD_DEDUCTION: Record<FilingStatus, number> = {
  single: 16100,
  married: 32200,
  headOfHousehold: 24150,
};

/**
 * Additional standard deduction for taxpayers age 65+ or blind (2026).
 * Per person, per qualifying condition.
 *
 * Note: the temporary OBBBA "senior bonus" deduction ($6,000 per person 65+,
 * tax years 2025-2028, income-phased) is deliberately NOT modeled — it is
 * temporary and would overstate after-tax income over a long planning horizon.
 */
export const ADDITIONAL_STANDARD_DEDUCTION: Record<FilingStatus, number> = {
  single: 2050,
  married: 1650, // per qualifying spouse
  headOfHousehold: 2050,
};

// ---------------------------------------------------------------------------
// Long-Term Capital Gains & Qualified Dividends Brackets (2026)
// ---------------------------------------------------------------------------

export const CAPITAL_GAINS_BRACKETS: Record<FilingStatus, TaxBracket[]> = {
  single: [
    { min: 0, max: 49450, rate: 0.00 },
    { min: 49450, max: 545500, rate: 0.15 },
    { min: 545500, max: Infinity, rate: 0.20 },
  ],
  married: [
    { min: 0, max: 98900, rate: 0.00 },
    { min: 98900, max: 613700, rate: 0.15 },
    { min: 613700, max: Infinity, rate: 0.20 },
  ],
  headOfHousehold: [
    { min: 0, max: 66200, rate: 0.00 },
    { min: 66200, max: 579600, rate: 0.15 },
    { min: 579600, max: Infinity, rate: 0.20 },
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
// FICA / Payroll Taxes (2026)
// ---------------------------------------------------------------------------

/**
 * 2026 Social Security taxable wage base. Single source for both FICA
 * withholding and the SS earnings cap (do not repeat this value).
 */
export const SS_WAGE_BASE_2026 = 184500;

export const FICA = {
  socialSecurityRate: 0.062, // employee portion
  socialSecurityWageCap: SS_WAGE_BASE_2026,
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
// AMT (Alternative Minimum Tax) Exemptions (2026)
// ---------------------------------------------------------------------------

export const AMT_EXEMPTION: Record<FilingStatus, number> = {
  single: 90100,
  married: 140200,
  headOfHousehold: 90100,
};

export const AMT_PHASEOUT_THRESHOLD: Record<FilingStatus, number> = {
  single: 500000,
  married: 1000000,
  headOfHousehold: 500000,
};

export const AMT_RATES = {
  rate1: 0.26,
  rate1Limit: { single: 244500, married: 244500, headOfHousehold: 244500 } as Record<FilingStatus, number>,
  rate2: 0.28,
};

// ---------------------------------------------------------------------------
// Medicare IRMAA Surcharges (2026)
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
  { magiMin: 0, magiMax: 109000, partBMonthly: 0, partDMonthly: 0 },
  { magiMin: 109000, magiMax: 137000, partBMonthly: 81.2, partDMonthly: 14.5 },
  { magiMin: 137000, magiMax: 171000, partBMonthly: 202.9, partDMonthly: 37.5 },
  { magiMin: 171000, magiMax: 205000, partBMonthly: 324.6, partDMonthly: 60.4 },
  { magiMin: 205000, magiMax: 500000, partBMonthly: 446.3, partDMonthly: 83.3 },
  { magiMin: 500000, magiMax: Infinity, partBMonthly: 487, partDMonthly: 91 },
];

export const IRMAA_BRACKETS_MARRIED: IRMAABracket[] = [
  { magiMin: 0, magiMax: 218000, partBMonthly: 0, partDMonthly: 0 },
  { magiMin: 218000, magiMax: 274000, partBMonthly: 81.2, partDMonthly: 14.5 },
  { magiMin: 274000, magiMax: 342000, partBMonthly: 202.9, partDMonthly: 37.5 },
  { magiMin: 342000, magiMax: 410000, partBMonthly: 324.6, partDMonthly: 60.4 },
  { magiMin: 410000, magiMax: 750000, partBMonthly: 446.3, partDMonthly: 83.3 },
  { magiMin: 750000, magiMax: Infinity, partBMonthly: 487, partDMonthly: 91 },
];

// ---------------------------------------------------------------------------
// Federal Poverty Level (2026 HHS Poverty Guidelines, Continental US)
// Used for ACA premium subsidy calculations.
// ---------------------------------------------------------------------------

export const FPL_BASE_2026 = 15960; // 1-person household
export const FPL_PER_ADDITIONAL_PERSON_2026 = 5680; // per additional person

export function getFederalPovertyLevel(householdSize: number): number {
  return FPL_BASE_2026 + Math.max(householdSize - 1, 0) * FPL_PER_ADDITIONAL_PERSON_2026;
}

// ---------------------------------------------------------------------------
// Retirement Account Contribution Limits (2026)
// ---------------------------------------------------------------------------

export const CONTRIBUTION_LIMITS = {
  traditional401k: 24500,
  traditional401kCatchUp: 8000, // age 50-59 and 64+
  traditional401kSuperCatchUp: 11250, // age 60-63 (SECURE 2.0)
  rothIRA: 7500,
  rothIRACatchUp: 1100, // age 50+
  rothIRAIncomePhaseout: {
    single: { start: 153000, end: 168000 },
    married: { start: 242000, end: 252000 },
    headOfHousehold: { start: 153000, end: 168000 },
  } as Record<FilingStatus, { start: number; end: number }>,
  traditionalIRADeductionPhaseout: {
    // When covered by employer plan
    single: { start: 81000, end: 91000 },
    married: { start: 129000, end: 149000 }, // active participant
    headOfHousehold: { start: 81000, end: 91000 },
  } as Record<FilingStatus, { start: number; end: number }>,
  hsaFamily: 8750,
  hsaIndividual: 4400,
  hsaCatchUp: 1000, // age 55+
};

// ---------------------------------------------------------------------------
// Social Security (2026)
//
// The taxable wage base is SS_WAGE_BASE_2026 above. Full retirement age and
// early/delayed claiming adjustment factors are NOT duplicated here — use
// getFullRetirementAge / getAgeAdjustmentFactor in src/engine/social-security.ts,
// which model the full birth-year schedule.
// ---------------------------------------------------------------------------

export const SOCIAL_SECURITY = {
  // Earnings test (before FRA)
  earningsTestExemptAmount: 24480,
  earningsTestWithholdRate: 0.50, // $1 for every $2 over limit
  earningsTestExemptAmountYearOfFRA: 65160,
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
  // Maximum monthly benefit at FRA (2026)
  maxMonthlyBenefitAtFRA: 4152,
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
