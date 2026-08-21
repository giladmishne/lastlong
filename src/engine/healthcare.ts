// ============================================================================
// Healthcare Cost Estimation Engine
// Pre-Medicare (ACA) and Medicare costs with IRMAA
// Pure computation - no external API calls
//
// IRMAA tables and the Federal Poverty Level come from src/data/tax-brackets.ts
// — the single source of truth. Income-tier lookups (IRMAA tiers, FPL) are
// indexed to general inflation: nominal income is deflated by the cumulative
// price level and applied against the 2026 tables. Premiums and out-of-pocket
// costs grow with healthcare inflation, EXCEPT the ACA income-capped premium,
// which is a percentage of nominal income and therefore tracks general
// inflation.
// ============================================================================

import {
  getFederalPovertyLevel,
  IRMAA_BRACKETS_SINGLE,
  IRMAA_BRACKETS_MARRIED,
} from '@/data/tax-brackets';
import type { FilingStatus } from '@/data/tax-brackets';

// ---------------------------------------------------------------------------
// ACA (Pre-Medicare) Costs
// Ages < 65, using approximate non-subsidized premiums by age band
// ---------------------------------------------------------------------------

// Approximate monthly silver plan premiums by age (non-subsidized, 2025-ish)
// These are national averages and vary significantly by location.
// The ACA uses age rating curves where premiums can vary by 3:1 from
// youngest to oldest adults.

function getBaseMonthlyPremium(age: number): number {
  // ACA age rating curve (approximate monthly benchmark silver plan)
  if (age < 21) return 350;
  if (age < 25) return 370;
  if (age < 30) return 400;
  if (age < 35) return 430;
  if (age < 40) return 470;
  if (age < 45) return 520;
  if (age < 50) return 590;
  if (age < 55) return 700;
  if (age < 60) return 850;
  if (age < 64) return 1050;
  return 1150; // 64
}

// ---------------------------------------------------------------------------
// ACA Premium Tax Credit (Subsidy)
//
// Based on income as % of FPL. The enhanced 2021-2025 credits expired, so in
// 2026 eligibility ends above 400% FPL and the statutory applicable percentage
// table is used below.
// ---------------------------------------------------------------------------

interface PremiumCapBracket {
  minFPLPercent: number;
  maxFPLPercent: number;
  initialPercent: number;
  finalPercent: number;
}

