'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { usePlanStore, generateId } from '../../store/plan-store';
import type { Child, PersonalInfo } from '../../engine/types';
import { COL_TIERS } from '../../data/location-presets';
import { getStateTaxRate } from '../../data/state-taxes';
import { lookupPlanningLifeExpectancy } from '../../data/mortality-tables';
import { User, Heart, MapPin, Clock } from 'lucide-react';
import { IntegerInput, PercentInput, SelectInput, Toggle } from './fields';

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

const FILING_STATUS_OPTIONS: { value: PersonalInfo['filingStatus']; label: string }[] = [
  { value: 'single', label: 'Single' },
  { value: 'married', label: 'Married Filing Jointly' },
  { value: 'headOfHousehold', label: 'Head of Household' },
];

interface QuickPreset {
  label: string;
  description: string;
  age: number;
  spouseAge: number | null;
  spouseEarnedIncome: number;
  childAges: number[];
}

const QUICK_PRESETS: QuickPreset[] = [
  {
    label: '🧑‍💻 Young Professional',
    description: '28, single, starting FIRE journey',
    age: 28, spouseAge: null, spouseEarnedIncome: 0, childAges: [],
  },
  {
    label: '👫 DINK Couple',
    description: '35/33, married, spouse earns $120k, no kids',
    age: 35, spouseAge: 33, spouseEarnedIncome: 120_000, childAges: [],
  },
  {
    label: '👨‍👩‍👧‍👦 Mid-Career Family',
    description: '42/40, married, one income, kids aged 8 and 5',
    age: 42, spouseAge: 40, spouseEarnedIncome: 0, childAges: [8, 5],
  },
  {
    label: '🏃 Late Starter',
    description: '50, single, catching up',
    age: 50, spouseAge: null, spouseEarnedIncome: 0, childAges: [],
  },
  {
    label: '🏖️ Near Retirement',
    description: '58/56, married, one income, final stretch',
    age: 58, spouseAge: 56, spouseEarnedIncome: 0, childAges: [],
  },
];

function presetChild(age: number, index: number): Child {
  return {
    id: generateId(),
    name: `Child ${index + 1}`,
    age,
    collegeType: 'inStatePublic',
    balance529: 0,
    annual529Contribution: 0,
    gradSchoolHelp: 0,
    rentSubsidy: 0,
    carHelp: 0,
    weddingHelp: 0,
    downPaymentHelp: 0,
    supportStartAge: 22,
    supportEndAge: 30,
  };
}

/** Set the household described by a quick-start preset; the rest of the plan stays. */
function applyQuickPreset(preset: QuickPreset) {
  const { plan, replacePlan } = usePlanStore.getState();
  const hasSpouse = preset.spouseAge !== null;
  replacePlan(
    {
      ...plan,
      personal: {
        ...plan.personal,
        age: preset.age,
        spouseAge: preset.spouseAge,
        filingStatus: hasSpouse ? 'married' : 'single',
        lifeExpectancy: Math.max(plan.personal.lifeExpectancy, preset.age + 1),
        spouseLifeExpectancy: preset.spouseAge !== null
          ? (plan.personal.spouseLifeExpectancy ?? lookupPlanningLifeExpectancy(preset.spouseAge))
          : null,
      },
      income: {
        ...plan.income,
        spouseEarnedIncome: preset.spouseEarnedIncome,
        spouseAnnualRaisePercent: preset.spouseEarnedIncome > 0 ? plan.income.annualRaisePercent : 0,
        ...(hasSpouse && {
          spouseSocialSecurityAge: plan.income.spouseSocialSecurityAge ?? 67,
          spouseRetirementAge:
            plan.income.spouseRetirementAge ?? plan.assumptions.targetRetirementAge,
        }),
      },
      children: preset.childAges.map(presetChild),
    },
    `Applied the "${preset.label}" preset.`,
  );
}

function LifeExpectancyInput({
  label,
  age,
  value,
  onChange,
}: {
  label: ReactNode;
  age: number;
  value: number;
  onChange: (v: number) => void;
}) {
  const suggested = lookupPlanningLifeExpectancy(age);
  return (
    <div>
      <IntegerInput
        label={label}
        value={value}
        onChange={onChange}
        min={age + 1}
        max={120}
        helpText={`Suggested planning age: ${suggested} (about a 1 in 10 chance of living longer). We suggest at least 95.`}
      />
      <button
        type="button"
        onClick={() => onChange(suggested)}
        className="mt-1 text-xs text-blue-600 hover:text-blue-800 underline"
      >
        Use {suggested}
      </button>
    </div>
  );
}

