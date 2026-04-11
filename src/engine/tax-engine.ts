// ============================================================================
// Federal & State Tax Engine
// Pure computation - no external API calls
// ============================================================================

// Types are used only by consumers importing these functions

// ---------------------------------------------------------------------------
// Filing status type (matches the plan type but also used independently)
// ---------------------------------------------------------------------------

export type FilingStatus = 'single' | 'married' | 'headOfHousehold';

// ---------------------------------------------------------------------------
// 2025 Federal Income Tax Brackets (Marginal Rates)
// ---------------------------------------------------------------------------

interface TaxBracket {
  min: number;
  max: number;
  rate: number;
}

const FEDERAL_BRACKETS_2025: Record<FilingStatus, TaxBracket[]> = {
  single: [
    { min: 0, max: 11925, rate: 0.10 },
    { min: 11925, max: 48475, rate: 0.12 },
    { min: 48475, max: 103350, rate: 0.22 },
    { min: 103350, max: 197300, rate: 0.24 },
    { min: 197300, max: 250525, rate: 0.32 },
    { min: 250525, max: 626350, rate: 0.35 },
    { min: 626350, max: Infinity, rate: 0.37 },
  ],
  married: [
    { min: 0, max: 23850, rate: 0.10 },
    { min: 23850, max: 96950, rate: 0.12 },
    { min: 96950, max: 206700, rate: 0.22 },
    { min: 206700, max: 394600, rate: 0.24 },
    { min: 394600, max: 501050, rate: 0.32 },
    { min: 501050, max: 751600, rate: 0.35 },
    { min: 751600, max: Infinity, rate: 0.37 },
  ],
  headOfHousehold: [
    { min: 0, max: 17000, rate: 0.10 },
    { min: 17000, max: 64850, rate: 0.12 },
    { min: 64850, max: 103350, rate: 0.22 },
    { min: 103350, max: 197300, rate: 0.24 },
    { min: 197300, max: 250500, rate: 0.32 },
    { min: 250500, max: 626350, rate: 0.35 },
    { min: 626350, max: Infinity, rate: 0.37 },
  ],
};

// ---------------------------------------------------------------------------
// 2025 Standard Deduction
// ---------------------------------------------------------------------------

const STANDARD_DEDUCTION_2025: Record<FilingStatus, number> = {
  single: 15000,
  married: 30000,
  headOfHousehold: 22500,
};

// ---------------------------------------------------------------------------
// 2025 Long-Term Capital Gains Brackets
// ---------------------------------------------------------------------------

const LTCG_BRACKETS_2025: Record<FilingStatus, TaxBracket[]> = {
  single: [
    { min: 0, max: 48350, rate: 0.00 },
    { min: 48350, max: 533400, rate: 0.15 },
    { min: 533400, max: Infinity, rate: 0.20 },
  ],
  married: [
    { min: 0, max: 96700, rate: 0.00 },
    { min: 96700, max: 600050, rate: 0.15 },
    { min: 600050, max: Infinity, rate: 0.20 },
  ],
  headOfHousehold: [
    { min: 0, max: 64750, rate: 0.00 },
    { min: 64750, max: 566700, rate: 0.15 },
    { min: 566700, max: Infinity, rate: 0.20 },
  ],
};

// ---------------------------------------------------------------------------
// NIIT Thresholds (Net Investment Income Tax)
// ---------------------------------------------------------------------------

const NIIT_THRESHOLD: Record<FilingStatus, number> = {
  single: 200000,
  married: 250000,
  headOfHousehold: 200000,
};

const NIIT_RATE = 0.038;

// ---------------------------------------------------------------------------
// FICA Constants (2025)
// ---------------------------------------------------------------------------

const SS_WAGE_BASE_2025 = 176100;
const SS_RATE = 0.062;
const MEDICARE_RATE = 0.0145;
const ADDITIONAL_MEDICARE_RATE = 0.009;

const ADDITIONAL_MEDICARE_THRESHOLD: Record<FilingStatus, number> = {
  single: 200000,
  married: 250000,
  headOfHousehold: 200000,
};

// ---------------------------------------------------------------------------
// Marginal Tax Calculation (used for both income and capital gains)
// ---------------------------------------------------------------------------

function calculateMarginalTax(taxableIncome: number, brackets: TaxBracket[]): number {
  if (taxableIncome <= 0) return 0;

  let tax = 0;
  for (const bracket of brackets) {
    if (taxableIncome <= bracket.min) break;
    const taxableInBracket = Math.min(taxableIncome, bracket.max) - bracket.min;
    tax += taxableInBracket * bracket.rate;
  }
  return tax;
}

// ---------------------------------------------------------------------------
// Capital Gains Tax Calculation
//
// LTCG brackets are based on total taxable income (ordinary + LTCG).
// The LTCG "stacks" on top of ordinary income, meaning the LTCG bracket
// that applies depends on where ordinary income places you.
// ---------------------------------------------------------------------------

