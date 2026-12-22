'use client';

import type { ReactNode } from 'react';
import { usePlanStore, generateId } from '../../store/plan-store';
import {
  ONE_OFF_EXPENSE_PRESETS,
  STRESS_EVENT_PRESETS,
} from '../../engine/types';
import type { OneOffExpense, Inheritance, StressEvent } from '../../engine/types';
import { Calendar, Plus, Gift, AlertTriangle } from 'lucide-react';
import {
  CheckboxInput,
  CurrencyInput,
  DeleteButton,
  formatCurrency,
  IntegerInput,
  pastEventNote,
  PercentInput,
  SelectInput,
  SliderInput,
  TextInput,
  Toggle,
} from './fields';
import { shiftEndAge } from './numbers';

const PRESET_EMOJI: Record<string, string> = {
  relocation: '📦',
  localMove: '🏡',
  majorSurgery: '🏥',
  chronicDiagnosis: '💊',
  parentCareAssisted: '🏠',
  parentCareInHome: '👴',
  parentEmergency: '🚑',
  kitchenRenovation: '🍳',
  roofReplacement: '🔨',
  newCar: '🚗',
  usedCar: '🚙',
  startBusiness: '💼',
  legalDispute: '⚖️',
  divorceSettlement: '📄',
  naturalDisaster: '🌊',
};

/** How many years each "(annual)" preset runs until the user changes it. */
const RECURRING_PRESET_YEARS: Record<string, number> = {
  chronicDiagnosis: 10,
  parentCareAssisted: 3,
  parentCareInHome: 3,
};

const EXPENSE_CATEGORIES: { value: OneOffExpense['category']; label: string }[] = [
  { value: 'moving', label: 'Moving / Relocation' },
  { value: 'health', label: 'Health / Medical' },
  { value: 'parentCare', label: 'Parent Care' },
  { value: 'homeRenovation', label: 'Home Renovation' },
  { value: 'legal', label: 'Legal' },
  { value: 'vehicle', label: 'Vehicle' },
  { value: 'business', label: 'Business' },
  { value: 'disaster', label: 'Disaster' },
  { value: 'other', label: 'Other' },
];

const ADD_BUTTON_CLASS =
  'flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium';

function updateOneOffExpense(id: string, patch: Partial<OneOffExpense>) {
  usePlanStore.setState(({ plan }) => ({
    plan: {
      ...plan,
      oneOffExpenses: plan.oneOffExpenses.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    },
  }));
}

function updateInheritance(id: string, patch: Partial<Inheritance>) {
  usePlanStore.setState(({ plan }) => ({
    plan: {
      ...plan,
      inheritances: plan.inheritances.map((h) => (h.id === id ? { ...h, ...patch } : h)),
    },
  }));
}

// ---------- One-Off Expenses Sub-Section ----------

