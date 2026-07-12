// ============================================================================
// Social Security Benefit Estimation
// Pure computation - no external API calls
// ============================================================================

import { SS_WAGE_BASE_2025 } from '@/data/tax-brackets';

// ---------------------------------------------------------------------------
// 2025 PIA Bend Points
// ---------------------------------------------------------------------------

// The PIA formula uses bend points applied to AIME (Average Indexed Monthly Earnings).
// 2025 bend points:
const BEND_POINT_1 = 1226; // 90% of first $1,226
const BEND_POINT_2 = 7391; // 32% of $1,226 - $7,391

// PIA replacement rates
const RATE_1 = 0.90; // first bend point
const RATE_2 = 0.32; // between bend points
const RATE_3 = 0.15; // above second bend point

// ---------------------------------------------------------------------------
// Full Retirement Age (FRA)
// For born 1960 or later, FRA is 67
// ---------------------------------------------------------------------------

export function getFullRetirementAge(birthYear: number): number {
  if (birthYear <= 1937) return 65;
  if (birthYear === 1938) return 65 + 2 / 12;
  if (birthYear === 1939) return 65 + 4 / 12;
  if (birthYear === 1940) return 65 + 6 / 12;
  if (birthYear === 1941) return 65 + 8 / 12;
  if (birthYear === 1942) return 65 + 10 / 12;
  if (birthYear >= 1943 && birthYear <= 1954) return 66;
  if (birthYear === 1955) return 66 + 2 / 12;
  if (birthYear === 1956) return 66 + 4 / 12;
  if (birthYear === 1957) return 66 + 6 / 12;
  if (birthYear === 1958) return 66 + 8 / 12;
  if (birthYear === 1959) return 66 + 10 / 12;
  return 67; // 1960 and later
}

// ---------------------------------------------------------------------------
// Age Adjustment Factor
//
// Claiming before FRA: reduced by 5/9 of 1% per month for first 36 months,
// then 5/12 of 1% per month for additional months.
//
// Claiming after FRA: increased by 8% per year (2/3% per month) for each
// month delayed, up to age 70.
// ---------------------------------------------------------------------------

export function getAgeAdjustmentFactor(claimingAge: number, birthYear: number): number {
  const fra = getFullRetirementAge(birthYear);
  const monthsFromFRA = Math.round((claimingAge - fra) * 12);

  if (monthsFromFRA === 0) return 1.0;

  if (monthsFromFRA < 0) {
    // Early claiming
    const monthsEarly = Math.abs(monthsFromFRA);
    // First 36 months: reduce by 5/9 of 1% per month = 0.00555... per month
    const firstPortion = Math.min(monthsEarly, 36);
    const reduction1 = firstPortion * (5 / 9 / 100);
    // Additional months beyond 36: reduce by 5/12 of 1% per month
    const secondPortion = Math.max(monthsEarly - 36, 0);
    const reduction2 = secondPortion * (5 / 12 / 100);
    return 1.0 - reduction1 - reduction2;
  }

  // Delayed claiming (after FRA, up to age 70)
  const monthsDelayed = Math.min(monthsFromFRA, Math.round((70 - fra) * 12));
  // 8% per year = 2/3% per month
  const increase = monthsDelayed * (2 / 3 / 100);
  return 1.0 + increase;
}

// ---------------------------------------------------------------------------
// PIA Calculation from Average Annual Earnings
//
// Steps:
// 1. Convert annual earnings to monthly (AIME)
// 2. Apply bend point formula
// 3. Result is monthly PIA at FRA
// ---------------------------------------------------------------------------

export function calculatePIA(averageAnnualEarnings: number): number {
  // Cap at the SS taxable wage base for the purpose of benefit calculation
  const cappedEarnings = Math.min(averageAnnualEarnings, SS_WAGE_BASE_2025);
  const aime = cappedEarnings / 12;

  let pia = 0;

  if (aime <= BEND_POINT_1) {
    pia = aime * RATE_1;
  } else if (aime <= BEND_POINT_2) {
    pia = BEND_POINT_1 * RATE_1 + (aime - BEND_POINT_1) * RATE_2;
  } else {
    pia =
      BEND_POINT_1 * RATE_1 +
      (BEND_POINT_2 - BEND_POINT_1) * RATE_2 +
      (aime - BEND_POINT_2) * RATE_3;
  }

  // PIA is rounded down to the nearest dime
  return Math.floor(pia * 10) / 10;
}

// ---------------------------------------------------------------------------
// Estimate Annual SS Benefit
//
// Takes average annual earnings and claiming age, returns annual benefit
// in today's dollars (before COLA adjustments).
// ---------------------------------------------------------------------------

export function estimateSSBenefit(
  averageAnnualEarnings: number,
  claimingAge: number,
  birthYear: number = 1960,
): number {
  if (averageAnnualEarnings <= 0) return 0;

  // SS cannot be claimed before 62: clamp instead of silently paying $0
  const effectiveClaimingAge = Math.max(claimingAge, 62);

  const pia = calculatePIA(averageAnnualEarnings);
  const adjustmentFactor = getAgeAdjustmentFactor(effectiveClaimingAge, birthYear);

  // Monthly benefit adjusted for claiming age
  const monthlyBenefit = pia * adjustmentFactor;

  // Return annual benefit
  return Math.round(monthlyBenefit * 12 * 100) / 100;
}

// ---------------------------------------------------------------------------
// Estimate SS Benefit from stated monthly amount
//
// If the user provides their own SSA estimate (from ssa.gov), use it
// and adjust for claiming age. The SSA statement gives the benefit at FRA.
// ---------------------------------------------------------------------------

export function adjustSSBenefitForAge(
  monthlyBenefitAtFRA: number,
  claimingAge: number,
  birthYear: number = 1960,
): number {
  if (monthlyBenefitAtFRA <= 0) return 0;

  // SS cannot be claimed before 62: clamp instead of silently paying $0
  const effectiveClaimingAge = Math.max(claimingAge, 62);

  const adjustmentFactor = getAgeAdjustmentFactor(effectiveClaimingAge, birthYear);
  const adjustedMonthly = monthlyBenefitAtFRA * adjustmentFactor;

  return Math.round(adjustedMonthly * 12 * 100) / 100;
}

// ---------------------------------------------------------------------------
// COLA-Adjusted Benefit for a Future Year
//
// Apply cost-of-living adjustment from current year to target year.
// ---------------------------------------------------------------------------

export function applyCOLA(
  annualBenefit: number,
  yearsFromNow: number,
  colaRate: number,
): number {
  return annualBenefit * Math.pow(1 + colaRate, yearsFromNow);
}

