// ============================================================================
// Federal Tax, Social Security and Medicare Data (TABLE_YEAR)
// Sources: IRS Rev. Proc. 2026-35 (income tax), Rev. Proc. 2026-24 (HSA),
// Notice 2026-66 (retirement plans); SSA 2027 COLA notice (Federal Register
// 2026-21796); CMS 2027 Medicare Parts A & B fact sheet.
//
// src/data/ is the single source of truth for these tables. They are consumed
// by src/engine and src/components — do not redefine these values elsewhere.
// ============================================================================

/**
 * Calendar year of the tables here and in state-taxes.ts and healthcare.ts.
 * A unit test fails once the calendar passes it: refresh every table together.
 */
export const TABLE_YEAR = 2027;

// ---------------------------------------------------------------------------
// Filing Status Type
// ---------------------------------------------------------------------------

export type FilingStatus = 'single' | 'married' | 'headOfHousehold';

// ---------------------------------------------------------------------------
// Federal Income Tax Brackets
// ---------------------------------------------------------------------------

export interface TaxBracket {
  min: number;
  max: number; // Infinity for the top bracket
  rate: number;
}

export const FEDERAL_TAX_BRACKETS: Record<FilingStatus, TaxBracket[]> = {
  single: [
    { min: 0, max: 12800, rate: 0.10 },
    { min: 12800, max: 52025, rate: 0.12 },
    { min: 52025, max: 109125, rate: 0.22 },
    { min: 109125, max: 208325, rate: 0.24 },
    { min: 208325, max: 264550, rate: 0.32 },
    { min: 264550, max: 661375, rate: 0.35 },
    { min: 661375, max: Infinity, rate: 0.37 },
  ],
  married: [
    { min: 0, max: 25600, rate: 0.10 },
    { min: 25600, max: 104050, rate: 0.12 },
    { min: 104050, max: 218250, rate: 0.22 },
    { min: 218250, max: 416650, rate: 0.24 },
    { min: 416650, max: 529100, rate: 0.32 },
    { min: 529100, max: 793650, rate: 0.35 },
    { min: 793650, max: Infinity, rate: 0.37 },
  ],
  headOfHousehold: [
    { min: 0, max: 18250, rate: 0.10 },
    { min: 18250, max: 69650, rate: 0.12 },
    { min: 69650, max: 109100, rate: 0.22 },
    { min: 109100, max: 208300, rate: 0.24 },
    { min: 208300, max: 264550, rate: 0.32 },
    { min: 264550, max: 661350, rate: 0.35 },
    { min: 661350, max: Infinity, rate: 0.37 },
  ],
};

// ---------------------------------------------------------------------------
// Standard Deduction
// ---------------------------------------------------------------------------

export const STANDARD_DEDUCTION: Record<FilingStatus, number> = {
  single: 16600,
  married: 33200,
  headOfHousehold: 24925,
};

/**
 * Additional standard deduction for taxpayers age 65+ or blind.
 * Per person, per qualifying condition.
 *
 * Note: the temporary OBBBA "senior bonus" deduction ($6,000 per person 65+,
 * tax years 2025-2028, income-phased) is deliberately NOT modeled — it is
 * temporary and would overstate after-tax income over a long planning horizon.
 */
export const ADDITIONAL_STANDARD_DEDUCTION: Record<FilingStatus, number> = {
  single: 2100,
  married: 1700, // per qualifying spouse
  headOfHousehold: 2100,
};

// ---------------------------------------------------------------------------
// Long-Term Capital Gains & Qualified Dividends Brackets
// ---------------------------------------------------------------------------

export const CAPITAL_GAINS_BRACKETS: Record<FilingStatus, TaxBracket[]> = {
  single: [
    { min: 0, max: 51050, rate: 0.00 },
    { min: 51050, max: 563200, rate: 0.15 },
    { min: 563200, max: Infinity, rate: 0.20 },
  ],
  married: [
    { min: 0, max: 102100, rate: 0.00 },
    { min: 102100, max: 633600, rate: 0.15 },
    { min: 633600, max: Infinity, rate: 0.20 },
  ],
  headOfHousehold: [
    { min: 0, max: 68350, rate: 0.00 },
    { min: 68350, max: 598400, rate: 0.15 },
    { min: 598400, max: Infinity, rate: 0.20 },
  ],
};

// ---------------------------------------------------------------------------
// Child Tax Credit
// ---------------------------------------------------------------------------

