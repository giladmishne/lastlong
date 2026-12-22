// ============================================================================
// Approximate Effective State Income Tax Rates (TABLE_YEAR)
//
// Planning approximations ONLY: each is one flat rate standing in for the
// state's brackets, standard deduction, exemptions and credits. Local income
// taxes are left out. Selecting a state in the UI seeds the plan's rates; the
// user can override them. This is not tax advice.
//
// Computed from the Tax Foundation's 2026 bracket tables plus rate changes
// enacted since then: AR 3.7%, CO graduated rates (Amendment 87, in force for
// 2027 but being challenged in court as of Dec 2026, per KPMG and Bond Buyer), GA 4.99% (a further 2027 cut depends on revenue), IN 2.9%,
// MS 3.75%, MT 5.4%, NC 3.49%, NE 3.99%, SC 1.99%/5.21%, UT 4.45%, WV 4.58% top.
//
// src/data/ is the single source of truth for these tables. They are consumed
// by src/engine and src/components — do not redefine these values elsewhere.
// ============================================================================

// Decimal fractions (0.06 = 6%), keyed by two-letter state code.

/** State tax as a share of wages, for a single filer earning $150,000. */
const STATE_TAX_RATES: Record<string, number> = {
  AL: 0.048,
  AK: 0,
  AZ: 0.024,
  AR: 0.036,
  CA: 0.065,
  CO: 0.037,
  CT: 0.052,
  DE: 0.057,
  DC: 0.065,
  FL: 0,
  GA: 0.046,
  HI: 0.066,
  ID: 0.046,
  IL: 0.049,
  IN: 0.029,
  IA: 0.034,
  KS: 0.05,
  KY: 0.034,
  LA: 0.027,
  ME: 0.062,
  MD: 0.046,
  MA: 0.049,
  MI: 0.041,
  MN: 0.06,
  MS: 0.033,
  MO: 0.041,
  MT: 0.046,
  NE: 0.035,
  NV: 0,
  NH: 0,
  NJ: 0.049,
  NM: 0.04,
  NY: 0.052,
  NC: 0.032,
  ND: 0.011,
  OH: 0.022,
  OK: 0.041,
  OR: 0.084,
  PA: 0.031,
  RI: 0.037,
  SC: 0.046,
  SD: 0,
  TN: 0,
  TX: 0,
  UT: 0.044,
  VT: 0.051,
  VA: 0.052,
  WA: 0, // capital gains excise not modeled
  WV: 0.04,
  WI: 0.049,
  WY: 0,
};

/**
 * State tax as a share of 401(k)/IRA distributions and private pensions, for
 * $70,000 a year at age 67+ after the state's retirement-income exclusions
 * (average of a single filer and a married couple). Social Security is excluded.
 * IL, IA, MS and PA exempt this income; CT, GA, MI and NJ do at this amount.
 * Below the ages in STATE_RETIREMENT_AGE_RULES a higher rate applies.
 */
const STATE_RETIREMENT_TAX_RATES: Record<string, number> = {
  AL: 0.032,
  AK: 0,
  AZ: 0.021,
  AR: 0.029,
  CA: 0.019,
  CO: 0.008,
  CT: 0,
  DE: 0.029,
  DC: 0.037,
  FL: 0,
  GA: 0,
  HI: 0.045,
  ID: 0.029,
  IL: 0,
  IN: 0.028,
  IA: 0,
  KS: 0.038,
  KY: 0.01,
  LA: 0.014,
  ME: 0.014,
  MD: 0.024,
  MA: 0.045,
  MI: 0,
  MN: 0.038,
  MS: 0,
  MO: 0.028,
  MT: 0.025,
  NE: 0.025,
  NV: 0,
  NH: 0,
  NJ: 0,
  NM: 0.024,
  NY: 0.019,
  NC: 0.025,
  ND: 0.001,
  OH: 0.016,
  OK: 0.024,
  OR: 0.07,
  PA: 0,
  RI: 0.001,
  SC: 0.012,
  SD: 0,
  TN: 0,
  TX: 0,
  UT: 0.032,
  VT: 0.025,
  VA: 0.032,
  WA: 0,
  WV: 0.025,
  WI: 0.011,
  WY: 0,
};

/**
 * States whose retirement-income exclusion starts at a certain age (59½ is
 * entered as 60), with the rate on the same $70,000 before then. States not
 * listed have no age condition (CT, IL, KY and OK exclude income at any age) or
 * one that moves the rate by 0.1 point or less (IN, VT).
 */
