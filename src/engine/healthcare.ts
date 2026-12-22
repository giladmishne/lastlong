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
  { minFPLPercent: 300, maxFPLPercent: 400.000001, initialPercent: 0.1022, finalPercent: 0.1022 },
];

function getApplicablePremiumPercentage(fplPercent: number): number | null {
  for (const bracket of PREMIUM_CAP_BRACKETS) {
    if (fplPercent >= bracket.minFPLPercent && fplPercent < bracket.maxFPLPercent) {
      const width = bracket.maxFPLPercent - bracket.minFPLPercent;
      const progress = width > 0 ? (fplPercent - bracket.minFPLPercent) / width : 0;
      return bracket.initialPercent + (bracket.finalPercent - bracket.initialPercent) * progress;
    }
  }
  return null;
}

// States that have not expanded Medicaid to adults up to 138% FPL
const NON_EXPANSION_STATES = new Set([
  'AL', 'FL', 'GA', 'KS', 'MS', 'SC', 'TN', 'TX', 'WI', 'WY',
]);

/** Whether a state (code or full name) covers adults up to 138% FPL under Medicaid. */
export function isMedicaidExpansionState(state: string): boolean {
  return !NON_EXPANSION_STATES.has(getStateCode(state) ?? '');
}

/**
 * Household ACA premium after the subsidy. Married households get ONE
 * subsidy: the summed benchmark premiums of everyone on the plan are compared
 * against a single household income cap.
 *
 * Low incomes:
 * - assumeMedicaid true: below 100% FPL, Medicaid covers all but 10% of the
 *   benchmark premium.
 * - assumeMedicaid false: full unsubsidized premium below 100% FPL, and below
 *   138% FPL in Medicaid expansion states. From 2027 expansion adults must
 *   meet a work requirement, and anyone who is refused Medicaid for that
 *   reason is also barred from the premium subsidy.
 *
 * @param benchmarkAnnual - summed household benchmark premiums, today's dollars
 * @param nominalIncome - household MAGI in nominal (future) dollars
 * @param realIncome - household MAGI deflated to today's dollars
 */
function getACAHouseholdPremium(
  benchmarkAnnual: number,
  nominalIncome: number,
  realIncome: number,
  householdSize: number,
  healthcarePriceLevel: number,
  assumeMedicaid: boolean,
  isExpansionState: boolean,
): number {
  const fplPercent = (realIncome / getFederalPovertyLevel(householdSize)) * 100;

  // Unsubsidized benchmark premium grows with healthcare inflation
  const benchmarkNominal = benchmarkAnnual * healthcarePriceLevel;

  if (assumeMedicaid) {
    if (fplPercent < 100) return benchmarkNominal * 0.1;
  } else if (fplPercent < (isExpansionState ? 138 : 100)) {
    return benchmarkNominal;
  }

  const premiumCapPercent = getApplicablePremiumPercentage(fplPercent);
  if (premiumCapPercent === null) return benchmarkNominal;

  // The subsidy caps the premium at a % of NOMINAL income, so a capped
  // premium tracks general inflation (via income), not healthcare inflation.
  const maxContribution = nominalIncome * premiumCapPercent;
  return Math.min(benchmarkNominal, maxContribution);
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

// Per-person Medicare cost. Each beneficiary pays their own premiums and
// IRMAA surcharge (based on household MAGI). Premium dollars — including the
// IRMAA surcharge amounts, which track the Part B premium — grow with
// healthcare inflation.
function getMedicareCost(
  realIncome: number,
  filingStatus: FilingStatus,
  healthcarePriceLevel: number,
): number {
  const irmaa = getIRMAABracket(realIncome, filingStatus);

  const monthlyTotal =
    MEDICARE_PART_B_STANDARD +
    irmaa.partBMonthly +
    MEDICARE_PART_D_AVERAGE +
    irmaa.partDMonthly +
    MEDIGAP_AVERAGE;

  return (monthlyTotal * 12 + MEDICARE_ANNUAL_OOP) * healthcarePriceLevel;
}

// ---------------------------------------------------------------------------
// Main Healthcare Cost Function (household-level, for a future year)
//
// Covers the primary person, spouse and children (if any): Medicare for those
// 65+, ACA + out-of-pocket for those under 65. The household computes ONE ACA
// premium subsidy against a single household income cap.
// ---------------------------------------------------------------------------

export interface HealthcareOptions {
  /** Ages of children on the family's plan; ages 26 and up are ignored. */
  childAges?: readonly number[];
  /** Household MAGI from two years earlier (nominal), for IRMAA; defaults to acaIncome. */
  irmaaIncome?: number;
  /** Whether income below 100% FPL means Medicaid; see getACAHouseholdPremium. Default true. */
  assumeMedicaid?: boolean;
  /** From isMedicaidExpansionState; only matters when assumeMedicaid is false. Default true. */
  isExpansionState?: boolean;
}

/**
 * @param acaIncome - Household MAGI for the year of coverage (nominal). The
 *   subsidy is settled on the tax return, so pass the current year's MAGI.
 */
export function projectedHealthcareCost(
  age: number,
  spouseAge: number | null,
  acaIncome: number,
  householdSize: number,
  filingStatus: FilingStatus,
  healthcarePriceLevel: number,
  priceLevel: number,
  options: HealthcareOptions = {},
): number {
  const { irmaaIncome = acaIncome, assumeMedicaid = true, isExpansionState = true } = options;

  let total = 0;
  let acaBenchmarkAnnual = 0; // household pool of benchmark premiums (today's dollars)

  const adultAges = spouseAge != null ? [age, spouseAge] : [age];
  for (const adultAge of adultAges) {
    if (adultAge >= 65) {
      total += getMedicareCost(irmaaIncome / priceLevel, filingStatus, healthcarePriceLevel);
    } else {
      acaBenchmarkAnnual += getBenchmarkAnnualPremium(adultAge);
      total += getAnnualOOP(adultAge) * healthcarePriceLevel;
    }
  }

  // Insurers charge for at most three children under 21
  let chargedUnder21 = 0;
  for (const childAge of options.childAges ?? []) {
    if (childAge >= 26) continue;
    total += CHILD_ANNUAL_OOP * healthcarePriceLevel;
    if (childAge < 21 && ++chargedUnder21 > 3) continue;
    acaBenchmarkAnnual += getBenchmarkAnnualPremium(childAge);
  }

  if (acaBenchmarkAnnual > 0) {
    total += getACAHouseholdPremium(
      acaBenchmarkAnnual,
      acaIncome,
      acaIncome / priceLevel,
      householdSize,
      healthcarePriceLevel,
      assumeMedicaid,
      isExpansionState,
    );
  }

  return total;
}
