// ============================================================================
// Social Security Benefit Estimation
// Pure computation - no external API calls
// ============================================================================

import { SOCIAL_SECURITY, SS_WAGE_BASE } from '@/data/tax-brackets';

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
  const cappedEarnings = Math.min(averageAnnualEarnings, SS_WAGE_BASE);
  const aime = cappedEarnings / 12;

  const { bendPoint1, bendPoint2 } = SOCIAL_SECURITY;
  const pia =
    Math.min(aime, bendPoint1) * 0.9 +
    Math.max(Math.min(aime, bendPoint2) - bendPoint1, 0) * 0.32 +
    Math.max(aime - bendPoint2, 0) * 0.15;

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
// Benefit from an Earnings Record
//
// SSA averages the highest 35 years of wage-indexed earnings, counting missing
// years as zero. Everything here is in today's dollars, so real wage growth
// before claiming is ignored (slightly conservative for younger workers).
// These run once per plan, not once per simulated year.
// ---------------------------------------------------------------------------

export interface EarningsRecord {
  /** Years with covered earnings so far. */
  yearsWorked: number;
  /** Average covered earnings over those years, in today's dollars. */
  averagePastEarnings: number;
  /** Earnings for each future year up to claiming, in today's dollars. */
  futureEarnings: readonly number[];
}

const BENEFIT_YEARS = 35;
const MIN_YEARS_FOR_BENEFIT = 10; // 40 quarters of coverage

/**
 * Annual primary insurance amount (the benefit at full retirement age, before
 * any early or delayed claiming adjustment) in today's dollars.
 */
export function estimateAnnualPIA(record: EarningsRecord): number {
  const pastEarnings = Math.min(record.averagePastEarnings, SS_WAGE_BASE);
  const years = record.futureEarnings
    .filter((earnings) => earnings > 0)
    .map((earnings) => Math.min(earnings, SS_WAGE_BASE));
  if (pastEarnings > 0) {
    for (let i = 0; i < Math.round(record.yearsWorked); i++) years.push(pastEarnings);
  }
  if (years.length < MIN_YEARS_FOR_BENEFIT) return 0;

  const topYearsTotal = years
    .sort((a, b) => b - a)
    .slice(0, BENEFIT_YEARS)
    .reduce((sum, earnings) => sum + earnings, 0);
  return calculatePIA(topYearsTotal / BENEFIT_YEARS) * 12;
}

/** Annual retirement benefit from an earnings record, adjusted for claiming age. */
export function estimateSSBenefitFromRecord(
  record: EarningsRecord,
  claimingAge: number,
  birthYear: number,
): number {
  // SS cannot be claimed before 62: clamp instead of silently paying $0
  return estimateAnnualPIA(record) * getAgeAdjustmentFactor(Math.max(claimingAge, 62), birthYear);
}

// ---------------------------------------------------------------------------
// Spousal Benefit
//
// Tops up the spouse's own benefit toward half of the worker's PIA. It cannot
// start before the worker has claimed or before age 62. Starting before the spouse's full
// retirement age reduces it by 25/36 of 1% per month for the first 36 months
// and 5/12 of 1% beyond; waiting past that age does not increase it.
// ---------------------------------------------------------------------------

/**
 * Annual spousal top-up, paid in addition to the spouse's own benefit.
 *
 * @param workerAnnualPIA - Worker's annual PIA (not the benefit actually claimed)
 * @param spouseAnnualPIA - Spouse's own annual PIA (0 without a work record)
 * @param spouseStartAge - Spouse's age once BOTH have claimed
 * @param spouseBirthYear - Spouse's birth year
 */
