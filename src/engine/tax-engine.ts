// ============================================================================
// Federal & State Tax Engine
// Pure computation - no external API calls
//
// All tables (brackets, standard deduction, LTCG, NIIT, FICA) come from
// src/data/tax-brackets.ts — the single source of truth. This module only
// implements the computation on top of those tables.
// ============================================================================

import {
  FEDERAL_TAX_BRACKETS,
  CAPITAL_GAINS_BRACKETS,
  NIIT_RATE,
  NIIT_THRESHOLDS,
  FICA,
  CHILD_TAX_CREDIT,
  getStandardDeduction,
  calculateTaxableSSBenefits,
} from '@/data/tax-brackets';
import type { FilingStatus, TaxBracket } from '@/data/tax-brackets';

// ---------------------------------------------------------------------------
// Inflation indexing
//
// The tables in src/data are TABLE_YEAR tables (today's dollars). Callers pass
// a cumulative price-level factor (`priceLevel`, 1.0 = today): nominal income
// is deflated by priceLevel, taxed against the tables, and the resulting tax
// re-inflated to nominal. Exceptions fixed in NOMINAL dollars by law (applied
// against nominal income, no indexing): SS-benefit taxation thresholds, NIIT
// thresholds, the Additional Medicare Tax threshold, and the child tax credit's
// phase-out and refundable-earnings thresholds.
// ---------------------------------------------------------------------------

function roundToCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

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

/** Net earnings subject to payroll tax: 92.35% of self-employment income. */
function getPayrollEarnings(wages: number, isSelfEmployment: boolean): number {
  return Math.max(wages, 0) * (isSelfEmployment ? 0.9235 : 1);
}

/** One worker's Social Security + Medicare tax; self-employed pay both halves. */
function getWorkerPayrollTax(
  wages: number,
  isSelfEmployment: boolean,
  priceLevel: number,
): number {
  const earnings = getPayrollEarnings(wages, isSelfEmployment);
  // SS wage base is inflation-indexed
  const wageBase = FICA.socialSecurityWageCap * priceLevel;
  const employeeShare =
    Math.min(earnings, wageBase) * FICA.socialSecurityRate + earnings * FICA.medicareRate;
  return isSelfEmployment ? employeeShare * 2 : employeeShare;
}

export function calculateFICA(
  wages: number,
  spouseWages: number,
  filingStatus: FilingStatus,
  priceLevel: number,
  wagesAreSelfEmployment = false,
  spouseWagesAreSelfEmployment = false,
): number {
  let fica =
    getWorkerPayrollTax(wages, wagesAreSelfEmployment, priceLevel) +
    getWorkerPayrollTax(spouseWages, spouseWagesAreSelfEmployment, priceLevel);

  // Additional Medicare Tax: on COMBINED wages above the filing-status
  // threshold, which is fixed in nominal dollars by law (not indexed).
  const medicareEarnings =
    getPayrollEarnings(wages, wagesAreSelfEmployment) +
    getPayrollEarnings(spouseWages, spouseWagesAreSelfEmployment);
  const additionalThreshold = FICA.additionalMedicareThreshold[filingStatus];
  if (medicareEarnings > additionalThreshold) {
    fica += (medicareEarnings - additionalThreshold) * FICA.additionalMedicareRate;
  }

  return roundToCents(fica);
}

// ---------------------------------------------------------------------------
// Child Tax Credit
//
// The credit first offsets income tax. What is left is refunded up to a limit
// that depends on earned income, so retirees without wages get no refund. The
// alternative refund formula for three or more children is not modeled.
// ---------------------------------------------------------------------------

function getChildTaxCredit(
  childrenUnder17: number,
  agi: number,
  filingStatus: FilingStatus,
  priceLevel: number,
): number {
  if (childrenUnder17 <= 0) return 0;
  const excess = Math.max(agi - CHILD_TAX_CREDIT.phaseoutThreshold[filingStatus], 0);
  const phaseout = Math.ceil(excess / 1000) * 50;
  return Math.max(childrenUnder17 * CHILD_TAX_CREDIT.perChild * priceLevel - phaseout, 0);
}

