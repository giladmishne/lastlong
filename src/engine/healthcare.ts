// ============================================================================
// Healthcare Cost Estimation Engine
// Pre-Medicare (ACA) and Medicare costs with IRMAA
// Pure computation - no external API calls
// ============================================================================

// Types are used only by consumers importing these functions

// ---------------------------------------------------------------------------
// Federal Poverty Level (2025, Continental US)
// Used for ACA subsidy calculation
// ---------------------------------------------------------------------------

const FPL_BASE = 15650; // 1-person household
const FPL_PER_ADDITIONAL = 5530; // per additional person

export function getFederalPovertyLevel(householdSize: number): number {
  return FPL_BASE + Math.max(householdSize - 1, 0) * FPL_PER_ADDITIONAL;
}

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
// Based on income as % of FPL. The ACA caps premiums at a percentage of
// income for those between 100-400% FPL. Above 400% FPL, the cap is 8.5%
// of income (extended by IRA through 2025).
// ---------------------------------------------------------------------------

interface PremiumCapBracket {
  minFPLPercent: number;
  maxFPLPercent: number;
  premiumCapPercent: number; // max % of income spent on benchmark plan
}

const PREMIUM_CAP_BRACKETS: PremiumCapBracket[] = [
  { minFPLPercent: 100, maxFPLPercent: 150, premiumCapPercent: 0.02 },
  { minFPLPercent: 150, maxFPLPercent: 200, premiumCapPercent: 0.04 },
  { minFPLPercent: 200, maxFPLPercent: 250, premiumCapPercent: 0.06 },
  { minFPLPercent: 250, maxFPLPercent: 300, premiumCapPercent: 0.065 },
  { minFPLPercent: 300, maxFPLPercent: 400, premiumCapPercent: 0.085 },
  { minFPLPercent: 400, maxFPLPercent: Infinity, premiumCapPercent: 0.085 },
];