const PREMIUM_CAP_BRACKETS: PremiumCapBracket[] = [
  { minFPLPercent: 100, maxFPLPercent: 133, initialPercent: 0.021, finalPercent: 0.021 },
  { minFPLPercent: 133, maxFPLPercent: 150, initialPercent: 0.0314, finalPercent: 0.0419 },
  { minFPLPercent: 150, maxFPLPercent: 200, initialPercent: 0.0419, finalPercent: 0.066 },
  { minFPLPercent: 200, maxFPLPercent: 250, initialPercent: 0.066, finalPercent: 0.0844 },
  { minFPLPercent: 250, maxFPLPercent: 300, initialPercent: 0.0844, finalPercent: 0.0996 },
  { minFPLPercent: 300, maxFPLPercent: 400.000001, initialPercent: 0.0996, finalPercent: 0.0996 },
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

/**
 * Household ACA premium after the subsidy. Married households get ONE
 * subsidy: the summed benchmark premiums of all pre-65 adults are compared
 * against a single household income cap.
 *
 * @param benchmarkAnnual - summed household benchmark premiums, 2025 dollars
 * @param nominalIncome - household income in nominal (future) dollars
 * @param realIncome - household income deflated to today's dollars
 */
function getACAHouseholdPremium(
  benchmarkAnnual: number,
  nominalIncome: number,
  realIncome: number,
  householdSize: number,
  healthcarePriceLevel: number,
): number {
  const fpl = getFederalPovertyLevel(householdSize);
  const fplPercent = (realIncome / fpl) * 100;

  // Unsubsidized benchmark premium grows with healthcare inflation
  const benchmarkNominal = benchmarkAnnual * healthcarePriceLevel;

  // Below 100% FPL: no ACA subsidy (Medicaid eligible in expansion states)
  if (fplPercent < 100) {
    // Assume Medicaid covers most costs
    return benchmarkNominal * 0.1; // minimal cost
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
// Average OOP including copays, coinsurance, prescriptions
// ---------------------------------------------------------------------------

function getAnnualOOP(age: number): number {
  // Approximate annual out-of-pocket costs by age (beyond premiums)
  if (age < 30) return 1500;
  if (age < 40) return 2000;
  if (age < 50) return 2500;
  if (age < 55) return 3500;
  if (age < 60) return 4500;
  if (age < 65) return 5500;
  return 3000; // Medicare age (lower OOP due to better coverage)
}

// ---------------------------------------------------------------------------
// Medicare Costs (Age 65+)
// ---------------------------------------------------------------------------

// Part B standard premium (2026)
const MEDICARE_PART_B_STANDARD = 202.9; // monthly

// Average stand-alone Part D plan total premium (CMS 2026 projection)
const MEDICARE_PART_D_AVERAGE = 34.5; // monthly

// Medigap (supplement) planning estimate (Plan G; varies by market)
const MEDIGAP_AVERAGE = 180.0; // monthly

// ---------------------------------------------------------------------------
// IRMAA Surcharges (2026)
// Income-Related Monthly Adjustment Amount for Parts B and D
// Based on MAGI from 2 years prior
// ---------------------------------------------------------------------------

function getIRMAASurcharge(
  realIncome: number,
  filingStatus: FilingStatus,
): { partBMonthly: number; partDMonthly: number } {
  // IRMAA income tiers are inflation-indexed, so lookup uses income deflated
  // to today's dollars against the 2026 tables.
  const brackets =
    filingStatus === 'married' ? IRMAA_BRACKETS_MARRIED : IRMAA_BRACKETS_SINGLE;

  for (const bracket of brackets) {
    if (realIncome >= bracket.magiMin && realIncome < bracket.magiMax) {
      return {
        partBMonthly: bracket.partBMonthly,
        partDMonthly: bracket.partDMonthly,
      };
    }
  }

  // Unreachable (top bracket is open-ended), but keeps the lookup total
  const lastBracket = brackets[brackets.length - 1];
  return {
    partBMonthly: lastBracket.partBMonthly,
    partDMonthly: lastBracket.partDMonthly,
  };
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
  const irmaa = getIRMAASurcharge(realIncome, filingStatus);

  const monthlyTotal =
    MEDICARE_PART_B_STANDARD +
    irmaa.partBMonthly +
    MEDICARE_PART_D_AVERAGE +
    irmaa.partDMonthly +
    MEDIGAP_AVERAGE;

  // Add annual OOP estimate for Medicare age
  const annualOOP = 3000;

  return (monthlyTotal * 12 + annualOOP) * healthcarePriceLevel;
}

// ---------------------------------------------------------------------------
// Main Healthcare Cost Function (household-level, for a future year)
//
// Covers the primary person and spouse (if any): Medicare for those 65+,
// ACA + out-of-pocket for those under 65. A married household computes ONE
// ACA premium subsidy against a single household income cap.
// ---------------------------------------------------------------------------

export function projectedHealthcareCost(
  age: number,
  spouseAge: number | null,
  annualIncome: number,
  householdSize: number,
  filingStatus: FilingStatus,
  healthcarePriceLevel: number,
  priceLevel: number,
): number {
  // Deflate nominal income to today's dollars for indexed tier lookups
  const realIncome = annualIncome / priceLevel;

  let total = 0;
  let acaBenchmarkAnnual = 0; // household pool of benchmark premiums (2025 dollars)

  const adultAges = spouseAge != null ? [age, spouseAge] : [age];
  for (const adultAge of adultAges) {
    if (adultAge >= 65) {
      total += getMedicareCost(realIncome, filingStatus, healthcarePriceLevel);
    } else {
      acaBenchmarkAnnual += getBaseMonthlyPremium(adultAge) * 12;
      total += getAnnualOOP(adultAge) * healthcarePriceLevel;
    }
  }

  if (acaBenchmarkAnnual > 0) {
    total += getACAHouseholdPremium(
      acaBenchmarkAnnual,
      annualIncome,
      realIncome,
      householdSize,
      healthcarePriceLevel,
    );
  }

  return total;
}