/** The part of the credit left after income tax that is paid out as a refund. */
function getChildTaxCreditRefund(
  unusedCredit: number,
  childrenUnder17: number,
  earnedIncome: number,
  priceLevel: number,
): number {
  if (unusedCredit <= 0) return 0;
  return Math.min(
    unusedCredit,
    childrenUnder17 * CHILD_TAX_CREDIT.refundablePerChild * priceLevel,
    Math.max(earnedIncome - CHILD_TAX_CREDIT.refundableEarningsThreshold, 0) *
      CHILD_TAX_CREDIT.refundableRate,
  );
}

// ---------------------------------------------------------------------------
// Main Tax Calculation
// ---------------------------------------------------------------------------

export interface TaxBreakdown {
  /** Income tax on ordinary income, after the child tax credit. Negative when part of it is refunded. */
  federal: number;
  state: number;
  fica: number;
  /** Tax on long-term gains and qualified dividends, after any leftover child tax credit. */
  capitalGains: number;
  niit: number;
  total: number;
  effectiveRate: number;
  marginalRate: number;
  // Income composition (for display purposes)
  ordinaryIncome: number;
  taxableSocialSecurity: number;
  longTermCapitalGains: number;
  /** MAGI for the ACA premium subsidy: AGI plus untaxed Social Security. */
  acaMagi: number;
  /** MAGI for Medicare IRMAA: AGI (tax-exempt interest is not modeled). */
  irmaaMagi: number;
}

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
   * Pensions and inherited retirement account distributions. Ordinary income,
   * exempt from FICA, taxed by the state at the retirement rate.
   */
  otherOrdinaryIncome: number;
  /**
   * Ordinary income that is neither wages nor retirement income: early Roth
   * earnings, taxable inheritances. Taxed by the state at the regular rate.
   */
  nonRetirementOrdinaryIncome?: number;
  /** Traditional (pre-tax) account withdrawals, taxed as ordinary income. */
  traditionalWithdrawal: number;
  /** Total Social Security benefits (taxable portion is computed here). */
  socialSecurity: number;
  /** Realized long-term capital gains. */
  ltcg: number;
  /** Taxable interest and non-qualified dividends: ordinary income, subject to NIIT. */
  interestIncome?: number;
  /** Qualified dividends: taxed at the long-term gains rates, subject to NIIT. */
  qualifiedDividends?: number;
  /** Children under 17 at year end, for the child tax credit. */
  childrenUnder17?: number;
  /**
   * Pre-tax contributions (traditional 401k + HSA) for the year. They reduce
   * the income tax base up to total wages; FICA still applies to gross wages.
   */
  preTaxContributions: number;
  filingStatus: FilingStatus;
  /** State rate on wages, interest, dividends, gains and other non-retirement income. */
  stateEffectiveRate: number;
  /** State rate on retirement income; defaults to stateEffectiveRate. */
  stateRetirementRate?: number;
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
    nonRetirementOrdinaryIncome = 0,
    traditionalWithdrawal,
    socialSecurity,
    ltcg,
    interestIncome = 0,
    qualifiedDividends = 0,
    childrenUnder17 = 0,
    preTaxContributions,
    filingStatus,
    stateEffectiveRate,
    stateRetirementRate = stateEffectiveRate,
    age,
    spouseAge,
    priceLevel,
  } = input;

  // 1. Income composition. Pre-tax contributions can only shelter earned
  //    income. Self-employed workers deduct the employer-equivalent half of
  //    their payroll tax (excluding the Additional Medicare Tax).
  const deductibleContributions = Math.min(preTaxContributions, wages + spouseWages);
  const selfEmploymentDeduction =
    (wagesAreSelfEmployment ? getWorkerPayrollTax(wages, true, priceLevel) / 2 : 0) +
    (spouseWagesAreSelfEmployment ? getWorkerPayrollTax(spouseWages, true, priceLevel) / 2 : 0);

  const retirementIncome = otherOrdinaryIncome + traditionalWithdrawal;
  const earnedIncome =
    wages + spouseWages - deductibleContributions - selfEmploymentDeduction;
  const nonRetirementIncome = earnedIncome + interestIncome + nonRetirementOrdinaryIncome;
  const preferentialIncome = ltcg + qualifiedDividends;

  // Social Security taxation: thresholds are fixed in nominal dollars by law,
  // so the taxable portion is computed on NOMINAL income (no indexing).
  const taxableSocialSecurity = calculateTaxableSSBenefits(
    socialSecurity,
    retirementIncome + nonRetirementIncome + preferentialIncome,
    filingStatus,
  );
  const ordinaryIncome = retirementIncome + nonRetirementIncome + taxableSocialSecurity;
  const agi = ordinaryIncome + preferentialIncome;

  // 2. Federal income tax on ordinary income after the standard deduction
  //    (incl. 65+ amounts), in today's dollars against the indexed tables
  const brackets = FEDERAL_TAX_BRACKETS[filingStatus];
  const realOrdinaryIncome = ordinaryIncome / priceLevel;
  const standardDeduction = getStandardDeduction(filingStatus, age, spouseAge);
  const ordinaryTaxableIncome = Math.max(realOrdinaryIncome - standardDeduction, 0);
  const federalIncomeTax = calculateMarginalTax(ordinaryTaxableIncome, brackets) * priceLevel;

  // 3. Gains and qualified dividends stack on top of ordinary taxable income.
  //    Standard deduction not used up by ordinary income offsets them first.
  const unusedDeduction = Math.max(standardDeduction - realOrdinaryIncome, 0);
  const capitalGainsTax =
    calculateCapitalGainsTax(
      ordinaryTaxableIncome,
      preferentialIncome / priceLevel - unusedDeduction,
      filingStatus,
    ) * priceLevel;

  // 4. The child tax credit offsets both parts of the income tax, then is partly refunded
  const childTaxCredit = getChildTaxCredit(childrenUnder17, agi, filingStatus, priceLevel);
  const childTaxCreditRefund = getChildTaxCreditRefund(
    childTaxCredit - federalIncomeTax - capitalGainsTax,
    childrenUnder17,
    earnedIncome,
    priceLevel,
  );
  const federal = Math.max(federalIncomeTax - childTaxCredit, 0) - childTaxCreditRefund;
  const capitalGains = Math.max(
    capitalGainsTax - Math.max(childTaxCredit - federalIncomeTax, 0),
    0,
  );

  // 5. NIIT on investment income (nominal thresholds against nominal income)
  const niit = calculateNIIT(agi, preferentialIncome + interestIncome, filingStatus);

  // 6. FICA on wages, per worker (not on investment income or retirement withdrawals)
  const fica = calculateFICA(
    wages,
    spouseWages,
    filingStatus,
    priceLevel,
    wagesAreSelfEmployment,
    spouseWagesAreSelfEmployment,
  );

  // 7. State tax: flat effective rates, one for retirement income and one for
  //    the rest. Social Security is excluded: most states never tax it and the
  //    others exempt it at moderate incomes.
  const state =
    (nonRetirementIncome + preferentialIncome) * stateEffectiveRate +
    retirementIncome * stateRetirementRate;

  const total = federal + capitalGains + niit + fica + state;

  // Bracket the last dollar of ordinary income falls in
  let marginalRate = 0;
  for (const bracket of brackets) {
    if (ordinaryTaxableIncome > bracket.min) marginalRate = bracket.rate;
  }

  return {
    federal: roundToCents(federal),
    state: roundToCents(state),
    fica,
    capitalGains: roundToCents(capitalGains),
    niit: roundToCents(niit),
    total: roundToCents(total),
    effectiveRate: agi > 0 ? Math.round((total / agi) * 10000) / 10000 : 0,
    marginalRate,
    ordinaryIncome: Math.round(ordinaryIncome),
    taxableSocialSecurity: Math.round(taxableSocialSecurity),
    longTermCapitalGains: Math.round(ltcg),
    acaMagi: agi + socialSecurity - taxableSocialSecurity,
    irmaaMagi: agi,
  };
}
