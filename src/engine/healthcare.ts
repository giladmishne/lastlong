// ============================================================================
// Healthcare Cost Estimation Engine
// Pre-Medicare (ACA) and Medicare costs with IRMAA
// Pure computation - no external API calls
//
// IRMAA tables and the Federal Poverty Level come from src/data/tax-brackets.ts
// — the single source of truth. Income-tier lookups (IRMAA tiers, FPL) are
// indexed to general inflation: nominal income is deflated by the cumulative
// price level and applied against the tables. Premiums and out-of-pocket
// costs grow with healthcare inflation, EXCEPT the ACA income-capped premium,
// which is a percentage of nominal income and therefore tracks general
// inflation.
// ============================================================================

import {
  getFederalPovertyLevel,
  IRMAA_BRACKETS_SINGLE,
  IRMAA_BRACKETS_MARRIED,
} from '@/data/tax-brackets';
import type { FilingStatus, IRMAABracket } from '@/data/tax-brackets';
import { getStateCode } from '@/data/state-taxes';

// ---------------------------------------------------------------------------
// ACA (Pre-Medicare) Benchmark Premiums
// ---------------------------------------------------------------------------

// National average 2027 benchmark (second-lowest-cost silver) premium for a
// 40-year-old, before subsidies (KFF). State averages run from about $490 to
// $1,310.
const BENCHMARK_MONTHLY_PREMIUM_AGE_40 = 703;

// Federal default age curve (45 CFR 147.102, CMS), relative to age 21.
// Index 0 is ages 0-14, then one entry per year from 15 to 64.
const ACA_AGE_CURVE = [
  0.765, 0.833, 0.859, 0.885, 0.913, 0.941, 0.97, // 0-14, 15-20
  1, 1, 1, 1, 1.004, 1.024, 1.048, 1.087, 1.119, // 21-29
  1.135, 1.159, 1.183, 1.198, 1.214, 1.222, 1.23, 1.238, 1.246, 1.262, // 30-39
  1.278, 1.302, 1.325, 1.357, 1.397, 1.444, 1.5, 1.563, 1.635, 1.706, // 40-49
  1.786, 1.865, 1.952, 2.04, 2.135, 2.23, 2.333, 2.437, 2.548, 2.603, // 50-59
  2.714, 2.81, 2.873, 2.952, 3, // 60-64
];

function getAgeFactor(age: number): number {
  return ACA_AGE_CURVE[Math.min(Math.max(Math.floor(age) - 14, 0), ACA_AGE_CURVE.length - 1)];
}

const BENCHMARK_ANNUAL_PREMIUM_AGE_21 =
  (BENCHMARK_MONTHLY_PREMIUM_AGE_40 * 12) / getAgeFactor(40);

function getBenchmarkAnnualPremium(age: number): number {
  return BENCHMARK_ANNUAL_PREMIUM_AGE_21 * getAgeFactor(age);
}

// ---------------------------------------------------------------------------
// ACA Premium Tax Credit (Subsidy)
//
// Based on income as % of FPL. The enhanced 2021-2025 credits expired, so
// eligibility ends above 400% FPL. Applicable percentages for 2027: IRS Rev.
// Proc. 2026-26.
// ---------------------------------------------------------------------------

interface PremiumCapBracket {
  minFPLPercent: number;
  maxFPLPercent: number;
  initialPercent: number;
  finalPercent: number;
}

const PREMIUM_CAP_BRACKETS: PremiumCapBracket[] = [
  { minFPLPercent: 100, maxFPLPercent: 133, initialPercent: 0.0215, finalPercent: 0.0215 },
  { minFPLPercent: 133, maxFPLPercent: 150, initialPercent: 0.0323, finalPercent: 0.043 },
  { minFPLPercent: 150, maxFPLPercent: 200, initialPercent: 0.043, finalPercent: 0.0678 },
  { minFPLPercent: 200, maxFPLPercent: 250, initialPercent: 0.0678, finalPercent: 0.0866 },
  { minFPLPercent: 250, maxFPLPercent: 300, initialPercent: 0.0866, finalPercent: 0.1022 },
  { minFPLPercent: 300, maxFPLPercent: 400, initialPercent: 0.1022, finalPercent: 0.1022 },
];

const MAX_SUBSIDY_FPL_PERCENT = 400;

