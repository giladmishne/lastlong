'use client';

import { useState } from 'react';
import { usePlanStore } from '../../store/plan-store';
import type { LocationPreset } from '../../engine/types';
import { User, Heart, MapPin, Clock } from 'lucide-react';

const COL_TIERS: { key: string; label: string; description: string; preset: LocationPreset }[] = [
  {
    key: 'lcol', label: 'LCOL',
    description: 'Low Cost of Living: Detroit, rural Midwest & Southeast, smaller metros',
    preset: {
      name: 'LCOL', region: 'LCOL', homeValue: 360000, propertyTaxRate: 0.012,
      stateIncomeTaxRate: 0, foodMultiplier: 0.98, utilitiesAnnual: 3300,
      homeInsurance: 1900, transportMultiplier: 0.90,
    },
  },
  {
    key: 'mcol', label: 'MCOL',
    description: 'Moderate Cost of Living: Austin, Denver, Nashville, Dallas, Houston, Atlanta, Phoenix, Minneapolis\u2013St. Paul, Portland',
    preset: {
      name: 'MCOL', region: 'MCOL', homeValue: 558000, propertyTaxRate: 0.010,
      stateIncomeTaxRate: 0, foodMultiplier: 1.05, utilitiesAnnual: 3850,
      homeInsurance: 2200, transportMultiplier: 0.99,
    },
  },
  {
    key: 'hcol', label: 'HCOL',
    description: 'High Cost of Living: Seattle, LA, Boston, Chicago, DC, Miami, Philadelphia, San Diego',
    preset: {
      name: 'HCOL', region: 'HCOL', homeValue: 1000000, propertyTaxRate: 0.010,
      stateIncomeTaxRate: 0, foodMultiplier: 1.17, utilitiesAnnual: 4300,
      homeInsurance: 2400, transportMultiplier: 1.07,
    },
  },
  {
    key: 'uhcol', label: 'UHCOL',
    description: 'Ultra High Cost of Living: San Francisco / Bay Area, New York City',
    preset: {
      name: 'UHCOL', region: 'UHCOL', homeValue: 1750000, propertyTaxRate: 0.015,
      stateIncomeTaxRate: 0, foodMultiplier: 1.28, utilitiesAnnual: 5200,
      homeInsurance: 2900, transportMultiplier: 1.13,
    },
  },
];

const US_STATES = [
  'Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut',
  'Delaware','District of Columbia','Florida','Georgia','Hawaii','Idaho','Illinois',
  'Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts',
  'Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada',
  'New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota',
  'Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina',
  'South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington',
  'West Virginia','Wisconsin','Wyoming',
];

const FILING_STATUS_OPTIONS: { value: 'single' | 'married' | 'headOfHousehold'; label: string }[] = [
  { value: 'single', label: 'Single' },
  { value: 'married', label: 'Married Filing Jointly' },
  { value: 'headOfHousehold', label: 'Head of Household' },
];

const LIFE_EXPECTANCY_TABLE: Record<number, number> = {
  25: 82, 30: 82, 35: 83, 40: 84, 45: 84, 50: 84, 55: 84, 60: 84, 65: 85, 70: 86, 75: 87, 80: 89,
};

function lookupLifeExpectancy(age: number): number {
  const keys = Object.keys(LIFE_EXPECTANCY_TABLE).map(Number).sort((a, b) => a - b);
  for (let i = keys.length - 1; i >= 0; i--) {
    if (age >= keys[i]) return LIFE_EXPECTANCY_TABLE[keys[i]];
  }
  return 85;
}

interface QuickPreset {
  label: string;
  description: string;
  values: {
    age: number;
    spouseAge: number | null;
    filingStatus: 'single' | 'married' | 'headOfHousehold';
    lifeExpectancy: number;
    spouseLifeExpectancy: number | null;
  };
}

const QUICK_PRESETS: QuickPreset[] = [
  {
    label: '🧑‍💻 Young Professional',
    description: '28, single, starting FIRE journey',
    values: { age: 28, spouseAge: null, filingStatus: 'single', lifeExpectancy: 85, spouseLifeExpectancy: null },
  },
  {
    label: '👫 DINK Couple',
    description: '35/33, married, dual income',
    values: { age: 35, spouseAge: 33, filingStatus: 'married', lifeExpectancy: 85, spouseLifeExpectancy: 87 },
  },
  {
    label: '👨‍👩‍👧‍👦 Mid-Career Family',
    description: '42/40, married, growing family',
    values: { age: 42, spouseAge: 40, filingStatus: 'married', lifeExpectancy: 84, spouseLifeExpectancy: 87 },
  },
  {
    label: '🏃 Late Starter',
    description: '50, single, catching up',
    values: { age: 50, spouseAge: null, filingStatus: 'single', lifeExpectancy: 84, spouseLifeExpectancy: null },
  },
  {
    label: '🏖️ Near Retirement',
    description: '58/56, married, final stretch',
    values: { age: 58, spouseAge: 56, filingStatus: 'married', lifeExpectancy: 85, spouseLifeExpectancy: 88 },
  },
];

