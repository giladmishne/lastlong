import { LocationPreset } from '../engine/types';

export const LOCATION_PRESETS: LocationPreset[] = [
  {
    name: 'Bay Area (SF/Berkeley/Oakland)',
    region: 'HCOL',
    homeValue: 1900000,
    propertyTaxRate: 0.011,
    stateIncomeTaxRate: 0.093,
    foodMultiplier: 1.30,
    utilitiesAnnual: 5400,
    homeInsurance: 3000,
    transportMultiplier: 1.15,
  },
  {
    name: 'New York City Metro',
    region: 'HCOL',
    homeValue: 1600000,
    propertyTaxRate: 0.019,
    stateIncomeTaxRate: 0.088,
    foodMultiplier: 1.25,
    utilitiesAnnual: 5000,
    homeInsurance: 2800,
    transportMultiplier: 1.10,
  },
  {
    name: 'Seattle Metro',
    region: 'HCOL',
    homeValue: 1000000,
    propertyTaxRate: 0.010,
    stateIncomeTaxRate: 0.0,
    foodMultiplier: 1.15,
    utilitiesAnnual: 4200,
    homeInsurance: 2200,
    transportMultiplier: 1.05,
  },
  {
    name: 'Los Angeles Metro',
    region: 'HCOL',
    homeValue: 1150000,
    propertyTaxRate: 0.0075,
    stateIncomeTaxRate: 0.093,
    foodMultiplier: 1.20,
    utilitiesAnnual: 4000,
    homeInsurance: 2500,
    transportMultiplier: 1.10,
  },
  {
    name: 'Boston Metro',
    region: 'HCOL',
    homeValue: 900000,
    propertyTaxRate: 0.012,
    stateIncomeTaxRate: 0.05,
    foodMultiplier: 1.15,
    utilitiesAnnual: 4800,
    homeInsurance: 2400,
    transportMultiplier: 1.05,
  },
  {
    name: 'Austin, TX',
    region: 'MCOL',
    homeValue: 575000,
    propertyTaxRate: 0.018,
    stateIncomeTaxRate: 0.0,
    foodMultiplier: 1.05,
    utilitiesAnnual: 4200,
    homeInsurance: 2800,
    transportMultiplier: 1.0,
  },
  {
    name: 'Denver, CO',
    region: 'MCOL',
    homeValue: 630000,
    propertyTaxRate: 0.005,
    stateIncomeTaxRate: 0.044,
    foodMultiplier: 1.05,
    utilitiesAnnual: 3800,
    homeInsurance: 2200,
    transportMultiplier: 1.0,
  },
  {
    name: 'Portland, OR',
    region: 'MCOL',
    homeValue: 550000,
    propertyTaxRate: 0.010,
    stateIncomeTaxRate: 0.099,
    foodMultiplier: 1.10,
    utilitiesAnnual: 3600,
    homeInsurance: 1800,
    transportMultiplier: 1.0,
  },
  {
    name: 'Nashville, TN',
    region: 'MCOL',
    homeValue: 475000,
    propertyTaxRate: 0.007,
    stateIncomeTaxRate: 0.0,
    foodMultiplier: 1.0,
    utilitiesAnnual: 3600,
    homeInsurance: 2000,
    transportMultiplier: 0.95,
  },
  {
    name: 'Midwest Average',
    region: 'LCOL',
    homeValue: 350000,
    propertyTaxRate: 0.015,
    stateIncomeTaxRate: 0.045,
    foodMultiplier: 1.0,
    utilitiesAnnual: 3200,
    homeInsurance: 1600,
    transportMultiplier: 0.90,
  },
  {
    name: 'Southeast Average',
    region: 'LCOL',
    homeValue: 370000,
    propertyTaxRate: 0.009,
    stateIncomeTaxRate: 0.05,
    foodMultiplier: 0.95,
    utilitiesAnnual: 3400,
    homeInsurance: 2200,
    transportMultiplier: 0.90,
  },
  {
    name: 'Custom',
    region: 'Custom',
    homeValue: 500000,
    propertyTaxRate: 0.012,
    stateIncomeTaxRate: 0.05,
    foodMultiplier: 1.0,
    utilitiesAnnual: 3600,
    homeInsurance: 2000,
    transportMultiplier: 1.0,
  },
];

/**
 * Look up a location preset by name. Returns undefined if not found.
 */
export function getLocationPreset(name: string): LocationPreset | undefined {
  return LOCATION_PRESETS.find((p) => p.name === name);
}

/**
 * Return all presets for a given cost-of-living region (HCOL, MCOL, LCOL).
 */
export function getPresetsByRegion(region: string): LocationPreset[] {
  return LOCATION_PRESETS.filter((p) => p.region === region);
}