function calculateCapitalGainsTax(
  ordinaryTaxableIncome: number,
  ltcg: number,
  filingStatus: FilingStatus,
): number {
  if (ltcg <= 0) return 0;

  const brackets = LTCG_BRACKETS_2025[filingStatus];
  let tax = 0;

  // LTCG sits "on top of" ordinary income in the bracket structure.
  // We need to figure out how much LTCG falls in each LTCG bracket.
  const stackBottom = Math.max(ordinaryTaxableIncome, 0);
  const stackTop = stackBottom + ltcg;

  for (const bracket of brackets) {
    if (stackTop <= bracket.min) break;
    if (stackBottom >= bracket.max) continue;

    const rangeStart = Math.max(stackBottom, bracket.min);
    const rangeEnd = Math.min(stackTop, bracket.max);
    const amountInBracket = rangeEnd - rangeStart;

    if (amountInBracket > 0) {
      tax += amountInBracket * bracket.rate;
    }
  }

  return tax;
}

// ---------------------------------------------------------------------------
// NIIT Calculation
// ---------------------------------------------------------------------------

function calculateNIIT(
  agi: number,
  investmentIncome: number,
  filingStatus: FilingStatus,
): number {
  const threshold = NIIT_THRESHOLD[filingStatus];
  if (agi <= threshold) return 0;

  // NIIT applies to the lesser of: net investment income, or AGI above threshold
  const excessAGI = agi - threshold;
  const niitBase = Math.min(investmentIncome, excessAGI);
  return niitBase * NIIT_RATE;
}

// ---------------------------------------------------------------------------
// FICA Calculation
// ---------------------------------------------------------------------------

export function calculateFICA(
  wages: number,
  selfEmployed: boolean = false,
  filingStatus: FilingStatus = 'single',
): number {
  if (wages <= 0) return 0;

  // Self-employed pay both halves (employee + employer)
  const multiplier = selfEmployed ? 2 : 1;

  // Social Security
  const ssWages = Math.min(wages, SS_WAGE_BASE_2025);
  const ssTax = ssWages * SS_RATE * multiplier;

  // Medicare (no wage cap)
  const medicareTax = wages * MEDICARE_RATE * multiplier;

  // Additional Medicare Tax (employee-side only, no employer match)
  const additionalMedicareThreshold = ADDITIONAL_MEDICARE_THRESHOLD[filingStatus];
  const additionalMedicare =
    wages > additionalMedicareThreshold
      ? (wages - additionalMedicareThreshold) * ADDITIONAL_MEDICARE_RATE
      : 0;

  let totalFica = ssTax + medicareTax + additionalMedicare;

  // Self-employed get to deduct the employer-equivalent portion, but for
  // simplicity in a planning tool, we just return the total FICA liability.
  // The deduction is handled at the income level by the caller if needed.
  if (selfEmployed) {
    // SE tax is computed on 92.35% of net SE income
    const seBase = wages * 0.9235;
    const seSS = Math.min(seBase, SS_WAGE_BASE_2025) * SS_RATE * 2;
    const seMedicare = seBase * MEDICARE_RATE * 2;
    const seAdditional =
      seBase > additionalMedicareThreshold
        ? (seBase - additionalMedicareThreshold) * ADDITIONAL_MEDICARE_RATE
        : 0;
    totalFica = seSS + seMedicare + seAdditional;
  }

  return Math.round(totalFica * 100) / 100;
}

// ---------------------------------------------------------------------------
// Main Tax Calculation
// ---------------------------------------------------------------------------

export interface TaxBreakdown {
  federal: number;
  state: number;
  fica: number;
  capitalGains: number;
  niit: number;
  total: number;
  effectiveRate: number;
  marginalRate: number;
  // Income composition (for display purposes)
  ordinaryIncome: number;
  taxableSocialSecurity: number;
  longTermCapitalGains: number;
}