function OneOffExpenseCard({ expense, currentAge }: { expense: OneOffExpense; currentAge: number }) {
  const removeOneOffExpense = usePlanStore((s) => s.removeOneOffExpense);
  const update = (patch: Partial<OneOffExpense>) => updateOneOffExpense(expense.id, patch);
  const lastAge = expense.recurring ? (expense.recurringEndAge ?? expense.age) : expense.age;

  return (
    <div className="border border-gray-200 rounded-lg p-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <TextInput
          label="Name"
          value={expense.name}
          onChange={(name) => update({ name })}
          placeholder="e.g., Sabbatical"
        />
        <SelectInput
          label="Category"
          value={expense.category}
          options={EXPENSE_CATEGORIES}
          onChange={(category) => update({ category })}
        />
        <CurrencyInput
          label={expense.recurring ? 'Amount per Year' : 'Amount'}
          value={expense.amount}
          onChange={(amount) => update({ amount })}
        />
        <IntegerInput
          label={expense.recurring ? 'From Age' : 'At Age'}
          value={expense.age}
          onChange={(age) =>
            update({
              age,
              ...(expense.recurring && { recurringEndAge: shiftEndAge(expense.age, lastAge, age) }),
            })
          }
          min={currentAge}
          max={120}
          warning={pastEventNote(lastAge, currentAge)}
        />
        {expense.recurring && (
          <IntegerInput
            label="Through Age"
            value={lastAge}
            onChange={(recurringEndAge) => update({ recurringEndAge })}
            min={Math.max(expense.age, currentAge)}
            max={120}
            helpText={`${lastAge - expense.age + 1} ${lastAge === expense.age ? 'year' : 'years'} in total`}
          />
        )}
      </div>
      <div className="flex items-center justify-between gap-3 mt-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <CheckboxInput
            label="Every year"
            checked={expense.recurring}
            onChange={(recurring) =>
              update({
                recurring,
                recurringEndAge: recurring ? Math.min(120, expense.age + 9) : undefined,
              })
            }
          />
          <CheckboxInput
            label="Inflation-adjusted"
            checked={expense.inflationAdjusted}
            onChange={(inflationAdjusted) => update({ inflationAdjusted })}
          />
        </div>
        <DeleteButton
          label={`Delete ${expense.name || 'unnamed expense'}`}
          onClick={() => removeOneOffExpense(expense.id)}
        />
      </div>
    </div>
  );
}

