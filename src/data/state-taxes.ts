// ============================================================================
// Approximate Effective State Income Tax Rates (2025)
//
// Rough planning approximations ONLY — each rate is a flat approximation of
// the state's effective income tax at a middle/upper-middle income, ignoring
// brackets, deductions, credits, local income taxes, and retirement-income
// exclusions. Selecting a state in the UI seeds stateEffectiveTaxRate with
// this default; the user can override it. This is not tax advice.
//
// src/data/ is the single source of truth for these tables. They are consumed
// by src/engine and src/components — do not redefine these values elsewhere.
// ============================================================================

// Decimal fractions (0.06 = 6%), keyed by two-letter state code.
// No-income-tax states are 0 (NH: interest/dividends tax repealed for 2025;
// WA: no wage income tax — capital-gains excise not modeled).
export const STATE_TAX_RATES: Record<string, number> = {
  AL: 0.04,
  AK: 0,
  AZ: 0.025, // flat
  AR: 0.039,
  CA: 0.06,
  CO: 0.044, // flat
  CT: 0.05,
  DE: 0.05,
  DC: 0.06,
  FL: 0,
  GA: 0.0539, // flat
  HI: 0.065,
  ID: 0.057, // flat
  IL: 0.0495, // flat
  IN: 0.03, // flat (excludes county income taxes)
  IA: 0.038, // flat
  KS: 0.05,
  KY: 0.04, // flat
  LA: 0.03, // flat
  ME: 0.06,
  MD: 0.0475, // excludes county income taxes
  MA: 0.05, // flat
  MI: 0.0425, // flat
  MN: 0.06,
  MS: 0.044, // flat
  MO: 0.045,
  MT: 0.055,
  NE: 0.05,
  NV: 0,
  NH: 0,
  NJ: 0.055,
  NM: 0.045,
  NY: 0.055, // excludes NYC local income tax
  NC: 0.0425, // flat
  ND: 0.02,
  OH: 0.03,
  OK: 0.045,
  OR: 0.08,
  PA: 0.0307, // flat
  RI: 0.045,
  SC: 0.05,
  SD: 0,
  TN: 0,
  TX: 0,
  UT: 0.0455, // flat
  VT: 0.06,
  VA: 0.05,
  WA: 0,
  WV: 0.045,
  WI: 0.05,
  WY: 0,
};

// Full state name → two-letter code, for UIs whose state dropdown stores full
// names (e.g. PersonalTab's US_STATES list).
export const STATE_NAME_TO_CODE: Record<string, string> = {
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

/**
 * Get the approximate effective state income tax rate for a state, given
 * either a two-letter code ('CA') or a full state name ('California').
 * Returns 0 for unknown inputs.
 */
export function getStateTaxRate(code: string): number {
  const resolved = code in STATE_TAX_RATES ? code : STATE_NAME_TO_CODE[code];
  return resolved !== undefined ? STATE_TAX_RATES[resolved] : 0;
}