/** Share of income the subsidized premium is capped at; the end brackets extend outward. */
function getApplicablePremiumPercentage(fplPercent: number): number {
  for (const bracket of PREMIUM_CAP_BRACKETS) {
    if (fplPercent < bracket.maxFPLPercent) {
      const width = bracket.maxFPLPercent - bracket.minFPLPercent;
      const progress = Math.max((fplPercent - bracket.minFPLPercent) / width, 0);
      return bracket.initialPercent + (bracket.finalPercent - bracket.initialPercent) * progress;
    }
  }
  return PREMIUM_CAP_BRACKETS[PREMIUM_CAP_BRACKETS.length - 1].finalPercent;
}

// States that have not expanded Medicaid to adults up to 138% FPL
const NON_EXPANSION_STATES = new Set([
  'AL', 'FL', 'GA', 'KS', 'MS', 'SC', 'TN', 'TX', 'WI', 'WY',
]);

/** Whether a state (code or full name) covers adults up to 138% FPL under Medicaid. */
export function isMedicaidExpansionState(state: string): boolean {
  return !NON_EXPANSION_STATES.has(getStateCode(state) ?? '');
}

// ---------------------------------------------------------------------------
// Out-of-Pocket Estimates (Pre-Medicare)
// Planning estimates for copays, coinsurance and prescriptions beyond premiums
// ---------------------------------------------------------------------------

const CHILD_ANNUAL_OOP = 700;

function getAnnualOOP(age: number): number {
  if (age < 30) return 1500;
  if (age < 40) return 2000;
  if (age < 50) return 2500;
  if (age < 55) return 3500;
  if (age < 60) return 4500;
  return 5500;
}

// ---------------------------------------------------------------------------
// Medicare Costs (Age 65+)
// ---------------------------------------------------------------------------

// Part B standard premium (CMS, 2027)
const MEDICARE_PART_B_STANDARD = 209.4; // monthly

// Average stand-alone Part D plan total premium (CMS 2027 projection)
const MEDICARE_PART_D_AVERAGE = 36; // monthly

// Medigap Plan G planning estimate. No official average exists: published 2026
// averages run from about $165 to $220 at age 65, and prices rise with age.
const MEDIGAP_AVERAGE = 220; // monthly

const MEDICARE_ANNUAL_OOP = 3000;

function getIRMAABracket(realIncome: number, filingStatus: FilingStatus): IRMAABracket {
  // IRMAA income tiers are inflation-indexed, so lookup uses income deflated
  // to today's dollars. A tier includes its upper limit, except that the top
  // tier starts at exactly $500,000 ($750,000 for couples).
  const brackets =
    filingStatus === 'married' ? IRMAA_BRACKETS_MARRIED : IRMAA_BRACKETS_SINGLE;
  const topBracket = brackets[brackets.length - 1];
  if (realIncome >= topBracket.magiMin) return topBracket;
  return brackets.find((bracket) => realIncome <= bracket.magiMax) ?? topBracket;
}

// ---------------------------------------------------------------------------
// Household Healthcare Costs for a Future Year
//
// getModeledHealthcareCosts() covers the primary person, spouse and children:
// Medicare for those 65+, ACA + out-of-pocket for those under 65. It works out
// everything that does not depend on income, once per plan year. The two
// income-based parts, getIrmaaSurcharge() and getAcaPremium(), are added per
// simulated year.
// ---------------------------------------------------------------------------

/** Nominal amounts for one household and year. */
export interface HealthcareCosts {
  /** Costs that do not depend on income. */
  baseCost: number;
  /**
   * The part of baseCost an HSA can pay tax-free: out-of-pocket costs and Medicare
   * Part B and D, but not Medigap or ACA premiums. IRMAA surcharges qualify too.
   */
  hsaQualified: number;
  /** People who pay the IRMAA surcharge. */
  medicareEnrollees: number;
  /** Full-price ACA premium for everyone on an ACA plan; 0 = nobody. */
  acaBenchmark: number;
  /** Federal poverty level for the household. */
  povertyLevel: number;
  /** Premium subsidies need a MAGI of at least this much. */
  subsidyFloor: number;
  /** ACA premium below subsidyFloor. */
  premiumBelowFloor: number;
  filingStatus: FilingStatus;
  priceLevel: number;
  healthcarePriceLevel: number;
}

export interface HealthcareOptions {
  /** Ages of children on the family's plan; ages 26 and up are ignored. */
  childAges: readonly number[];
  /**
   * Income below 100% FPL:
   * - true: Medicaid covers all but 10% of the benchmark premium.
   * - false: full unsubsidized premium, and below 138% FPL too in Medicaid
   *   expansion states. From 2027 expansion adults must meet a work requirement,
   *   and anyone who is refused Medicaid for that reason is also barred from the
   *   premium subsidy.
   */
  assumeMedicaid: boolean;
  /** From isMedicaidExpansionState; only matters when assumeMedicaid is false. */
  isExpansionState: boolean;
}

