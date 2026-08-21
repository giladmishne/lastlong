// ============================================================================
// Federal & State Tax Engine
// Pure computation - no external API calls
//
// All 2026 tables (brackets, standard deduction, LTCG, NIIT, FICA) come from
// src/data/tax-brackets.ts — the single source of truth. This module only
// implements the computation on top of those tables.
// ============================================================================

import {
  FEDERAL_TAX_BRACKETS,
  CAPITAL_GAINS_BRACKETS,
  NIIT_RATE,
  NIIT_THRESHOLDS,
  FICA,
  getStandardDeduction,
  calculateTaxableSSBenefits,
} from '@/data/tax-brackets';
import type { FilingStatus, TaxBracket } from '@/data/tax-brackets';

// ---------------------------------------------------------------------------
// Inflation indexing
//
// The tables in src/data are 2026 tables (today's dollars). Callers pass a
// cumulative price-level factor (`priceLevel`, 1.0 = today): nominal income is
// deflated by priceLevel, taxed against the 2026 tables, and the resulting tax
// re-inflated to nominal. Exceptions fixed in NOMINAL dollars by law (applied
// against nominal income, no indexing): SS-benefit taxation thresholds, NIIT
// thresholds, and the Additional Medicare Tax threshold.
// ---------------------------------------------------------------------------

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

  const brackets = CAPITAL_GAINS_BRACKETS[filingStatus];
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
// NIIT Calculation (thresholds fixed in nominal dollars by law — not indexed)
// ---------------------------------------------------------------------------

function calculateNIIT(
  agi: number,
  investmentIncome: number,
  filingStatus: FilingStatus,
): number {
  const threshold = NIIT_THRESHOLDS[filingStatus];
  if (agi <= threshold) return 0;

  // NIIT applies to the lesser of: net investment income, or AGI above threshold
  const excessAGI = agi - threshold;
  const niitBase = Math.min(investmentIncome, excessAGI);
  return niitBase * NIIT_RATE;
}

// ---------------------------------------------------------------------------
// FICA Calculation
//
// Applies to wages only (not pensions, withdrawals, or investment income).
// The SS wage base applies PER worker, so a married couple's wages are
// never lumped against a single cap.
// ---------------------------------------------------------------------------

