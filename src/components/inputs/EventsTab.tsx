'use client';

import { useState } from 'react';
import { usePlanStore, generateId } from '../../store/plan-store';
import {
  ONE_OFF_EXPENSE_PRESETS,
  STRESS_EVENT_PRESETS,
} from '../../engine/types';
import type { OneOffExpense, Inheritance, StressEvent } from '../../engine/types';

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
import {
  Calendar,
  Plus,
  Trash2,
  Gift,
  AlertTriangle,
  Zap,
  ToggleLeft,
  ToggleRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { formatCurrency, parseCurrency } from './fields';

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

// ---------- One-Off Expenses Sub-Section ----------

function OneOffExpensesSection() {
  const oneOffExpenses = usePlanStore((s) => s.plan.oneOffExpenses);
  const personal = usePlanStore((s) => s.plan.personal);
  const addOneOffExpense = usePlanStore((s) => s.addOneOffExpense);
  const removeOneOffExpense = usePlanStore((s) => s.removeOneOffExpense);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<OneOffExpense['category']>('other');
  const [amount, setAmount] = useState('');
  const [age, setAge] = useState(personal.age + 5);
  const [recurring, setRecurring] = useState(false);
  const [recurringEndAge, setRecurringEndAge] = useState(personal.age + 15);
  const [inflationAdjusted, setInflationAdjusted] = useState(true);

  function addCustomExpense() {
    if (!name || !amount) return;
    const clampedAge = Math.max(personal.age, Math.min(120, age));
    const clampedAmount = Math.max(0, parseCurrency(amount));
    const expense: OneOffExpense = {
      id: generateId(),
      name,
      category,
      amount: clampedAmount,
      age: clampedAge,
      recurring,
      recurringEndAge: recurring ? Math.max(clampedAge + 1, Math.min(120, recurringEndAge)) : undefined,
      inflationAdjusted,
    };
    addOneOffExpense(expense);
    setName('');
    setAmount('');
    setAge(personal.age + 5);
    setRecurring(false);
  }

  function addFromPreset(key: string) {
    const preset = ONE_OFF_EXPENSE_PRESETS[key];
    if (!preset) return;
    const expense: OneOffExpense = {
      id: generateId(),
      name: preset.name,
      category: preset.category,
      amount: preset.amount,
      age: personal.age + 5,
      recurring: false,
      inflationAdjusted: true,
    };
    addOneOffExpense(expense);
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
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
              onClick={() => addFromPreset(key)}
              className="px-3 py-1.5 text-xs bg-gray-100 text-gray-700 rounded-full hover:bg-blue-50 hover:text-blue-700 transition-colors border border-gray-200"
              title={`${preset.description} - $${formatCurrency(preset.amount)}`}
            >
              {PRESET_EMOJI[key] ?? '📌'} {preset.name}
            </button>
          ))}
        </div>
      </div>

      {/* Existing Expenses List */}
      {oneOffExpenses.length > 0 && (
        <div className="mb-4 border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2 font-medium text-gray-600">Name</th>
                <th className="text-left px-3 py-2 font-medium text-gray-600">Category</th>
                <th className="text-right px-3 py-2 font-medium text-gray-600">Amount</th>
                <th className="text-center px-3 py-2 font-medium text-gray-600">Age</th>
                <th className="text-center px-3 py-2 font-medium text-gray-600">Type</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {oneOffExpenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-gray-50">
                  <td className="px-3 py-2 text-gray-800">{exp.name}</td>
                  <td className="px-3 py-2 text-gray-500 text-xs">
                    {EXPENSE_CATEGORIES.find((c) => c.value === exp.category)?.label}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">${formatCurrency(exp.amount)}</td>
                  <td className="px-3 py-2 text-center">
                    {exp.recurring ? `${exp.age}-${exp.recurringEndAge}` : exp.age}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        exp.recurring
                          ? 'bg-purple-100 text-purple-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {exp.recurring ? 'Recurring' : 'One-time'}
                    </span>
                  </td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      onClick={() => removeOneOffExpense(exp.id)}
                      className="p-1 text-red-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Custom Add Form */}
      <div className="bg-gray-50 rounded-lg p-4">
        <p className="text-xs font-medium text-gray-600 mb-3">Add Custom Expense</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Sabbatical"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as OneOffExpense['category'])}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Amount</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
              <input
                type="text"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="25,000"
                className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">At Age</label>
            <input
              type="number"
              min={personal.age}
              max={120}
              value={age}
              onChange={(e) => setAge(Number(e.target.value))}
              onBlur={(e) => {
                const v = Math.max(personal.age, Math.min(120, Number(e.target.value)));
                setAge(v);
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 mt-3">
          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={recurring}
              onChange={(e) => setRecurring(e.target.checked)}
              className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
            />
            Recurring
          </label>
          {recurring && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">Until age</span>
              <input
                type="number"
                min={age + 1}
                max={120}
                value={recurringEndAge}
                onChange={(e) => setRecurringEndAge(Number(e.target.value))}
                onBlur={(e) => {
                  const v = Math.max(age + 1, Math.min(120, Number(e.target.value)));
                  setRecurringEndAge(v);
                }}
                className="w-20 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500 outline-none bg-white"
              />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={inflationAdjusted}
              onChange={(e) => setInflationAdjusted(e.target.checked)}
              className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
            />
            Inflation-adjusted
          </label>
          <button
            type="button"
            onClick={addCustomExpense}
            disabled={!name || !amount}
            className="ml-auto flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Inheritances Sub-Section ----------

function InheritancesSection() {
  const inheritances = usePlanStore((s) => s.plan.inheritances);
  const personal = usePlanStore((s) => s.plan.personal);
  const addInheritance = usePlanStore((s) => s.addInheritance);
  const removeInheritance = usePlanStore((s) => s.removeInheritance);

  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [expectedAge, setExpectedAge] = useState(personal.age + 20);
  const [probability, setProbability] = useState(50);
  const [taxable, setTaxable] = useState(false);
  const [isRetirementAccount, setIsRetirementAccount] = useState(false);

  function handleAdd() {
    if (!desc || !amount) return;
    const clampedAmount = Math.max(0, parseCurrency(amount));
    const clampedAge = Math.max(personal.age, Math.min(120, expectedAge));
    const clampedProb = Math.max(0, Math.min(100, probability));
    const inheritance: Inheritance = {
      id: generateId(),
      description: desc,
      amount: clampedAmount,
      expectedAge: clampedAge,
      probability: clampedProb / 100,
      taxable,
      isRetirementAccount,
    };
    addInheritance(inheritance);
    setDesc('');
    setAmount('');
    setExpectedAge(personal.age + 20);
    setProbability(50);
    setTaxable(false);
    setIsRetirementAccount(false);
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <div className="flex items-center gap-2 mb-4">
        <Gift className="w-5 h-5 text-blue-600" />
        <h3 className="text-lg font-semibold text-gray-900">Inheritances</h3>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Expected inheritances are probability-weighted in the simulation.
      </p>

      {/* Existing List */}
      {inheritances.length > 0 && (
        <div className="mb-4 border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-3 py-2 font-medium text-gray-600">Description</th>
                <th className="text-right px-3 py-2 font-medium text-gray-600">Amount</th>
                <th className="text-center px-3 py-2 font-medium text-gray-600">Age</th>
                <th className="text-center px-3 py-2 font-medium text-gray-600">Probability</th>
                <th className="text-center px-3 py-2 font-medium text-gray-600">Tax</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {inheritances.map((inh) => (
                <tr key={inh.id} className="hover:bg-gray-50">
                  <td className="px-3 py-2 text-gray-800">{inh.description}</td>
                  <td className="px-3 py-2 text-right font-mono">${formatCurrency(inh.amount)}</td>
                  <td className="px-3 py-2 text-center">{inh.expectedAge}</td>
                  <td className="px-3 py-2 text-center">{Math.round(inh.probability * 100)}%</td>
                  <td className="px-3 py-2 text-center">
                    {inh.isRetirementAccount ? (
                      <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">
                        IRA
                      </span>
                    ) : inh.taxable ? (
                      <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
                        Taxable
                      </span>
                    ) : (
                      <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">
                        Tax-free
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      onClick={() => removeInheritance(inh.id)}
                      className="p-1 text-red-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Form */}
      <div className="bg-gray-50 rounded-lg p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Description</label>
            <input
              type="text"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="e.g., Parents' estate"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Amount</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
              <input
                type="text"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="200,000"
                className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Expected at Age</label>
            <input
              type="number"
              min={personal.age}
              max={120}
              value={expectedAge}
              onChange={(e) => setExpectedAge(Number(e.target.value))}
              onBlur={(e) => {
                const v = Math.max(personal.age, Math.min(120, Number(e.target.value)));
                setExpectedAge(v);
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
            />
          </div>
        </div>
        <div className="mt-3">
          <label className="block text-xs text-gray-500 mb-1">Probability: {probability}%</label>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={probability}
            onChange={(e) => setProbability(Number(e.target.value))}
            className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between text-xs text-gray-400 mt-1">
            <span>0% (unlikely)</span>
            <span>50%</span>
            <span>100% (certain)</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 mt-3">
          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={taxable}
              onChange={(e) => {
                setTaxable(e.target.checked);
                if (e.target.checked) setIsRetirementAccount(false);
              }}
              className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
            />
            Taxable
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={isRetirementAccount}
              onChange={(e) => {
                setIsRetirementAccount(e.target.checked);
                if (e.target.checked) setTaxable(false);
              }}
              className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
            />
            Retirement Account (inherited IRA/401k)
          </label>
          <button
            type="button"
            onClick={handleAdd}
            disabled={!desc || !amount}
            className="ml-auto flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Stress Events Sub-Section ----------

function StressEventsSection() {
  const stressEvents = usePlanStore((s) => s.plan.stressEvents);
  const personal = usePlanStore((s) => s.plan.personal);
  const addStressEvent = usePlanStore((s) => s.addStressEvent);
  const removeStressEvent = usePlanStore((s) => s.removeStressEvent);
  const toggleStressEvent = usePlanStore((s) => s.toggleStressEvent);
  const updateStressEvent = usePlanStore((s) => s.updateStressEvent);

  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customMarketDrop, setCustomMarketDrop] = useState(-20);
  const [customIncomeLoss, setCustomIncomeLoss] = useState(-50);
  const [customIncomeDuration, setCustomIncomeDuration] = useState(1);
  const [customExtraExpense, setCustomExtraExpense] = useState(0);
  const [customExpenseDuration, setCustomExpenseDuration] = useState(0);
  const [customInflation, setCustomInflation] = useState(0);
  const [customRecovery, setCustomRecovery] = useState(3);

  function addFromPreset(key: string) {
    const preset = STRESS_EVENT_PRESETS[key];
    if (!preset) return;
    // Check if already added
    if (stressEvents.some((e) => e.presetKey === key)) return;
    addStressEvent({
      ...preset,
      presetKey: key,
      startAge: personal.age + 5,
      enabled: true,
    });
  }

  function handleUpdateStartAge(id: string, raw: number) {
    updateStressEvent(id, { startAge: raw });
  }

  function handleBlurStartAge(id: string, raw: number) {
    updateStressEvent(id, { startAge: Math.max(personal.age, Math.min(100, raw)) });
  }

  function addCustomEvent() {
    if (!customName) return;
    const event: Omit<StressEvent, 'id'> = {
      type: 'custom',
      name: customName,
      description: customDesc,
      marketDropPercent: customMarketDrop,
      incomeLossPercent: customIncomeLoss,
      incomeLossDurationYears: customIncomeDuration,
      extraExpenseAnnual: customExtraExpense,
      extraExpenseDurationYears: customExpenseDuration,
      inflationSpike: customInflation / 100,
      recoveryYears: customRecovery,
      startAge: personal.age + 5,
      enabled: true,
    };
    addStressEvent(event);
    setShowCustom(false);
    setCustomName('');
    setCustomDesc('');
    setCustomMarketDrop(-20);
    setCustomIncomeLoss(-50);
    setCustomIncomeDuration(1);
    setCustomExtraExpense(0);
    setCustomExpenseDuration(0);
    setCustomInflation(0);
    setCustomRecovery(3);
  }

  const presetKeys = Object.keys(STRESS_EVENT_PRESETS);
  // Events not linked to a preset card (custom events and events imported
  // from plans saved before presetKey existed) get their own list below.
  const customEvents = stressEvents.filter((e) => !e.presetKey);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <div className="flex items-center gap-2 mb-4">
        <AlertTriangle className="w-5 h-5 text-blue-600" />
        <h3 className="text-lg font-semibold text-gray-900">Stress Events / Catastrophic Scenarios</h3>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Test your plan against adverse scenarios. Enable events and set when they might occur.
      </p>

      {/* Preset Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
        {presetKeys.map((key) => {
          const preset = STRESS_EVENT_PRESETS[key];
          const existing = stressEvents.find((e) => e.presetKey === key);
          const isAdded = !!existing;

          return (
            <div
              key={key}
              className={`border rounded-lg p-4 transition-all ${
                isAdded && existing?.enabled
                  ? 'border-red-300 bg-red-50'
                  : isAdded
                    ? 'border-gray-300 bg-gray-50'
                    : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className="flex items-start justify-between mb-2">
                <div>
                  <h4 className="text-sm font-semibold text-gray-900">{preset.name}</h4>
                  <p className="text-xs text-gray-500 mt-0.5">{preset.description}</p>
                </div>
                {isAdded ? (
                  <button
                    type="button"
                    onClick={() => toggleStressEvent(existing!.id)}
                    className="flex-shrink-0 ml-2"
                    title={existing?.enabled ? 'Disable' : 'Enable'}
                  >
                    {existing?.enabled ? (
                      <ToggleRight className="w-6 h-6 text-red-500" />
                    ) : (
                      <ToggleLeft className="w-6 h-6 text-gray-400" />
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => addFromPreset(key)}
                    className="flex-shrink-0 ml-2 px-2 py-1 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200 transition-colors"
                  >
                    Add
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                {preset.marketDropPercent !== 0 && (
                  <span className="px-2 py-0.5 bg-white rounded border border-gray-200 text-gray-600">
                    Market: {preset.marketDropPercent}%
                  </span>
                )}
                {preset.incomeLossPercent !== 0 && (
                  <span className="px-2 py-0.5 bg-white rounded border border-gray-200 text-gray-600">
                    Income: {preset.incomeLossPercent}% for {preset.incomeLossDurationYears}yr
                  </span>
                )}
                {preset.recoveryYears > 0 && (
                  <span className="px-2 py-0.5 bg-white rounded border border-gray-200 text-gray-600">
                    Recovery: {preset.recoveryYears}yr
                  </span>
                )}
                {preset.extraExpenseAnnual > 0 && (
                  <span className="px-2 py-0.5 bg-white rounded border border-gray-200 text-gray-600">
                    +${formatCurrency(preset.extraExpenseAnnual)}/yr
                  </span>
                )}
              </div>

              {isAdded && (
                <div className="flex items-center gap-3 mt-3 pt-3 border-t border-gray-200">
                  <label className="text-xs text-gray-500">Start age:</label>
                  <input
                    type="number"
                    min={personal.age}
                    max={100}
                    value={existing!.startAge}
                    onChange={(e) =>
                      handleUpdateStartAge(existing!.id, Number(e.target.value))
                    }
                    onBlur={(e) =>
                      handleBlurStartAge(existing!.id, Number(e.target.value))
                    }
                    className="w-20 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeStressEvent(existing!.id)}
                    className="ml-auto p-1 text-red-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Custom Events List */}
      {customEvents.length > 0 && (
        <div className="mb-4">
          <p className="text-xs font-medium text-gray-500 mb-2">Your Custom Events</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {customEvents.map((event) => (
              <div
                key={event.id}
                className={`border rounded-lg p-4 transition-all ${
                  event.enabled ? 'border-red-300 bg-red-50' : 'border-gray-300 bg-gray-50'
                }`}
              >
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h4 className="text-sm font-semibold text-gray-900">{event.name}</h4>
                    {event.description && (
                      <p className="text-xs text-gray-500 mt-0.5">{event.description}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleStressEvent(event.id)}
                    className="flex-shrink-0 ml-2"
                    title={event.enabled ? 'Disable' : 'Enable'}
                  >
                    {event.enabled ? (
                      <ToggleRight className="w-6 h-6 text-red-500" />
                    ) : (
                      <ToggleLeft className="w-6 h-6 text-gray-400" />
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  {event.marketDropPercent !== 0 && (
                    <span className="px-2 py-0.5 bg-white rounded border border-gray-200 text-gray-600">
                      Market: {event.marketDropPercent}%
                    </span>
                  )}
                  {event.incomeLossPercent !== 0 && (
                    <span className="px-2 py-0.5 bg-white rounded border border-gray-200 text-gray-600">
                      Income: {event.incomeLossPercent}% for {event.incomeLossDurationYears}yr
                    </span>
                  )}
                  {event.recoveryYears > 0 && (
                    <span className="px-2 py-0.5 bg-white rounded border border-gray-200 text-gray-600">
                      Recovery: {event.recoveryYears}yr
                    </span>
                  )}
                  {event.extraExpenseAnnual > 0 && (
                    <span className="px-2 py-0.5 bg-white rounded border border-gray-200 text-gray-600">
                      +${formatCurrency(event.extraExpenseAnnual)}/yr
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 mt-3 pt-3 border-t border-gray-200">
                  <label className="text-xs text-gray-500">Start age:</label>
                  <input
                    type="number"
                    min={personal.age}
                    max={100}
                    value={event.startAge}
                    onChange={(e) => handleUpdateStartAge(event.id, Number(e.target.value))}
                    onBlur={(e) => handleBlurStartAge(event.id, Number(e.target.value))}
                    className="w-20 px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeStressEvent(event.id)}
                    className="ml-auto p-1 text-red-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Custom Event */}
      <div className="border-t border-gray-200 pt-4">
        <button
          type="button"
          onClick={() => setShowCustom(!showCustom)}
          className="flex items-center gap-2 text-sm font-medium text-gray-700 hover:text-blue-600 transition-colors"
        >
          <Zap className="w-4 h-4" />
          Custom Stress Event
          {showCustom ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>

        {showCustom && (
          <div className="mt-3 bg-gray-50 rounded-lg p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Event Name</label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g., Tech Bubble Burst"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Description</label>
                <input
                  type="text"
                  value={customDesc}
                  onChange={(e) => setCustomDesc(e.target.value)}
                  placeholder="Brief description"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">
                  Market Drop: {customMarketDrop}%
                </label>
                <input
                  type="range"
                  min={-80}
                  max={0}
                  value={customMarketDrop}
                  onChange={(e) => setCustomMarketDrop(Number(e.target.value))}
                  className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-red-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">
                  Income Loss: {customIncomeLoss}%
                </label>
                <input
                  type="range"
                  min={-100}
                  max={0}
                  value={customIncomeLoss}
                  onChange={(e) => setCustomIncomeLoss(Number(e.target.value))}
                  className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-red-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Income Loss Duration (years)</label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={customIncomeDuration}
                  onChange={(e) => setCustomIncomeDuration(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Extra Annual Expense</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                  <input
                    type="text"
                    value={customExtraExpense > 0 ? formatCurrency(customExtraExpense) : ''}
                    onChange={(e) => setCustomExtraExpense(parseCurrency(e.target.value))}
                    className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Extra Expense Duration (years)</label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={customExpenseDuration}
                  onChange={(e) => setCustomExpenseDuration(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">
                  Inflation Spike: {customInflation}%
                </label>
                <input
                  type="range"
                  min={0}
                  max={15}
                  step={0.5}
                  value={customInflation}
                  onChange={(e) => setCustomInflation(Number(e.target.value))}
                  className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Recovery Years</label>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={customRecovery}
                  onChange={(e) => setCustomRecovery(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                />
              </div>
            </div>
            <div className="flex justify-end mt-3">
              <button
                type="button"
                onClick={addCustomEvent}
                disabled={!customName}
                className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm font-medium"
              >
                <Plus className="w-4 h-4" />
                Add Custom Event
              </button>
            </div>
          </div>
        )}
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