function OneOffExpensesSection() {
  const oneOffExpenses = usePlanStore((s) => s.plan.oneOffExpenses);
  const currentAge = usePlanStore((s) => s.plan.personal.age);
  const addOneOffExpense = usePlanStore((s) => s.addOneOffExpense);

  function addExpense(
    fields: Pick<OneOffExpense, 'name' | 'category' | 'amount'>,
    recurringYears?: number,
  ) {
    const age = currentAge + 5;
    addOneOffExpense({
      ...fields,
      id: generateId(),
      age,
      recurring: recurringYears !== undefined,
      // The end age is the last year paid
      ...(recurringYears !== undefined && { recurringEndAge: age + recurringYears - 1 }),
      inflationAdjusted: true,
    });
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
      <div className="flex items-center gap-2 mb-2">
        <Calendar className="w-5 h-5 text-blue-600" />
        <h3 className="text-lg font-semibold text-gray-900">One-Off Expenses</h3>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Enter amounts in today&apos;s dollars. If &ldquo;Inflation-adjusted&rdquo; is checked, the amount grows with inflation to the year it&apos;s spent.
      </p>

      {/* Preset Buttons */}
      <div className="mb-4">
        <p className="text-xs font-medium text-gray-500 mb-2">Quick Add from Presets</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(ONE_OFF_EXPENSE_PRESETS).map(([key, preset]) => (
            <button
              key={key}
              type="button"
              onClick={() =>
                addExpense(
                  { name: preset.name, category: preset.category, amount: preset.amount },
                  RECURRING_PRESET_YEARS[key],
                )
              }
              className="px-3 py-1.5 text-xs bg-gray-100 text-gray-700 rounded-full hover:bg-blue-50 hover:text-blue-700 transition-colors border border-gray-200"
              title={`${preset.description} - $${formatCurrency(preset.amount)}`}
            >
              {PRESET_EMOJI[key] ?? '📌'} {preset.name}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {oneOffExpenses.map((expense) => (
          <OneOffExpenseCard key={expense.id} expense={expense} currentAge={currentAge} />
        ))}
        <button
          type="button"
          onClick={() => addExpense({ name: '', category: 'other', amount: 0 })}
          className={ADD_BUTTON_CLASS}
        >
          <Plus className="w-4 h-4" />
          Add Custom Expense
        </button>
      </div>
    </div>
  );
}

// ---------- Inheritances Sub-Section ----------

const INHERITANCE_TAX_OPTIONS = [
  { value: 'taxFree', label: 'Tax-free' },
  { value: 'taxable', label: 'Taxable when received' },
  { value: 'retirement', label: 'Inherited IRA/401(k)' },
] as const;

function InheritanceCard({ inheritance, currentAge }: { inheritance: Inheritance; currentAge: number }) {
  const removeInheritance = usePlanStore((s) => s.removeInheritance);
  const update = (patch: Partial<Inheritance>) => updateInheritance(inheritance.id, patch);
  const probability = Math.round(inheritance.probability * 100);

  return (
    <div className="flex items-start gap-2 border border-gray-200 rounded-lg p-3">
      <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <TextInput
          label="Description"
          value={inheritance.description}
          onChange={(description) => update({ description })}
          placeholder="e.g., Parents' estate"
        />
        <CurrencyInput
          label="Amount (today's dollars)"
          value={inheritance.amount}
          onChange={(amount) => update({ amount })}
        />
        <IntegerInput
          label="Expected at Your Age"
          value={inheritance.expectedAge}
          onChange={(expectedAge) => update({ expectedAge })}
          min={currentAge}
          max={120}
          warning={pastEventNote(inheritance.expectedAge, currentAge)}
        />
        <SelectInput<(typeof INHERITANCE_TAX_OPTIONS)[number]['value']>
          label="Tax Treatment"
          value={
            inheritance.isRetirementAccount ? 'retirement' : inheritance.taxable ? 'taxable' : 'taxFree'
          }
          options={INHERITANCE_TAX_OPTIONS}
          onChange={(v) =>
            update({ taxable: v === 'taxable', isRetirementAccount: v === 'retirement' })
          }
          helpText={inheritance.isRetirementAccount && 'Taxed as income when withdrawn'}
        />
        <div className="sm:col-span-2">
          <SliderInput
            label={`Probability: ${probability}%`}
            min={0}
            max={100}
            step={5}
            value={probability}
            onChange={(v) => update({ probability: v / 100 })}
            marks={['0%', '50%', '100% (certain)']}
          />
        </div>
      </div>
      <DeleteButton
        label={`Delete ${inheritance.description || 'unnamed inheritance'}`}
        onClick={() => removeInheritance(inheritance.id)}
      />
    </div>
  );
}

function InheritancesSection() {
  const inheritances = usePlanStore((s) => s.plan.inheritances);
  const currentAge = usePlanStore((s) => s.plan.personal.age);
  const addInheritance = usePlanStore((s) => s.addInheritance);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
      <div className="flex items-center gap-2 mb-4">
        <Gift className="w-5 h-5 text-blue-600" />
        <h3 className="text-lg font-semibold text-gray-900">Inheritances</h3>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Enter amounts in today&apos;s dollars; they grow with inflation until received. Monte Carlo
        draws the probability in each trial: at 50%, about half the trials receive the full amount
        and the rest receive nothing. Fixed Returns uses the amount times its probability.
      </p>

      <div className="space-y-3">
        {inheritances.map((inheritance) => (
          <InheritanceCard key={inheritance.id} inheritance={inheritance} currentAge={currentAge} />
        ))}
        <button
          type="button"
          onClick={() =>
            addInheritance({
              id: generateId(),
              description: '',
              amount: 0,
              expectedAge: Math.min(120, currentAge + 20),
              probability: 0.5,
              taxable: false,
              isRetirementAccount: false,
            })
          }
          className={ADD_BUTTON_CLASS}
        >
          <Plus className="w-4 h-4" />
          Add Inheritance
        </button>
      </div>
    </div>
  );
}

// ---------- Stress Events Sub-Section ----------

type StressEffects = Omit<StressEvent, 'id' | 'startAge' | 'enabled'>;

function EffectChips({ effects }: { effects: StressEffects }) {
  const inflationPoints = parseFloat((effects.inflationSpike * 100).toFixed(2));
  const chips = [
    effects.marketDropPercent !== 0 && `Market: ${effects.marketDropPercent}%`,
    effects.incomeLossPercent !== 0 &&
      `Income: ${effects.incomeLossPercent}% for ${effects.incomeLossDurationYears}yr`,
    effects.recoveryYears > 0 && `Recovery: ${effects.recoveryYears}yr`,
    effects.extraExpenseAnnual > 0 &&
      `+$${formatCurrency(effects.extraExpenseAnnual)}/yr for ${effects.extraExpenseDurationYears}yr`,
    inflationPoints !== 0 &&
      `Normal inflation ${inflationPoints > 0 ? '+' : '−'} ${Math.abs(inflationPoints)} points`,
  ].filter((chip) => chip !== false);

  return (
    <div className="flex flex-wrap gap-2 text-xs">
      {chips.map((chip) => (
        <span key={chip} className="px-2 py-0.5 bg-white rounded border border-gray-200 text-gray-600">
          {chip}
        </span>
      ))}
    </div>
  );
}

/** An event in the plan: on/off switch, start age and delete around its details. */
function StressEventCard({
  event,
  currentAge,
  children,
}: {
  event: StressEvent;
  currentAge: number;
  children?: ReactNode;
}) {
  const removeStressEvent = usePlanStore((s) => s.removeStressEvent);
  const toggleStressEvent = usePlanStore((s) => s.toggleStressEvent);
  const updateStressEvent = usePlanStore((s) => s.updateStressEvent);

  return (
    <div
      className={`border rounded-lg p-4 transition-all ${
        event.enabled ? 'border-red-300 bg-red-50' : 'border-gray-300 bg-gray-50'
      }`}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div>
          <h4 className="text-sm font-semibold text-gray-900">{event.name || 'Custom event'}</h4>
          {event.description && (
            <p className="text-xs text-gray-500 mt-0.5">{event.description}</p>
          )}
        </div>
        <Toggle
          label={`Include ${event.name || 'custom event'}`}
          checked={event.enabled}
          onChange={() => toggleStressEvent(event.id)}
        />
      </div>

      <EffectChips effects={event} />
      {children}

      <div className="flex items-end justify-between gap-3 mt-3 pt-3 border-t border-gray-200">
        <IntegerInput
          label="Start Age"
          value={event.startAge}
          onChange={(startAge) => updateStressEvent(event.id, { startAge })}
          min={currentAge}
          max={100}
          warning={
            event.startAge < currentAge
              ? 'In the past: no market drop or rebound, and other effects count only while they last'
              : undefined
          }
        />
        <DeleteButton
          label={`Delete ${event.name || 'custom event'}`}
          onClick={() => removeStressEvent(event.id)}
        />
      </div>
    </div>
  );
}

function CustomEffectInputs({ event }: { event: StressEvent }) {
  const updateStressEvent = usePlanStore((s) => s.updateStressEvent);
  const update = (patch: Partial<StressEvent>) => updateStressEvent(event.id, patch);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
      <TextInput
        label="Event Name"
        value={event.name}
        onChange={(name) => update({ name })}
        placeholder="e.g., Tech Bubble Burst"
      />
      <TextInput
        label="Description"
        value={event.description}
        onChange={(description) => update({ description })}
        placeholder="Brief description"
      />
      <SliderInput
        label={`Market Drop: ${event.marketDropPercent}%`}
        min={-80}
        max={0}
        value={event.marketDropPercent}
        onChange={(marketDropPercent) => update({ marketDropPercent })}
      />
      <IntegerInput
        label="Recovery Years"
        value={event.recoveryYears}
        onChange={(recoveryYears) => update({ recoveryYears })}
        min={0}
        max={15}
        helpText="0 = the drop is permanent"
      />
      <SliderInput
        label={`Income Loss: ${event.incomeLossPercent}%`}
        min={-100}
        max={0}
        value={event.incomeLossPercent}
        onChange={(incomeLossPercent) => update({ incomeLossPercent })}
      />
      <IntegerInput
        label="Income Loss Duration (years)"
        value={event.incomeLossDurationYears}
        onChange={(incomeLossDurationYears) => update({ incomeLossDurationYears })}
        min={0}
        max={10}
      />
      <CurrencyInput
        label="Extra Annual Expense (today's dollars)"
        value={event.extraExpenseAnnual}
        onChange={(extraExpenseAnnual) => update({ extraExpenseAnnual })}
      />
      <IntegerInput
        label="Extra Expense Duration (years)"
        value={event.extraExpenseDurationYears}
        onChange={(extraExpenseDurationYears) => update({ extraExpenseDurationYears })}
        min={0}
        max={10}
      />
      <PercentInput
        label="Added Inflation"
        value={event.inflationSpike}
        onChange={(inflationSpike) => update({ inflationSpike })}
        min={-10}
        max={15}
        helpText="On top of normal inflation while the event lasts"
      />
    </div>
  );
}