export default function PersonalTab() {
  const personal = usePlanStore((s) => s.plan.personal);
  const income = usePlanStore((s) => s.plan.income);
  const assumptions = usePlanStore((s) => s.plan.assumptions);
  const updatePersonal = usePlanStore((s) => s.updatePersonal);
  const updateIncome = usePlanStore((s) => s.updateIncome);
  const applyLocationPreset = usePlanStore((s) => s.applyLocationPreset);

  const hasSpouse = personal.spouseAge !== null;
  const spouseLifeExpectancy =
    personal.spouseLifeExpectancy ?? lookupPlanningLifeExpectancy(personal.spouseAge ?? personal.age);
  const [activeCol, setActiveCol] = useState<string | null>(null);

  function handleHasSpouseToggle(checked: boolean) {
    if (!checked) {
      updatePersonal({
        spouseAge: null,
        spouseLifeExpectancy: null,
        filingStatus: personal.filingStatus === 'married' ? 'single' : personal.filingStatus,
      });
    } else {
      const spouseAge = Math.max(18, personal.age - 2);
      updatePersonal({
        spouseAge,
        spouseLifeExpectancy: lookupPlanningLifeExpectancy(spouseAge),
        filingStatus: 'married',
      });
      updateIncome({
        spouseSocialSecurityAge: income.spouseSocialSecurityAge ?? 67,
        spouseRetirementAge:
          income.spouseRetirementAge ?? assumptions.targetRetirementAge,
      });
    }
  }

  return (
    <div className="space-y-6">
      {/* Quick Presets */}
      <div className="bg-gray-50 rounded-xl p-4">
        <h3 className="text-sm font-semibold text-gray-700">Quick Start Presets</h3>
        <p className="text-xs text-gray-500 mt-1 mb-3">
          Replaces your ages, filing status, spouse income and children. Everything else stays.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyQuickPreset(preset)}
              className="text-left p-3 bg-white rounded-lg border border-gray-200 hover:border-blue-400 hover:shadow-sm transition-all"
            >
              <div className="text-sm font-medium text-gray-900">{preset.label}</div>
              <div className="text-xs text-gray-500 mt-0.5">{preset.description}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Personal Details */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <User className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Your Details</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <IntegerInput
            label="Your Age"
            value={personal.age}
            onChange={(age) =>
              updatePersonal({ age, lifeExpectancy: Math.max(personal.lifeExpectancy, age + 1) })
            }
            min={18}
            max={100}
            helpText="Used as the starting point for projections"
          />

          <SelectInput
            label="Filing Status"
            value={personal.filingStatus}
            options={FILING_STATUS_OPTIONS}
            onChange={(filingStatus) => updatePersonal({ filingStatus })}
            helpText="Affects tax bracket calculations"
          />

          <SelectInput
            label={
              <>
                <MapPin className="inline w-3.5 h-3.5 mr-1" />
                State of Residence
              </>
            }
            value={personal.stateOfResidence}
            options={US_STATES.map((st) => ({ value: st, label: st }))}
            onChange={(stateOfResidence) =>
              updatePersonal({
                stateOfResidence,
                stateEffectiveTaxRate: getStateTaxRate(stateOfResidence),
              })
            }
            helpText="Sets the state tax rate while working"
          />

          <PercentInput
            label="State Tax Rate While Working"
            value={personal.stateEffectiveTaxRate}
            onChange={(v) => updatePersonal({ stateEffectiveTaxRate: v })}
            min={0}
            max={15}
            helpText="Rough effective rate on earned income. Adjust it to your situation."
          />

          <PercentInput
            label="State Tax Rate in Retirement"
            optional
            value={personal.stateRetirementTaxRate}
            onChange={(v) => updatePersonal({ stateRetirementTaxRate: v })}
            min={0}
            max={15}
            placeholder="Automatic"
            helpText={`Applies to all taxable income once you retire, including investment income, and to pensions and retirement withdrawals before then. Social Security is not taxed. Leave empty to use typical rates for ${personal.stateOfResidence}, or enter one if you plan to move.`}
          />

          <LifeExpectancyInput
            label={
              <>
                <Clock className="inline w-3.5 h-3.5 mr-1" />
                Life Expectancy
              </>
            }
            age={personal.age}
            value={personal.lifeExpectancy}
            onChange={(v) => updatePersonal({ lifeExpectancy: v })}
          />
        </div>

        {/* Cost of Living */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <p id="cost-of-living-label" className="text-sm font-medium text-gray-700 mb-2">
            Cost of Living
          </p>
          <div
            role="group"
            aria-labelledby="cost-of-living-label"
            className="grid grid-cols-4 gap-2 max-w-md"
          >
            {COL_TIERS.map((tier) => (
              <button
                key={tier.key}
                type="button"
                aria-pressed={activeCol === tier.key}
                onClick={() => {
                  setActiveCol(tier.key);
                  applyLocationPreset(tier.preset);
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
          <p className="text-xs text-gray-500 mt-1.5">
            {activeCol
              ? COL_TIERS.find((t) => t.key === activeCol)?.description
              : 'Adjusts home value, expenses & housing costs to match your area'}
          </p>
        </div>
      </div>

      {/* Spouse Section */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <Heart className="w-5 h-5 text-blue-600" />
            <h3 className="text-lg font-semibold text-gray-900">Spouse / Partner</h3>
          </div>
          <Toggle
            label="Include a spouse or partner"
            checked={hasSpouse}
            onChange={handleHasSpouseToggle}
          />
        </div>

        {personal.spouseAge !== null ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <IntegerInput
              label="Spouse Age"
              value={personal.spouseAge}
              onChange={(spouseAge) =>
                updatePersonal({
                  spouseAge,
                  spouseLifeExpectancy: Math.max(spouseLifeExpectancy, spouseAge + 1),
                })
              }
              min={18}
              max={100}
            />
            <LifeExpectancyInput
              label="Spouse Life Expectancy"
              age={personal.spouseAge}
              value={spouseLifeExpectancy}
              onChange={(v) => updatePersonal({ spouseLifeExpectancy: v })}
            />
          </div>
        ) : (
          <p className="text-sm text-gray-500">
            Toggle on to include a spouse or partner in your FIRE plan.
          </p>
        )}
      </div>
    </div>
  );
}