export function calculateTotalTax(
  ordinaryIncome: number,
  ltcg: number,
  filingStatus: FilingStatus,
  stateEffectiveRate: number,
  wages: number = ordinaryIncome,
  selfEmployed: boolean = false,
): TaxBreakdown {
  // 1. Standard deduction applies to ordinary income
  const standardDeduction = STANDARD_DEDUCTION_2025[filingStatus];
  const ordinaryTaxableIncome = Math.max(ordinaryIncome - standardDeduction, 0);

  // 2. Federal income tax on ordinary income (marginal brackets)
  const federalIncomeTax = calculateMarginalTax(
    ordinaryTaxableIncome,
    FEDERAL_BRACKETS_2025[filingStatus],
  );

  // 3. Capital gains tax (stacked on top of ordinary taxable income)
  const capitalGainsTax = calculateCapitalGainsTax(
    ordinaryTaxableIncome,
    ltcg,
    filingStatus,
  );

  // 4. NIIT on investment income
  const agi = ordinaryIncome + ltcg;
  const niit = calculateNIIT(agi, ltcg, filingStatus);

  // 5. FICA on wages (not on investment income or retirement withdrawals)
  const fica = calculateFICA(wages, selfEmployed, filingStatus);

  // 6. State tax (simple effective rate on all income)
  const stateTax = (ordinaryIncome + ltcg) * stateEffectiveRate;

  // 7. Total
  const total = federalIncomeTax + capitalGainsTax + niit + fica + stateTax;

  // 8. Effective rate
  const totalIncome = ordinaryIncome + ltcg;
  const effectiveRate = totalIncome > 0 ? total / totalIncome : 0;

  // 9. Marginal rate - find the bracket the last dollar of ordinary income falls in
  let marginalRate = 0;
  const brackets = FEDERAL_BRACKETS_2025[filingStatus];
  for (const bracket of brackets) {
    if (ordinaryTaxableIncome > bracket.min) {
      marginalRate = bracket.rate;
    }
  }

  return {
    federal: Math.round(federalIncomeTax * 100) / 100,
    state: Math.round(stateTax * 100) / 100,
    fica: Math.round(fica * 100) / 100,
    capitalGains: Math.round(capitalGainsTax * 100) / 100,
    niit: Math.round(niit * 100) / 100,
    total: Math.round(total * 100) / 100,
    effectiveRate: Math.round(effectiveRate * 10000) / 10000,
    marginalRate,
    ordinaryIncome: Math.round(ordinaryIncome),
    taxableSocialSecurity: 0, // Set by estimateYearlyTax which has SS context
    longTermCapitalGains: Math.round(ltcg),
  };
}

// ---------------------------------------------------------------------------
// Utility: Estimate taxes for a given year's income mix
// Used by the projection engine for quick tax estimates
// ---------------------------------------------------------------------------

export function estimateYearlyTax(
  earnedIncome: number,
  traditionalWithdrawal: number,
  socialSecurity: number,
  ltcg: number,
  filingStatus: FilingStatus,
  stateEffectiveRate: number,
): TaxBreakdown {
  // Social Security: up to 85% may be taxable depending on combined income
  const provisionalIncome =
    earnedIncome +
    traditionalWithdrawal +
    ltcg +
    socialSecurity * 0.5;

  let taxableSS: number;
  const ssThresholds =
    filingStatus === 'married'
      ? { low: 32000, high: 44000 }
      : { low: 25000, high: 34000 };

  if (provisionalIncome <= ssThresholds.low) {
    taxableSS = 0;
  } else if (provisionalIncome <= ssThresholds.high) {
    taxableSS = Math.min(
      (provisionalIncome - ssThresholds.low) * 0.5,
      socialSecurity * 0.5,
    );
  } else {
    const base = Math.min(
      (ssThresholds.high - ssThresholds.low) * 0.5,
      socialSecurity * 0.5,
    );
    const additional = (provisionalIncome - ssThresholds.high) * 0.85;
    taxableSS = Math.min(base + additional, socialSecurity * 0.85);
  }

  const ordinaryIncome = earnedIncome + traditionalWithdrawal + taxableSS;

  const result = calculateTotalTax(
    ordinaryIncome,
    ltcg,
    filingStatus,
    stateEffectiveRate,
    earnedIncome,
    false,
  );

  // Enrich with SS-aware income composition
  result.taxableSocialSecurity = Math.round(taxableSS);
  result.ordinaryIncome = Math.round(ordinaryIncome);
  result.longTermCapitalGains = Math.round(ltcg);

  return result;
}

// ---------------------------------------------------------------------------
// Utility: Get standard deduction for a filing status
// ---------------------------------------------------------------------------

export function getStandardDeduction(filingStatus: FilingStatus): number {
  return STANDARD_DEDUCTION_2025[filingStatus];
}

// ---------------------------------------------------------------------------
// Utility: Get marginal bracket for a given income
// ---------------------------------------------------------------------------

export function getMarginalBracket(
  taxableIncome: number,
  filingStatus: FilingStatus,
): { rate: number; bracketFloor: number; bracketCeiling: number } {
  const brackets = FEDERAL_BRACKETS_2025[filingStatus];
  for (let i = brackets.length - 1; i >= 0; i--) {
    if (taxableIncome > brackets[i].min) {
      return {
        rate: brackets[i].rate,
        bracketFloor: brackets[i].min,
        bracketCeiling: brackets[i].max,
      };
    }
  }
  return { rate: 0.10, bracketFloor: 0, bracketCeiling: brackets[0].max };
}