const STATE_RETIREMENT_AGE_RULES: Record<string, { fromAge: number; rateBefore: number }> = {
  AL: { fromAge: 65, rateBefore: 0.045 },
  AR: { fromAge: 60, rateBefore: 0.033 },
  CA: { fromAge: 65, rateBefore: 0.023 },
  CO: { fromAge: 55, rateBefore: 0.026 },
  DE: { fromAge: 60, rateBefore: 0.042 },
  GA: { fromAge: 62, rateBefore: 0.037 },
  IA: { fromAge: 55, rateBefore: 0.024 },
  LA: { fromAge: 65, rateBefore: 0.022 },
  ME: { fromAge: 55, rateBefore: 0.043 },
  MD: { fromAge: 65, rateBefore: 0.04 },
  MI: { fromAge: 60, rateBefore: 0.037 },
  MS: { fromAge: 60, rateBefore: 0.026 },
  MT: { fromAge: 65, rateBefore: 0.031 },
  NJ: { fromAge: 62, rateBefore: 0.026 },
  NY: { fromAge: 60, rateBefore: 0.041 },
  // PA taxes early distributions only above the owner's own contributions,
  // which it already taxed: half of the 3.07% rate is assumed
  PA: { fromAge: 60, rateBefore: 0.015 },
  RI: { fromAge: 67, rateBefore: 0.024 },
  SC: { fromAge: 65, rateBefore: 0.021 },
  VA: { fromAge: 65, rateBefore: 0.042 },
  WV: { fromAge: 65, rateBefore: 0.032 },
  WI: { fromAge: 67, rateBefore: 0.034 },
};

/**
 * States that exclude retirement income at any age, with the rate on investment
 * income, which they do tax. IL, KY and PA have flat rates; CT and OK are for
 * $70,000 a year, like the rates above. PA's rate before 60 is reduced for
 * retirement contributions, so it does not apply to investments either.
 */
const STATE_INVESTMENT_TAX_RATES: Record<string, number> = {
  CT: 0.039,
  IL: 0.049,
  KY: 0.034,
  OK: 0.033,
  PA: 0.031,
};

// Full state name → two-letter code, for UIs whose state dropdown stores full
// names (e.g. PersonalTab's US_STATES list).
const STATE_NAME_TO_CODE: Record<string, string> = {
  Alabama: 'AL',
  Alaska: 'AK',
  Arizona: 'AZ',
  Arkansas: 'AR',
  California: 'CA',
  Colorado: 'CO',
  Connecticut: 'CT',
  Delaware: 'DE',
  'District of Columbia': 'DC',
  Florida: 'FL',
  Georgia: 'GA',
  Hawaii: 'HI',
  Idaho: 'ID',
  Illinois: 'IL',
  Indiana: 'IN',
  Iowa: 'IA',
  Kansas: 'KS',
  Kentucky: 'KY',
  Louisiana: 'LA',
  Maine: 'ME',
  Maryland: 'MD',
  Massachusetts: 'MA',
  Michigan: 'MI',
  Minnesota: 'MN',
  Mississippi: 'MS',
  Missouri: 'MO',
  Montana: 'MT',
  Nebraska: 'NE',
  Nevada: 'NV',
  'New Hampshire': 'NH',
  'New Jersey': 'NJ',
  'New Mexico': 'NM',
  'New York': 'NY',
  'North Carolina': 'NC',
  'North Dakota': 'ND',
  Ohio: 'OH',
  Oklahoma: 'OK',
  Oregon: 'OR',
  Pennsylvania: 'PA',
  'Rhode Island': 'RI',
  'South Carolina': 'SC',
  'South Dakota': 'SD',
  Tennessee: 'TN',
  Texas: 'TX',
  Utah: 'UT',
  Vermont: 'VT',
  Virginia: 'VA',
  Washington: 'WA',
  'West Virginia': 'WV',
  Wisconsin: 'WI',
  Wyoming: 'WY',
};

/** Resolve a two-letter code ('CA') or full state name ('California') to its code. */
export function getStateCode(state: string): string | undefined {
  return state in STATE_TAX_RATES ? state : STATE_NAME_TO_CODE[state];
}

/**
 * Approximate effective state income tax rate on wages and other
 * non-retirement income. Returns 0 for unknown states.
 */
export function getStateTaxRate(state: string): number {
  return STATE_TAX_RATES[getStateCode(state) ?? ''] ?? 0;
}

/**
 * Approximate effective state income tax rate on retirement account
 * distributions and pensions at the recipient's age. Returns 0 for unknown states.
 */
export function getStateRetirementTaxRate(state: string, age = 67): number {
  const code = getStateCode(state) ?? '';
  const ageRule = STATE_RETIREMENT_AGE_RULES[code];
  if (ageRule && age < ageRule.fromAge) return ageRule.rateBefore;
  return STATE_RETIREMENT_TAX_RATES[code] ?? 0;
}

/**
 * Approximate effective state income tax rate on a retiree's interest, dividends
 * and gains: the rate at a moderate income, without the exclusions that apply
 * only to retirement income. Returns 0 for unknown states.
 */
export function getStateInvestmentTaxRate(state: string): number {
  const code = getStateCode(state) ?? '';
  return (
    STATE_INVESTMENT_TAX_RATES[code] ??
    STATE_RETIREMENT_AGE_RULES[code]?.rateBefore ??
    STATE_RETIREMENT_TAX_RATES[code] ??
    0
  );
}
