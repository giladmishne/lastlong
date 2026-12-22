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
