// ============================================================================
// College Cost Estimates (2025)
// Sources: College Board "Trends in College Pricing and Student Aid 2024"
//          National Center for Education Statistics (NCES)
// ============================================================================

export interface CollegeCostBreakdown {
  tuitionAndFees: number;
  roomAndBoard: number;
  total: number;
}

export type CollegeType = 'inStatePublic' | 'outOfStatePublic' | 'private';

export const COLLEGE_COSTS: Record<CollegeType, CollegeCostBreakdown> & {
  educationInflation: number;
} = {
  inStatePublic: {
    tuitionAndFees: 11260,
    roomAndBoard: 12770,
    total: 24030,
  },
  outOfStatePublic: {
    tuitionAndFees: 29150,
    roomAndBoard: 12770,
    total: 41920,
  },
  private: {
    tuitionAndFees: 43350,
    roomAndBoard: 16120,
    total: 59470,
  },
  educationInflation: 0.04, // 4% annual increase
};

/**
 * Estimate total 4-year college cost given current child age and college type.
 * Inflates costs to the year the child starts college (assumed age 18).
 *
 * @param childAge - Current age of the child
 * @param collegeType - Type of college
 * @param currentYear - Current year (for reference, not strictly needed since we use years-until)
 * @returns Object with per-year and total 4-year costs in future dollars
 */
export function estimateCollegeCost(
  childAge: number,
  collegeType: CollegeType,
): {
  annualCostAtStart: number;
  totalFourYear: number;
  yearByYear: number[];
} {
  const yearsUntilCollege = Math.max(0, 18 - childAge);
  const baseCost = COLLEGE_COSTS[collegeType].total;
  const inflation = COLLEGE_COSTS.educationInflation;

  // Cost inflated to each year of college
  const yearByYear: number[] = [];
  let total = 0;

  for (let year = 0; year < 4; year++) {
    const yearsFromNow = yearsUntilCollege + year;
    const inflatedCost = baseCost * Math.pow(1 + inflation, yearsFromNow);
    yearByYear.push(Math.round(inflatedCost));
    total += inflatedCost;
  }

  return {
    annualCostAtStart: yearByYear[0],
    totalFourYear: Math.round(total),
    yearByYear,
  };
}

/**
 * Calculate the required 529 savings given current balance, child age, and college type.
 * Returns additional savings needed (0 if the 529 balance + growth is sufficient).
 *
 * @param current529Balance - Current 529 plan balance
 * @param childAge - Current age of the child
 * @param collegeType - Type of college
 * @param expectedReturn - Expected annual return on 529 investments (default 0.06)
 * @returns Gap between projected 529 value and total college cost
 */
export function calculate529Gap(
  current529Balance: number,
  childAge: number,
  collegeType: CollegeType,
  expectedReturn: number = 0.06,
): number {
  const yearsUntilCollege = Math.max(0, 18 - childAge);
  const { totalFourYear } = estimateCollegeCost(childAge, collegeType);

  // Project 529 balance forward (no additional contributions - those are planned separately)
  const projected529 = current529Balance * Math.pow(1 + expectedReturn, yearsUntilCollege);

  return Math.max(0, Math.round(totalFourYear - projected529));
}

/**
 * Calculate the monthly 529 contribution needed to fully fund college.
 *
 * @param current529Balance - Current 529 plan balance
 * @param childAge - Current age of the child
 * @param collegeType - Type of college
 * @param expectedReturn - Expected annual return on 529 investments (default 0.06)
 * @returns Required monthly contribution, or 0 if already funded
 */
export function calculateMonthly529Contribution(
  current529Balance: number,
  childAge: number,
  collegeType: CollegeType,
  expectedReturn: number = 0.06,
): number {
  const gap = calculate529Gap(current529Balance, childAge, collegeType, expectedReturn);
  if (gap <= 0) return 0;

  const yearsUntilCollege = Math.max(1, 18 - childAge);
  const months = yearsUntilCollege * 12;
  const monthlyRate = expectedReturn / 12;

  // Future value of annuity formula, solved for payment:
  // FV = PMT * [((1 + r)^n - 1) / r]
  // PMT = FV / [((1 + r)^n - 1) / r]
  if (monthlyRate === 0) return gap / months;

  const factor = (Math.pow(1 + monthlyRate, months) - 1) / monthlyRate;
  return Math.round(gap / factor);
}

/**
 * Graduate school annual cost estimates (rough benchmarks).
 * These are total cost of attendance (tuition + living).
 */
export const GRAD_SCHOOL_COSTS = {
  mba: { annual: 80000, years: 2, total: 160000 },
  law: { annual: 65000, years: 3, total: 195000 },
  medical: { annual: 70000, years: 4, total: 280000 },
  masters: { annual: 45000, years: 2, total: 90000 },
  phd: { annual: 0, years: 5, total: 0 }, // typically funded
};