export function calculateFICA(
  wages: number,
  spouseWages: number,
  filingStatus: FilingStatus,
  priceLevel: number,
  wagesAreSelfEmployment = false,
  spouseWagesAreSelfEmployment = false,
): number {
  const medicareEarnings =
    wages * (wagesAreSelfEmployment ? 0.9235 : 1) +
    spouseWages * (spouseWagesAreSelfEmployment ? 0.9235 : 1);
  if (medicareEarnings <= 0) return 0;

  // SS wage base is inflation-indexed
  const wageBase = FICA.socialSecurityWageCap * priceLevel;

  let fica = 0;
  const workers = [
    { wages, selfEmployed: wagesAreSelfEmployment },
    { wages: spouseWages, selfEmployed: spouseWagesAreSelfEmployment },
  ];
  for (const worker of workers) {
    const workerWages = worker.wages * (worker.selfEmployed ? 0.9235 : 1);
    if (workerWages <= 0) continue;
    const socialSecurityRate = worker.selfEmployed
      ? FICA.socialSecurityRate * 2
      : FICA.socialSecurityRate;
    const medicareRate = worker.selfEmployed ? FICA.medicareRate * 2 : FICA.medicareRate;
    fica += Math.min(workerWages, wageBase) * socialSecurityRate;
    fica += workerWages * medicareRate;
  }

  // Additional Medicare Tax: on COMBINED wages above the filing-status
  // threshold, which is fixed in nominal dollars by law (not indexed).
  const additionalThreshold = FICA.additionalMedicareThreshold[filingStatus];
  if (medicareEarnings > additionalThreshold) {
    fica += (medicareEarnings - additionalThreshold) * FICA.additionalMedicareRate;
  }

  return Math.round(fica * 100) / 100;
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
  wages: number,
  spouseWages: number,
  age: number,
  spouseAge: number | null,
  priceLevel: number,
  wagesAreSelfEmployment = false,
  spouseWagesAreSelfEmployment = false,
): TaxBreakdown {
  // Deflate nominal income to today's dollars for the indexed 2026 tables
  const realOrdinaryIncome = ordinaryIncome / priceLevel;
  const realLtcg = ltcg / priceLevel;

  // 1. Standard deduction (incl. 65+ additional amounts) applies to ordinary income
  const standardDeduction = getStandardDeduction(filingStatus, age, spouseAge);
  const ordinaryTaxableIncome = Math.max(realOrdinaryIncome - standardDeduction, 0);

  // 2. Federal income tax on ordinary income (marginal brackets, re-inflated)
  const federalIncomeTax =
    calculateMarginalTax(ordinaryTaxableIncome, FEDERAL_TAX_BRACKETS[filingStatus]) *
    priceLevel;

  // 3. Capital gains tax (stacked on top of ordinary taxable income).
  //    Standard deduction not used up by ordinary income offsets gains first.
  const unusedDeduction = Math.max(standardDeduction - realOrdinaryIncome, 0);
  const gainsSubjectToTax = Math.max(realLtcg - unusedDeduction, 0);
  const capitalGainsTax =
    calculateCapitalGainsTax(ordinaryTaxableIncome, gainsSubjectToTax, filingStatus) *
    priceLevel;

  // 4. NIIT on investment income (nominal thresholds against nominal income)
  const agi = ordinaryIncome + ltcg;
  const niit = calculateNIIT(agi, ltcg, filingStatus);

  // 5. FICA on wages, per worker (not on investment income or retirement withdrawals)
  const fica = calculateFICA(
    wages,
    spouseWages,
    filingStatus,
    priceLevel,
    wagesAreSelfEmployment,
    spouseWagesAreSelfEmployment,
  );

  // 6. State tax (simple effective rate on all income)
  const stateTax = (ordinaryIncome + ltcg) * stateEffectiveRate;

  // 7. Total
  const total = federalIncomeTax + capitalGainsTax + niit + fica + stateTax;

  // 8. Effective rate
  const totalIncome = ordinaryIncome + ltcg;
  const effectiveRate = totalIncome > 0 ? total / totalIncome : 0;

  // 9. Marginal rate - find the bracket the last dollar of ordinary income falls in
  //    (in today's dollars, matching the indexed brackets)
  let marginalRate = 0;
  const brackets = FEDERAL_TAX_BRACKETS[filingStatus];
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

export interface YearlyTaxInput {
  /** Primary earner's wages (subject to FICA). */
  wages: number;
  /** Spouse's wages (FICA wage base applied separately per worker). */
  spouseWages: number;
  /** Whether primary earnings are net self-employment income. */
  wagesAreSelfEmployment?: boolean;
  /** Whether spouse earnings are net self-employment income. */
  spouseWagesAreSelfEmployment?: boolean;
  /**
   * Ordinary income that is NOT wages (pension, taxable inherited-IRA
   * distributions). Taxed as ordinary income but exempt from FICA.
   */
  otherOrdinaryIncome: number;
  /** Traditional (pre-tax) account withdrawals, taxed as ordinary income. */
  traditionalWithdrawal: number;
  /** Total Social Security benefits (taxable portion is computed here). */
  socialSecurity: number;
  /** Realized long-term capital gains. */
  ltcg: number;
  /**
   * Pre-tax contributions (traditional 401k + HSA) planned for the year.
   * One-step approximation: the tax base is reduced by the PLANNED amounts,
   * while the projection's actual contributions remain capped by after-tax
   * cash flow. FICA still applies to gross wages.
   */
  preTaxContributions: number;
  filingStatus: FilingStatus;
  stateEffectiveRate: number;
  /** Primary taxpayer's age (for the 65+ additional standard deduction). */
  age: number;
  /** Spouse's age, or null if none. */
  spouseAge: number | null;
  /** Cumulative price-level factor (1.0 = today) for inflation indexing. */
  priceLevel: number;
}

export function estimateYearlyTax(input: YearlyTaxInput): TaxBreakdown {
  const {
    wages,
    spouseWages,
    wagesAreSelfEmployment = false,
    spouseWagesAreSelfEmployment = false,
    otherOrdinaryIncome,
    traditionalWithdrawal,
    socialSecurity,
    ltcg,
    preTaxContributions,
    filingStatus,
    stateEffectiveRate,
    age,
    spouseAge,
    priceLevel,
  } = input;

  // Pre-tax contributions can only shelter earned income
  const deductibleContributions = Math.min(preTaxContributions, wages + spouseWages);

  // Self-employed workers may deduct the employer-equivalent half of base SE
  // tax. Additional Medicare tax is not part of this deduction.
  const wageBase = FICA.socialSecurityWageCap * priceLevel;
  const selfEmploymentDeduction = [
    { wages, enabled: wagesAreSelfEmployment },
    { wages: spouseWages, enabled: spouseWagesAreSelfEmployment },
  ].reduce((sum, worker) => {
    if (!worker.enabled || worker.wages <= 0) return sum;
    const netEarnings = worker.wages * 0.9235;
    const baseTax =
      Math.min(netEarnings, wageBase) * FICA.socialSecurityRate * 2 +
      netEarnings * FICA.medicareRate * 2;
    return sum + baseTax / 2;
  }, 0);

  // Social Security taxation: thresholds are fixed in nominal dollars by law,
  // so the taxable portion is computed on NOMINAL income (no indexing).
  const otherIncome =
    wages +
    spouseWages -
    deductibleContributions +
    otherOrdinaryIncome +
    traditionalWithdrawal +
    ltcg -
    selfEmploymentDeduction;
  const taxableSS = calculateTaxableSSBenefits(socialSecurity, otherIncome, filingStatus);

  const ordinaryIncome = otherIncome - ltcg + taxableSS;

  const result = calculateTotalTax(
    ordinaryIncome,
    ltcg,
    filingStatus,
    stateEffectiveRate,
    wages,
    spouseWages,
    age,
    spouseAge,
    priceLevel,
    wagesAreSelfEmployment,
    spouseWagesAreSelfEmployment,
  );

  // Enrich with SS-aware income composition
  result.taxableSocialSecurity = Math.round(taxableSS);
  result.ordinaryIncome = Math.round(ordinaryIncome);
  result.longTermCapitalGains = Math.round(ltcg);

  return result;
}
