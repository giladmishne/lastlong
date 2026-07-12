// ============================================================================
// College Cost Estimates (2025)
// Full cost of attendance (tuition & fees + room, board, and other expenses),
// derived from College Board "Trends in College Pricing and Student Aid 2024"
// and NCES figures, rounded for planning.
//
// src/data/ is the single source of truth for these tables. They are consumed
// by src/engine and src/components — do not redefine these values elsewhere.
// ============================================================================

export interface CollegeCostBreakdown {
  tuitionAndFees: number;
  // Room & board plus books, supplies, transportation, and personal expenses
  // (the balance of full cost of attendance).
  roomAndBoard: number;
  total: number; // full cost of attendance (computed, never hardcoded)
}

// Matches Child['collegeType'] in src/engine/types.ts.
export type CollegeType = 'inStatePublic' | 'outOfStatePublic' | 'private' | 'none';

function costBreakdown(tuitionAndFees: number, roomAndBoard: number): CollegeCostBreakdown {
  return { tuitionAndFees, roomAndBoard, total: tuitionAndFees + roomAndBoard };
}

// Annual full cost of attendance, in today's dollars.
export const COLLEGE_COSTS: Record<CollegeType, CollegeCostBreakdown> = {
  inStatePublic: costBreakdown(11500, 16500), // total 28,000
  outOfStatePublic: costBreakdown(29500, 16500), // total 46,000
  private: costBreakdown(44000, 18000), // total 62,000
  none: costBreakdown(0, 0),
};

// Education-specific cost inflation (historically outpaces CPI).
export const EDUCATION_INFLATION = 0.04; // 4% annual increase

/**
 * Estimate total 4-year college cost given current child age and college type.
 * Inflates full cost of attendance to the years the child attends college
 * (assumed to start at age 18).
 *
 * @param childAge - Current age of the child
 * @param collegeType - Type of college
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

  // Cost inflated to each year of college
  const yearByYear: number[] = [];
  let total = 0;

  for (let year = 0; year < 4; year++) {
    const yearsFromNow = yearsUntilCollege + year;
    const inflatedCost = baseCost * Math.pow(1 + EDUCATION_INFLATION, yearsFromNow);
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

interface GradProgramCost {
  annual: number;
  years: number;
  total: number;
}

function gradProgram(annual: number, years: number): GradProgramCost {
  return { annual, years, total: annual * years };
}

/**
 * Graduate school annual cost estimates (rough benchmarks).
 * These are full cost of attendance (tuition + living); totals are computed.
 */
export const GRAD_SCHOOL_COSTS = {
  mba: gradProgram(80000, 2),
  law: gradProgram(65000, 3),
  medical: gradProgram(70000, 4),
  masters: gradProgram(45000, 2),
  phd: gradProgram(0, 5), // typically funded
};