export function getSpousalTopUp(
  workerAnnualPIA: number,
  spouseAnnualPIA: number,
  spouseStartAge: number,
  spouseBirthYear: number,
): number {
  if (spouseStartAge < 62) return 0;
  const fullTopUp = Math.max(workerAnnualPIA / 2 - spouseAnnualPIA, 0);
  const monthsEarly = Math.max(
    Math.round((getFullRetirementAge(spouseBirthYear) - spouseStartAge) * 12),
    0,
  );
  const reduction =
    (Math.min(monthsEarly, 36) * (25 / 36) + Math.max(monthsEarly - 36, 0) * (5 / 12)) / 100;
  return fullTopUp * (1 - reduction);
}

// ---------------------------------------------------------------------------
// Survivor Benefit
// ---------------------------------------------------------------------------

/**
 * Annual survivor benefit. The survivor receives the larger of this and their
 * own benefit, not both. Payable from age 60, whether or not the deceased had
 * claimed; 71.5% at 60 rising to 100% at the survivor's full retirement age.
 *
 * @param deceasedAnnualPIA - Deceased's annual PIA
 * @param deceasedClaimingAge - Age the deceased claimed or planned to claim
 * @param deceasedAgeAtDeath - Deceased's age at death
 * @param deceasedBirthYear - Deceased's birth year
 * @param survivorStartAge - Survivor's age when the benefit starts (0 if under 60)
 * @param survivorBirthYear - Survivor's birth year
 */
export function getSurvivorBenefit(
  deceasedAnnualPIA: number,
  deceasedClaimingAge: number,
  deceasedAgeAtDeath: number,
  deceasedBirthYear: number,
  survivorStartAge: number,
  survivorBirthYear: number,
): number {
  if (survivorStartAge < 60) return 0;

  // Someone who dies before claiming passes on the full PIA, plus any delayed
  // credits earned by then. A claimed benefit passes on as it was, except that
  // an early-claiming reduction cannot take the survivor below 82.5% of the PIA.
  const hadClaimed = deceasedAgeAtDeath >= deceasedClaimingAge;
  const deceasedFactor = getAgeAdjustmentFactor(
    Math.max(hadClaimed ? deceasedClaimingAge : deceasedAgeAtDeath, 62),
    deceasedBirthYear,
  );
  const limit = hadClaimed ? Math.max(deceasedFactor, 0.825) : Infinity;

  // The survivor schedule for full retirement age runs two birth years later
  // than the retirement one (67 for those born in 1962 or later)
  const survivorFRA = getFullRetirementAge(survivorBirthYear - 2);
  const yearsEarly = Math.max(survivorFRA - survivorStartAge, 0);
  const ageFactor = 1 - 0.285 * (yearsEarly / (survivorFRA - 60));

  return deceasedAnnualPIA * Math.min(Math.max(deceasedFactor, 1) * ageFactor, limit);
}

// ---------------------------------------------------------------------------
// Earnings Test
//
// Before the year of full retirement age, $1 of benefits is withheld for every
// $2 of wages above the exempt amount. The milder rule for the months before
// the birthday in the year of full retirement age is not modeled.
//
// Withheld benefits are not lost: from full retirement age SSA recomputes the
// benefit as if it had been claimed later by the number of months withheld,
// i.e. getAgeAdjustmentFactor(claimingAge + years of benefits withheld).
// ---------------------------------------------------------------------------

/**
 * Benefits withheld this year (nominal). Only the beneficiary's own wages count
 * against their own benefit.
 *
 * @param annualBenefit - Benefit due this year (nominal)
 * @param wages - Wages or net self-employment income this year (nominal)
 * @param age - Age reached this year
 * @param birthYear - Birth year
 * @param priceLevel - Cumulative price level (1.0 = today)
 */
export function getEarningsTestWithholding(
  annualBenefit: number,
  wages: number,
  age: number,
  birthYear: number,
  priceLevel: number,
): number {
  if (age >= Math.floor(getFullRetirementAge(birthYear))) return 0;
  const excess = wages - SOCIAL_SECURITY.earningsTestExemptAmount * priceLevel;
  if (excess <= 0) return 0;
  return Math.min(excess * SOCIAL_SECURITY.earningsTestWithholdRate, annualBenefit);
}