function getACASubsidizedPremium(
  annualIncome: number,
  householdSize: number,
  baseAnnualPremium: number,
): number {
  const fpl = getFederalPovertyLevel(householdSize);
  const fplPercent = (annualIncome / fpl) * 100;

  // Below 100% FPL: no ACA subsidy (Medicaid eligible in expansion states)
  if (fplPercent < 100) {
    // Assume Medicaid covers most costs
    return baseAnnualPremium * 0.1; // minimal cost
  }

  // Find applicable premium cap
  let premiumCapPercent = 0.085; // default above 400% FPL
  for (const bracket of PREMIUM_CAP_BRACKETS) {
    if (fplPercent >= bracket.minFPLPercent && fplPercent < bracket.maxFPLPercent) {
      premiumCapPercent = bracket.premiumCapPercent;
      break;
    }
  }

  const maxContribution = annualIncome * premiumCapPercent;

  // Subsidy = benchmark premium - max contribution (cannot be negative)
  const subsidy = Math.max(baseAnnualPremium - maxContribution, 0);

  // Actual premium = base - subsidy
  return Math.max(baseAnnualPremium - subsidy, 0);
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

// Part B standard premium (2025)
const MEDICARE_PART_B_STANDARD = 185.0; // monthly

// Part D average premium (2025)
const MEDICARE_PART_D_AVERAGE = 45.0; // monthly

// Medigap (supplement) average premium (2025, Plan G)
const MEDIGAP_AVERAGE = 180.0; // monthly

// ---------------------------------------------------------------------------
// IRMAA Surcharges (2025)
// Income-Related Monthly Adjustment Amount for Parts B and D
// Based on MAGI from 2 years prior
// ---------------------------------------------------------------------------

interface IRMAABracket {
  singleMin: number;
  singleMax: number;
  marriedMin: number;
  marriedMax: number;
  partBSurcharge: number; // monthly
  partDSurcharge: number; // monthly
}

const IRMAA_BRACKETS: IRMAABracket[] = [
  {
    singleMin: 0,
    singleMax: 106000,
    marriedMin: 0,
    marriedMax: 212000,
    partBSurcharge: 0,
    partDSurcharge: 0,
  },
  {
    singleMin: 106000,
    singleMax: 133000,
    marriedMin: 212000,
    marriedMax: 266000,
    partBSurcharge: 74.0,
    partDSurcharge: 13.7,
  },
  {
    singleMin: 133000,
    singleMax: 167000,
    marriedMin: 266000,
    marriedMax: 334000,
    partBSurcharge: 185.0,
    partDSurcharge: 35.3,
  },
  {
    singleMin: 167000,
    singleMax: 200000,
    marriedMin: 334000,
    marriedMax: 400000,
    partBSurcharge: 295.9,
    partDSurcharge: 57.0,
  },
  {
    singleMin: 200000,
    singleMax: 500000,
    marriedMin: 400000,
    marriedMax: 750000,
    partBSurcharge: 406.9,
    partDSurcharge: 78.6,
  },
  {
    singleMin: 500000,
    singleMax: Infinity,
    marriedMin: 750000,
    marriedMax: Infinity,
    partBSurcharge: 443.9,
    partDSurcharge: 85.8,
  },
];

function getIRMAASurcharge(
  annualIncome: number,
  filingStatus: 'single' | 'married' | 'headOfHousehold',
): { partBMonthly: number; partDMonthly: number } {
  const isMarried = filingStatus === 'married';

  for (const bracket of IRMAA_BRACKETS) {
    const min = isMarried ? bracket.marriedMin : bracket.singleMin;
    const max = isMarried ? bracket.marriedMax : bracket.singleMax;

    if (annualIncome >= min && annualIncome < max) {
      return {
        partBMonthly: bracket.partBSurcharge,
        partDMonthly: bracket.partDSurcharge,
      };
    }
  }

  // Above all brackets
  const lastBracket = IRMAA_BRACKETS[IRMAA_BRACKETS.length - 1];
  return {
    partBMonthly: lastBracket.partBSurcharge,
    partDMonthly: lastBracket.partDSurcharge,
  };
}

function getMedicareCost(
  annualIncome: number,
  filingStatus: 'single' | 'married' | 'headOfHousehold',
): number {
  const irmaa = getIRMAASurcharge(annualIncome, filingStatus);

  const monthlyTotal =
    MEDICARE_PART_B_STANDARD +
    irmaa.partBMonthly +
    MEDICARE_PART_D_AVERAGE +
    irmaa.partDMonthly +
    MEDIGAP_AVERAGE;

  // Add annual OOP estimate for Medicare age
  const annualOOP = 3000;

  return monthlyTotal * 12 + annualOOP;
}

// ---------------------------------------------------------------------------
// Main Healthcare Cost Function
// ---------------------------------------------------------------------------

export function annualHealthcareCost(
  age: number,
  annualIncome: number,
  householdSize: number,
  filingStatus: 'single' | 'married' | 'headOfHousehold',
): number {
  if (age >= 65) {
    // Medicare
    return getMedicareCost(annualIncome, filingStatus);
  }

  // Pre-Medicare (ACA)
  const baseMonthlyPremium = getBaseMonthlyPremium(age);
  const baseAnnualPremium = baseMonthlyPremium * 12;

  const subsidizedPremium = getACASubsidizedPremium(
    annualIncome,
    householdSize,
    baseAnnualPremium,
  );

  const oop = getAnnualOOP(age);

  return subsidizedPremium + oop;
}

// ---------------------------------------------------------------------------
// Healthcare Cost with Inflation
//
// Projects healthcare cost for a future year by applying healthcare-specific
// inflation rate from a base year.
// ---------------------------------------------------------------------------

export function projectedHealthcareCost(
  age: number,
  annualIncome: number,
  householdSize: number,
  filingStatus: 'single' | 'married' | 'headOfHousehold',
  yearsFromNow: number,
  healthcareInflationRate: number = 0.055,
): number {
  const baseCost = annualHealthcareCost(age, annualIncome, householdSize, filingStatus);
  return baseCost * Math.pow(1 + healthcareInflationRate, yearsFromNow);
}

// ---------------------------------------------------------------------------
// Couple Healthcare Cost
//
// For married couples, both may need coverage. If one spouse is 65+
// and the other isn't, they have different coverage types.
// ---------------------------------------------------------------------------

export function coupleHealthcareCost(
  age1: number,
  age2: number,
  annualIncome: number,
  householdSize: number,
  filingStatus: 'single' | 'married' | 'headOfHousehold',
): number {
  const cost1 = annualHealthcareCost(age1, annualIncome, householdSize, filingStatus);
  const cost2 = annualHealthcareCost(age2, annualIncome, householdSize, filingStatus);
  return cost1 + cost2;
}

// ---------------------------------------------------------------------------
// Estimate lifetime healthcare costs
// Useful for planning purposes
// ---------------------------------------------------------------------------

export function estimateLifetimeHealthcareCosts(
  currentAge: number,
  lifeExpectancy: number,
  currentIncome: number,
  householdSize: number,
  filingStatus: 'single' | 'married' | 'headOfHousehold',
  healthcareInflationRate: number = 0.055,
): number {
  let total = 0;
  for (let age = currentAge; age <= lifeExpectancy; age++) {
    const yearsFromNow = age - currentAge;
    total += projectedHealthcareCost(
      age,
      currentIncome,
      householdSize,
      filingStatus,
      yearsFromNow,
      healthcareInflationRate,
    );
  }
  return total;
}