export default function PersonalTab() {
  const personal = usePlanStore((s) => s.plan.personal);
  const updatePersonal = usePlanStore((s) => s.updatePersonal);
  const applyLocationPreset = usePlanStore((s) => s.applyLocationPreset);

  const [hasSpouse, setHasSpouse] = useState(personal.spouseAge !== null);
  const [activeCol, setActiveCol] = useState<string | null>(null);

  function handleHasSpouseToggle(checked: boolean) {
    setHasSpouse(checked);
    if (!checked) {
      updatePersonal({
        spouseAge: null,
        spouseLifeExpectancy: null,
        filingStatus: personal.filingStatus === 'married' ? 'single' : personal.filingStatus,
      });
    } else {
      updatePersonal({
        spouseAge: personal.age - 2,
        spouseLifeExpectancy: lookupLifeExpectancy(personal.age - 2),
        filingStatus: 'married',
      });
    }
  }

  function handleAgeChange(raw: number) {
    updatePersonal({ age: raw, lifeExpectancy: lookupLifeExpectancy(raw) });
  }

  function handleAgeBlur() {
    const age = Math.max(18, Math.min(100, personal.age));
    if (age !== personal.age) {
      updatePersonal({ age, lifeExpectancy: lookupLifeExpectancy(age) });
    }
  }

  function applyPreset(preset: QuickPreset) {
    const v = preset.values;
    setHasSpouse(v.spouseAge !== null);
    updatePersonal({
      age: v.age,
      spouseAge: v.spouseAge,
      filingStatus: v.filingStatus,
      lifeExpectancy: v.lifeExpectancy,
      spouseLifeExpectancy: v.spouseLifeExpectancy,
    });
  }

  return (
    <div className="space-y-6">
      {/* Quick Presets */}
      <div className="bg-gray-50 rounded-xl p-4">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">Quick Start Presets</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className="text-left p-3 bg-white rounded-lg border border-gray-200 hover:border-blue-400 hover:shadow-sm transition-all"
            >
              <div className="text-sm font-medium text-gray-900">{preset.label}</div>
              <div className="text-xs text-gray-500 mt-0.5">{preset.description}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Personal Details */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <User className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Your Details</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* Age */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Your Age</label>
            <input
              type="number"
              min={18}
              max={100}
              value={personal.age}
              onChange={(e) => handleAgeChange(Number(e.target.value))}
              onBlur={handleAgeBlur}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
            <p className="text-xs text-gray-500 mt-1">Used as the starting point for projections</p>
          </div>

          {/* Filing Status */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Filing Status</label>
            <select
              value={personal.filingStatus}
              onChange={(e) =>
                updatePersonal({ filingStatus: e.target.value as PersonalInfo['filingStatus'] })
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
            >
              {FILING_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">Affects tax bracket calculations</p>
          </div>

          {/* State of Residence */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <MapPin className="inline w-3.5 h-3.5 mr-1" />
              State of Residence
            </label>
            <select
              value={personal.stateOfResidence}
              onChange={(e) => updatePersonal({ stateOfResidence: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
            >
              {US_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">Determines state tax treatment</p>
          </div>

          {/* State Effective Tax Rate */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">State Effective Tax Rate</label>
            <div className="relative">
              <input
                type="number"
                min={0}
                max={15}
                step={0.1}
                value={parseFloat((personal.stateEffectiveTaxRate * 100).toFixed(1))}
                onChange={(e) => {
                  updatePersonal({ stateEffectiveTaxRate: Number(e.target.value) / 100 });
                }}
                onBlur={(e) => {
                  const v = Math.max(0, Math.min(15, Number(e.target.value)));
                  updatePersonal({ stateEffectiveTaxRate: v / 100 });
                }}
                className="w-full px-3 py-2 pr-8 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
            </div>
            <p className="text-xs text-gray-500 mt-1">Override auto-detected rate if needed</p>
          </div>

          {/* Life Expectancy */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              <Clock className="inline w-3.5 h-3.5 mr-1" />
              Life Expectancy
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={personal.age + 1}
                max={120}
                value={personal.lifeExpectancy}
                onChange={(e) => {
                  updatePersonal({ lifeExpectancy: Number(e.target.value) });
                }}
                onBlur={(e) => {
                  const v = Math.max(personal.age + 1, Math.min(120, Number(e.target.value)));
                  updatePersonal({ lifeExpectancy: v });
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  updatePersonal({ lifeExpectancy: lookupLifeExpectancy(personal.age) })
                }
                className="px-3 py-2 text-xs bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 whitespace-nowrap transition-colors"
              >
                Auto-fill
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Actuarial estimate: {lookupLifeExpectancy(personal.age)} for age {personal.age}
            </p>
          </div>
        </div>

        {/* Cost of Living */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <label className="block text-sm font-medium text-gray-700 mb-2">Cost of Living</label>
          <div className="grid grid-cols-4 gap-2 max-w-md">
            {COL_TIERS.map((tier) => (
              <button
                key={tier.key}
                type="button"
                onClick={() => {
                  setActiveCol(tier.key);
                  const savedState = personal.stateOfResidence;
                  const savedTax = personal.stateEffectiveTaxRate;
                  applyLocationPreset(tier.preset);
                  updatePersonal({ stateOfResidence: savedState, stateEffectiveTaxRate: savedTax });
                }}
                className={`py-1.5 px-2 rounded-md text-center text-xs font-semibold transition-all ${
                  activeCol === tier.key
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {tier.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-400 mt-1.5">
            {activeCol
              ? COL_TIERS.find((t) => t.key === activeCol)?.description
              : 'Adjusts home value, expenses & housing costs to match your area'}
          </p>
        </div>
      </div>

      {/* Spouse Section */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <Heart className="w-5 h-5 text-blue-600" />
            <h3 className="text-lg font-semibold text-gray-900">Spouse / Partner</h3>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={hasSpouse}
              onChange={(e) => handleHasSpouseToggle(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 rounded-full peer peer-checked:bg-blue-600 peer-focus:ring-2 peer-focus:ring-blue-300 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
            <span className="ml-2 text-sm text-gray-600">{hasSpouse ? 'Yes' : 'No'}</span>
          </label>
        </div>

        {hasSpouse && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Spouse Age</label>
              <input
                type="number"
                min={18}
                max={100}
                value={personal.spouseAge ?? ''}
                onChange={(e) => {
                  const age = Number(e.target.value);
                  updatePersonal({
                    spouseAge: age,
                    spouseLifeExpectancy: lookupLifeExpectancy(age),
                  });
                }}
                onBlur={(e) => {
                  const age = Math.max(18, Math.min(100, Number(e.target.value)));
                  updatePersonal({
                    spouseAge: age,
                    spouseLifeExpectancy: lookupLifeExpectancy(age),
                  });
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Spouse Life Expectancy</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={(personal.spouseAge ?? 18) + 1}
                  max={120}
                  value={personal.spouseLifeExpectancy ?? ''}
                  onChange={(e) => {
                    updatePersonal({ spouseLifeExpectancy: Number(e.target.value) });
                  }}
                  onBlur={(e) => {
                    const minLE = (personal.spouseAge ?? 18) + 1;
                    const v = Math.max(minLE, Math.min(120, Number(e.target.value)));
                    updatePersonal({ spouseLifeExpectancy: v });
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (personal.spouseAge !== null) {
                      updatePersonal({
                        spouseLifeExpectancy: lookupLifeExpectancy(personal.spouseAge),
                      });
                    }
                  }}
                  className="px-3 py-2 text-xs bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 whitespace-nowrap transition-colors"
                >
                  Auto-fill
                </button>
              </div>
              {personal.spouseAge !== null && (
                <p className="text-xs text-gray-500 mt-1">
                  Actuarial estimate: {lookupLifeExpectancy(personal.spouseAge)} for age{' '}
                  {personal.spouseAge}
                </p>
              )}
            </div>
          </div>
        )}

        {!hasSpouse && (
          <p className="text-sm text-gray-500">
            Toggle on to include a spouse or partner in your FIRE plan.
          </p>
        )}
      </div>
    </div>
  );
}

// Re-export the type so the import in the file is valid even without explicit import
type PersonalInfo = { filingStatus: 'single' | 'married' | 'headOfHousehold' };
