// ============================================================================
// Cost-of-Living Tier Presets (LCOL / MCOL / HCOL / UHCOL)
//
// src/data/ is the single source of truth for these tables. They are consumed
// by src/engine and src/components — do not redefine these values elsewhere.
//
// Presets deliberately carry no stateIncomeTaxRate: the state income tax rate
// is set separately from the state dropdown via src/data/state-taxes.ts.
// ============================================================================

import type { LocationPreset } from '../engine/types';

export type LocationTierPreset = Omit<LocationPreset, 'stateIncomeTaxRate'>;

export interface ColTier {
  key: string;
  label: string;
  description: string;
  preset: LocationTierPreset;
}

export const COL_TIERS: ColTier[] = [
  {
    key: 'lcol', label: 'LCOL',
    description: 'Low Cost of Living: Detroit, rural Midwest & Southeast, smaller metros',
    preset: {
      name: 'LCOL', region: 'LCOL', homeValue: 360000, propertyTaxRate: 0.012,
      foodMultiplier: 0.98, utilitiesAnnual: 3300,
      homeInsurance: 1900, transportMultiplier: 0.90,
    },
  },
  {
    key: 'mcol', label: 'MCOL',
    description: 'Moderate Cost of Living: Austin, Denver, Nashville, Dallas, Houston, Atlanta, Phoenix, Minneapolis–St. Paul, Portland',
    preset: {
      name: 'MCOL', region: 'MCOL', homeValue: 558000, propertyTaxRate: 0.010,
      foodMultiplier: 1.05, utilitiesAnnual: 3850,
      homeInsurance: 2200, transportMultiplier: 0.99,
    },
  },
  {
    key: 'hcol', label: 'HCOL',
    description: 'High Cost of Living: Seattle, LA, Boston, Chicago, DC, Miami, Philadelphia, San Diego',
    preset: {
      name: 'HCOL', region: 'HCOL', homeValue: 1000000, propertyTaxRate: 0.010,
      foodMultiplier: 1.17, utilitiesAnnual: 4300,
      homeInsurance: 2400, transportMultiplier: 1.07,
    },
  },
  {
    key: 'uhcol', label: 'UHCOL',
    description: 'Ultra High Cost of Living: San Francisco / Bay Area, New York City',
    preset: {
      name: 'UHCOL', region: 'UHCOL', homeValue: 1750000, propertyTaxRate: 0.015,
      foodMultiplier: 1.28, utilitiesAnnual: 5200,
      homeInsurance: 2900, transportMultiplier: 1.13,
    },
  },
];