export function getModeledHealthcareCosts(
  age: number,
  spouseAge: number | null,
  householdSize: number,
  filingStatus: FilingStatus,
  healthcarePriceLevel: number,
  priceLevel: number,
  { childAges, assumeMedicaid, isExpansionState }: HealthcareOptions,
): HealthcareCosts {
  // Today's dollars
  let outOfPocket = 0;
  let acaBenchmark = 0;
  let medicareEnrollees = 0;

  const adultAges = spouseAge != null ? [age, spouseAge] : [age];
  for (const adultAge of adultAges) {
    if (adultAge >= 65) {
      medicareEnrollees++;
      outOfPocket += MEDICARE_ANNUAL_OOP;
    } else {
      acaBenchmark += getBenchmarkAnnualPremium(adultAge);
      outOfPocket += getAnnualOOP(adultAge);
    }
  }

  // Insurers charge for at most three children under 21
  let chargedUnder21 = 0;
  for (const childAge of childAges) {
    if (childAge >= 26) continue;
    outOfPocket += CHILD_ANNUAL_OOP;
    if (childAge < 21 && ++chargedUnder21 > 3) continue;
    acaBenchmark += getBenchmarkAnnualPremium(childAge);
  }

  const qualified =
    outOfPocket + medicareEnrollees * (MEDICARE_PART_B_STANDARD + MEDICARE_PART_D_AVERAGE) * 12;
  const povertyLevel = getFederalPovertyLevel(householdSize) * priceLevel;
  const acaBenchmarkNominal = acaBenchmark * healthcarePriceLevel;
  return {
    baseCost: (qualified + medicareEnrollees * MEDIGAP_AVERAGE * 12) * healthcarePriceLevel,
    hsaQualified: qualified * healthcarePriceLevel,
    medicareEnrollees,
    acaBenchmark: acaBenchmarkNominal,
    povertyLevel,
    subsidyFloor: povertyLevel * (!assumeMedicaid && isExpansionState ? 1.38 : 1),
    premiumBelowFloor: acaBenchmarkNominal * (assumeMedicaid ? 0.1 : 1),
    filingStatus,
    priceLevel,
    healthcarePriceLevel,
  };
}

/** Healthcare entered by the user as one nominal amount, which an HSA can or cannot pay. */
export function getEnteredHealthcareCosts(amount: number, hsaCanPay: boolean): HealthcareCosts {
  return {
    baseCost: amount,
    hsaQualified: hsaCanPay ? amount : 0,
    medicareEnrollees: 0,
    acaBenchmark: 0,
    povertyLevel: 0,
    subsidyFloor: 0,
    premiumBelowFloor: 0,
    filingStatus: 'single',
    priceLevel: 1,
    healthcarePriceLevel: 1,
  };
}

/**
 * IRMAA surcharges for everyone on Medicare. Each beneficiary pays their own,
 * based on household MAGI from two years earlier (nominal). The amounts track the
 * Part B premium, so they grow with healthcare inflation.
 */
export function getIrmaaSurcharge(costs: HealthcareCosts, magiTwoYearsAgo: number): number {
  if (costs.medicareEnrollees === 0) return 0;
  const irmaa = getIRMAABracket(magiTwoYearsAgo / costs.priceLevel, costs.filingStatus);
  return (
    (irmaa.partBMonthly + irmaa.partDMonthly) *
    12 *
    costs.medicareEnrollees *
    costs.healthcarePriceLevel
  );
}

/**
 * ACA premium with the subsidy, for a MAGI within the subsidy range. Married
 * households get ONE subsidy: the summed benchmark premiums are compared against a
 * single cap. The cap is a % of NOMINAL income, so a capped premium tracks
 * general inflation (via income), not healthcare inflation.
 */
export function getSubsidizedAcaPremium(costs: HealthcareCosts, magi: number): number {
  if (costs.acaBenchmark === 0) return 0; // nobody on an ACA plan
  const cap = magi * getApplicablePremiumPercentage((magi / costs.povertyLevel) * 100);
  return Math.min(costs.acaBenchmark, cap);
}

/**
 * Household ACA premium. The subsidy is settled on the tax return, so `magi` is
 * the MAGI (nominal) of the year of coverage.
 */
export function getAcaPremium(costs: HealthcareCosts, magi: number): number {
  if (costs.acaBenchmark === 0) return 0;
  if (magi < costs.subsidyFloor) return costs.premiumBelowFloor;
  if (magi > (costs.povertyLevel * MAX_SUBSIDY_FPL_PERCENT) / 100) return costs.acaBenchmark;
  return getSubsidizedAcaPremium(costs, magi);
}
