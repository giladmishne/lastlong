// ============================================================================
// Social Security Benefit Estimation
// Pure computation - no external API calls
// ============================================================================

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

// Maximum taxable earnings for SS (2025)
const SS_MAX_TAXABLE = 176100;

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
  // Cap at SS max taxable for the purpose of benefit calculation
  const cappedEarnings = Math.min(averageAnnualEarnings, SS_MAX_TAXABLE);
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
  if (claimingAge < 62 || averageAnnualEarnings <= 0) return 0;

  const pia = calculatePIA(averageAnnualEarnings);
  const adjustmentFactor = getAgeAdjustmentFactor(claimingAge, birthYear);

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
  if (claimingAge < 62 || monthlyBenefitAtFRA <= 0) return 0;

  const adjustmentFactor = getAgeAdjustmentFactor(claimingAge, birthYear);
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

// ---------------------------------------------------------------------------
// Breakeven Analysis
//
// Calculate the age at which total cumulative benefits from a later claiming
// age exceed those from an earlier claiming age.
// ---------------------------------------------------------------------------

export interface BreakevenResult {
  age62vs67: number;
  age62vs70: number;
  age67vs70: number;
}

export function calculateBreakeven(
  averageAnnualEarnings: number,
  birthYear: number = 1960,
  colaRate: number = 0.02,
): BreakevenResult {
  const benefit62 = estimateSSBenefit(averageAnnualEarnings, 62, birthYear);
  const benefit67 = estimateSSBenefit(averageAnnualEarnings, 67, birthYear);
  const benefit70 = estimateSSBenefit(averageAnnualEarnings, 70, birthYear);

  return {
    age62vs67: findBreakevenAge(benefit62, 62, benefit67, 67, colaRate),
    age62vs70: findBreakevenAge(benefit62, 62, benefit70, 70, colaRate),
    age67vs70: findBreakevenAge(benefit67, 67, benefit70, 70, colaRate),
  };
}

function findBreakevenAge(
  earlyBenefit: number,
  earlyAge: number,
  lateBenefit: number,
  lateAge: number,
  colaRate: number,
): number {
  let earlyCumulative = 0;
  let lateCumulative = 0;

  // Simulate year by year from earlyAge to age 100
  for (let age = earlyAge; age <= 100; age++) {
    const yearsFromEarlyStart = age - earlyAge;
    const yearsFromLateStart = age - lateAge;

    // Accumulate early benefits (starts at earlyAge)
    if (age >= earlyAge) {
      earlyCumulative += earlyBenefit * Math.pow(1 + colaRate, yearsFromEarlyStart);
    }

    // Accumulate late benefits (starts at lateAge)
    if (age >= lateAge) {
      lateCumulative += lateBenefit * Math.pow(1 + colaRate, Math.max(yearsFromLateStart, 0));
    }

    // Check if late has overtaken early
    if (lateCumulative > earlyCumulative && age > lateAge) {
      return age;
    }
  }

  // If they never cross by 100, return 100
  return 100;
}

// ---------------------------------------------------------------------------
// Maximum SS Benefit (2025, at age 70)
// For reference and validation
// ---------------------------------------------------------------------------

export const MAX_SS_MONTHLY_2025 = 5108; // approximate max at age 70

// ---------------------------------------------------------------------------
// Spousal Benefit Calculation
//
// Spouse gets the higher of:
// 1. Their own benefit
// 2. 50% of the higher-earning spouse's PIA (if claimed at FRA or later)
// ---------------------------------------------------------------------------

export function calculateSpousalBenefit(
  spouseOwnBenefit: number,
  higherEarnerPIA: number,
  spouseClaimingAge: number,
  birthYear: number = 1960,
): number {
  const spousalMaxMonthly = higherEarnerPIA / 12 * 0.5;
  const ownMonthly = spouseOwnBenefit / 12;

  // If own benefit exceeds 50% of spouse PIA, they get own benefit
  if (ownMonthly >= spousalMaxMonthly) {
    return spouseOwnBenefit;
  }

  // Spousal benefit is reduced for early claiming (before FRA)
  const fra = getFullRetirementAge(birthYear);
  const monthsEarly = Math.max(0, Math.round((fra - spouseClaimingAge) * 12));

  let reduction = 0;
  if (monthsEarly > 0) {
    // First 36 months: 25/36 of 1% per month
    const first36 = Math.min(monthsEarly, 36);
    reduction += first36 * (25 / 36 / 100);
    // Additional months: 5/12 of 1% per month
    const beyond36 = Math.max(monthsEarly - 36, 0);
    reduction += beyond36 * (5 / 12 / 100);
  }

  const adjustedSpousalMonthly = spousalMaxMonthly * (1 - reduction);
  const effectiveMonthly = Math.max(ownMonthly, adjustedSpousalMonthly);

  return Math.round(effectiveMonthly * 12 * 100) / 100;
}