export const CHILD_TAX_CREDIT = {
  perChild: 2300, // child under 17
  // Refundable part (IRC 24(d)): up to this much per child, limited to 15% of
  // earned income above a threshold fixed in nominal dollars by law
  refundablePerChild: 1800,
  refundableRate: 0.15,
  refundableEarningsThreshold: 2500,
  // Phase-out threshold, fixed in nominal dollars by law: the credit falls $50
  // for each $1,000 (or part of it) of MAGI above it
  phaseoutThreshold: {
    single: 200000,
    married: 400000,
    headOfHousehold: 200000,
  } as Record<FilingStatus, number>,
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
// FICA / Payroll Taxes
// ---------------------------------------------------------------------------

/**
 * Social Security taxable wage base. Single source for both FICA withholding
 * and the SS earnings cap (do not repeat this value).
 */
export const SS_WAGE_BASE = 192300;

export const FICA = {
  socialSecurityRate: 0.062, // employee portion
  socialSecurityWageCap: SS_WAGE_BASE,
  medicareRate: 0.0145, // employee portion
  additionalMedicareRate: 0.009, // on earnings above threshold
  additionalMedicareThreshold: {
    single: 200000,
    married: 250000,
    headOfHousehold: 200000,
  } as Record<FilingStatus, number>,
};

// ---------------------------------------------------------------------------
// Medicare IRMAA Surcharges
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
  { magiMin: 0, magiMax: 112000, partBMonthly: 0, partDMonthly: 0 },
  { magiMin: 112000, magiMax: 141000, partBMonthly: 83.7, partDMonthly: 15.4 },
  { magiMin: 141000, magiMax: 177000, partBMonthly: 209.4, partDMonthly: 39.7 },
  { magiMin: 177000, magiMax: 212000, partBMonthly: 335, partDMonthly: 64 },
  { magiMin: 212000, magiMax: 500000, partBMonthly: 460.6, partDMonthly: 88.3 },
  { magiMin: 500000, magiMax: Infinity, partBMonthly: 502.4, partDMonthly: 96.4 },
];

export const IRMAA_BRACKETS_MARRIED: IRMAABracket[] = [
  { magiMin: 0, magiMax: 224000, partBMonthly: 0, partDMonthly: 0 },
  { magiMin: 224000, magiMax: 282000, partBMonthly: 83.7, partDMonthly: 15.4 },
  { magiMin: 282000, magiMax: 354000, partBMonthly: 209.4, partDMonthly: 39.7 },
  { magiMin: 354000, magiMax: 424000, partBMonthly: 335, partDMonthly: 64 },
  { magiMin: 424000, magiMax: 750000, partBMonthly: 460.6, partDMonthly: 88.3 },
  { magiMin: 750000, magiMax: Infinity, partBMonthly: 502.4, partDMonthly: 96.4 },
];

// ---------------------------------------------------------------------------
// Federal Poverty Level (2026 HHS Poverty Guidelines, contiguous US)
// Used for ACA premium subsidies, which use the prior year's guidelines: 2027
// coverage uses these 2026 amounts. The 2027 guidelines come out in January.
// ---------------------------------------------------------------------------

export const FPL_BASE = 15960; // 1-person household
export const FPL_PER_ADDITIONAL_PERSON = 5680; // per additional person

export function getFederalPovertyLevel(householdSize: number): number {
  return FPL_BASE + Math.max(householdSize - 1, 0) * FPL_PER_ADDITIONAL_PERSON;
}

// ---------------------------------------------------------------------------
// Retirement Account Contribution Limits
// ---------------------------------------------------------------------------

export const CONTRIBUTION_LIMITS = {
  traditional401k: 25500,
  traditional401kCatchUp: 8500, // age 50-59 and 64+
  traditional401kSuperCatchUp: 11750, // age 60-63 (SECURE 2.0)
  rothIRA: 7500,
  rothIRACatchUp: 1100, // age 50+
  rothIRAIncomePhaseout: {
    single: { start: 158000, end: 173000 },
    married: { start: 250000, end: 260000 },
    headOfHousehold: { start: 158000, end: 173000 },
  } as Record<FilingStatus, { start: number; end: number }>,
  hsaFamily: 9000,
  hsaIndividual: 4500,
  hsaCatchUp: 1000, // age 55+
};

// ---------------------------------------------------------------------------
// Social Security
//
// The taxable wage base is SS_WAGE_BASE above. Full retirement age and
// early/delayed claiming adjustment factors are NOT duplicated here — use
// getFullRetirementAge / getAgeAdjustmentFactor in src/engine/social-security.ts,
// which model the full birth-year schedule.
// ---------------------------------------------------------------------------

export const SOCIAL_SECURITY = {
  // Monthly PIA formula: 90% of average indexed monthly earnings up to the
  // first bend point, 32% up to the second, 15% above it
  bendPoint1: 1340,
  bendPoint2: 8077,
  // Earnings test, for years before the year of full retirement age
  earningsTestExemptAmount: 25560,
  earningsTestWithholdRate: 0.50, // $1 for every $2 over the limit
  // Taxation of benefits thresholds (fixed in nominal dollars by law)
  taxThresholds: {
    single: { tier1: 25000, tier2: 34000 },
    married: { tier1: 32000, tier2: 44000 },
    headOfHousehold: { tier1: 25000, tier2: 34000 },
  } as Record<FilingStatus, { tier1: number; tier2: number }>,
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