function StressEventsSection() {
  const stressEvents = usePlanStore((s) => s.plan.stressEvents);
  const currentAge = usePlanStore((s) => s.plan.personal.age);
  const addStressEvent = usePlanStore((s) => s.addStressEvent);

  function addFromPreset(presetKey: string) {
    if (stressEvents.some((e) => e.presetKey === presetKey)) return;
    addStressEvent({
      ...STRESS_EVENT_PRESETS[presetKey],
      presetKey,
      startAge: currentAge + 5,
      enabled: true,
    });
  }

  function addCustomEvent() {
    addStressEvent({
      type: 'custom',
      name: '',
      description: '',
      marketDropPercent: -20,
      incomeLossPercent: -50,
      incomeLossDurationYears: 1,
      extraExpenseAnnual: 0,
      extraExpenseDurationYears: 0,
      inflationSpike: 0,
      recoveryYears: 3,
      startAge: currentAge + 5,
      enabled: true,
    });
  }

  // Events not linked to a preset card (custom events and events imported
  // from plans saved before presetKey existed) get their own list below.
  const customEvents = stressEvents.filter((e) => !e.presetKey);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
      <div className="flex items-center gap-2 mb-4">
        <AlertTriangle className="w-5 h-5 shrink-0 text-blue-600" />
        <h3 className="text-lg font-semibold text-gray-900">Stress Events / Catastrophic Scenarios</h3>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Test your plan against adverse scenarios. Add events and set when they might occur. Inflation
        effects are added to your normal inflation rate, and extra costs are in today&apos;s dollars.
      </p>

      {/* Preset Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
        {Object.entries(STRESS_EVENT_PRESETS).map(([key, preset]) => {
          const existing = stressEvents.find((e) => e.presetKey === key);
          if (existing) {
            return <StressEventCard key={key} event={existing} currentAge={currentAge} />;
          }
          return (
            <div key={key} className="border border-gray-200 hover:border-gray-300 rounded-lg p-4 transition-all">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <h4 className="text-sm font-semibold text-gray-900">{preset.name}</h4>
                  <p className="text-xs text-gray-500 mt-0.5">{preset.description}</p>
                </div>
                <button
                  type="button"
                  aria-label={`Add ${preset.name}`}
                  onClick={() => addFromPreset(key)}
                  className="shrink-0 px-3 py-1.5 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200 transition-colors"
                >
                  Add
                </button>
              </div>
              <EffectChips effects={preset} />
            </div>
          );
        })}
      </div>

      {/* Custom Events */}
      <div className="border-t border-gray-200 pt-4 space-y-3">
        {customEvents.map((event) => (
          <StressEventCard key={event.id} event={event} currentAge={currentAge}>
            <CustomEffectInputs event={event} />
          </StressEventCard>
        ))}
        <button type="button" onClick={addCustomEvent} className={ADD_BUTTON_CLASS}>
          <Plus className="w-4 h-4" />
          Add Custom Stress Event
        </button>
      </div>
    </div>
  );
}

// ---------- Main Component ----------

export default function EventsTab() {
  return (
    <div className="space-y-6">
      <OneOffExpensesSection />
      <InheritancesSection />
      <StressEventsSection />
    </div>
  );
}
