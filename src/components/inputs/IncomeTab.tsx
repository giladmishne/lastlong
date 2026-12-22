'use client';

import { usePlanStore } from '../../store/plan-store';
import type { IncomeChange } from '../../engine/types';
import { DollarSign, TrendingUp, Plus, Briefcase } from 'lucide-react';
import {
  CheckboxInput,
  CurrencyInput,
  DeleteButton,
  formatCurrency,
  IntegerInput,
  pastEventNote,
  PercentInput,
  SliderInput,
  TextInput,
} from './fields';

/** Earnings history behind the automatic Social Security estimate. */
function EarningsHistoryInputs({
  owner,
  age,
  earnedIncome,
  yearsWorked,
  averagePastEarnings,
  onYearsWorkedChange,
  onAveragePastEarningsChange,
}: {
  owner: string;
  age: number;
  earnedIncome: number;
  yearsWorked: number | null;
  averagePastEarnings: number | null;
  onYearsWorkedChange: (v: number | null) => void;
  onAveragePastEarningsChange: (v: number | null) => void;
}) {
  const defaultYears = Math.max(0, age - 22);
  return (
    <>
      <IntegerInput
        label={`${owner} Years Worked So Far (optional)`}
        optional
        value={yearsWorked}
        onChange={onYearsWorkedChange}
        min={0}
        max={60}
        placeholder={String(defaultYears)}
        helpText={`Years with earnings covered by Social Security. Empty = working since age 22 (${defaultYears} years).`}
      />
      <CurrencyInput
        label={`${owner} Average Past Earnings (optional)`}
        optional
        value={averagePastEarnings}
        onChange={onAveragePastEarningsChange}
        placeholder={formatCurrency(earnedIncome)}
        helpText={`Yearly average over those years, in today's dollars. Empty = current income ($${formatCurrency(earnedIncome)}).`}
      />
    </>
  );
}

export default function IncomeTab() {
  const income = usePlanStore((s) => s.plan.income);
  const personal = usePlanStore((s) => s.plan.personal);
  const assumptions = usePlanStore((s) => s.plan.assumptions);
  const updateIncome = usePlanStore((s) => s.updateIncome);
  const updateAssumptions = usePlanStore((s) => s.updateAssumptions);

  function addIncomeChange() {
    updateIncome({
      incomeChanges: [
        ...income.incomeChanges,
        { age: personal.age + 5, newIncome: income.earnedIncome, description: '' },
      ],
    });
  }

  function updateIncomeChange(idx: number, patch: Partial<IncomeChange>) {
    updateIncome({
      incomeChanges: income.incomeChanges.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    });
  }

  function removeIncomeChange(idx: number) {
    updateIncome({
      incomeChanges: income.incomeChanges.filter((_, i) => i !== idx),
    });
  }

  const reductionPercent = Math.round(assumptions.socialSecurityReduction * 100);

  return (
    <div className="space-y-6">
      {/* Earned Income */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-2">
          <DollarSign className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Earned Income</h3>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Enter today&apos;s salary &mdash; grows each year by the annual raise percentage you set.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <CurrencyInput
              label="Your Annual Earned Income"
              value={income.earnedIncome}
              onChange={(v) => updateIncome({ earnedIncome: v })}
              helpText="Gross annual salary or net self-employment profit"
            />
            <CheckboxInput
              label="This is self-employment income"
              checked={income.earnedIncomeIsSelfEmployment}
              onChange={(v) => updateIncome({ earnedIncomeIsSelfEmployment: v })}
            />
          </div>

          <PercentInput
            label="Annual Raise"
            value={income.annualRaisePercent}
            onChange={(v) => updateIncome({ annualRaisePercent: v })}
            min={0}
            max={20}
            helpText="Expected annual salary growth"
          />

          {personal.spouseAge !== null && (
            <>
              <div className="space-y-2">
                <CurrencyInput
                  label="Spouse Annual Earned Income"
                  value={income.spouseEarnedIncome}
                  onChange={(v) => updateIncome({ spouseEarnedIncome: v })}
                />
                <CheckboxInput
                  label="Spouse income is self-employment income"
                  checked={income.spouseEarnedIncomeIsSelfEmployment}
                  onChange={(v) => updateIncome({ spouseEarnedIncomeIsSelfEmployment: v })}
                />
              </div>

              <PercentInput
                label="Spouse Annual Raise"
                value={income.spouseAnnualRaisePercent}
                onChange={(v) => updateIncome({ spouseAnnualRaisePercent: v })}
                min={0}
                max={20}
              />

              <IntegerInput
                label="Spouse Retirement Age"
                value={income.spouseRetirementAge ?? assumptions.targetRetirementAge}
                onChange={(v) => updateIncome({ spouseRetirementAge: v })}
                min={personal.spouseAge}
                max={100}
                helpText="Household retirement spending begins after both people retire"
              />
            </>
          )}
        </div>
      </div>

      {/* Income Changes */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <TrendingUp className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Planned Income Changes</h3>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Add career changes, sabbaticals, part-time transitions, or other shifts in your own income.
          Enter amounts in today&apos;s dollars. Each change sets your new base income from that age
          onward, with annual raises continuing from the new amount.
        </p>

        <div className="space-y-3">
          {income.incomeChanges.map((change, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2 border border-gray-200 rounded-lg p-3"
            >
              <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <TextInput
                  label="Description"
                  value={change.description}
                  onChange={(description) => updateIncomeChange(idx, { description })}
                  placeholder="e.g., Switch to part-time"
                />
                <IntegerInput
                  label="From Age"
                  value={change.age}
                  onChange={(age) => updateIncomeChange(idx, { age })}
                  min={personal.age}
                  max={100}
                  warning={pastEventNote(change.age, personal.age)}
                />
                <CurrencyInput
                  label="New Annual Income (today's dollars)"
                  value={change.newIncome}
                  onChange={(newIncome) => updateIncomeChange(idx, { newIncome })}
                />
              </div>
              <DeleteButton
                label={`Delete income change ${change.description || idx + 1}`}
                onClick={() => removeIncomeChange(idx)}
              />
            </div>
          ))}
          <button
            type="button"
            onClick={addIncomeChange}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Add Income Change
          </button>
        </div>
      </div>

      {/* Social Security */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <Briefcase className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Social Security</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <SliderInput
            label={`Your Claiming Age: ${income.socialSecurityAge}`}
            min={62}
            max={70}
            value={income.socialSecurityAge}
            onChange={(v) => updateIncome({ socialSecurityAge: v })}
            marks={['62 (reduced)', '67 (full)', '70 (max)']}
          />
          <div className="space-y-2">
            <CheckboxInput
              label="Estimate your benefit automatically"
              checked={income.estimatedSSBenefit === null}
              onChange={(auto) => updateIncome({ estimatedSSBenefit: auto ? null : 2500 })}
            />
            {income.estimatedSSBenefit !== null && (
              <CurrencyInput
                label="Your Monthly Benefit"
                value={income.estimatedSSBenefit}
                onChange={(v) => updateIncome({ estimatedSSBenefit: v })}
                helpText="Monthly benefit at your claiming age (find yours at ssa.gov)"
              />
            )}
          </div>
          {income.estimatedSSBenefit === null && (
            <EarningsHistoryInputs
              owner="Your"
              age={personal.age}
              earnedIncome={income.earnedIncome}
              yearsWorked={income.yearsWorked}
              averagePastEarnings={income.averagePastEarnings}
              onYearsWorkedChange={(v) => updateIncome({ yearsWorked: v })}
              onAveragePastEarningsChange={(v) => updateIncome({ averagePastEarnings: v })}
            />
          )}
        </div>

        {personal.spouseAge !== null && (
          <div className="mt-5 pt-4 border-t border-gray-200 grid grid-cols-1 md:grid-cols-2 gap-5">
            <SliderInput
              label={`Spouse Claiming Age: ${income.spouseSocialSecurityAge ?? 67}`}
              min={62}
              max={70}
              value={income.spouseSocialSecurityAge ?? 67}
              onChange={(v) => updateIncome({ spouseSocialSecurityAge: v })}
              marks={['62 (reduced)', '67 (full)', '70 (max)']}
            />
            <div className="space-y-2">
              <CheckboxInput
                label="Estimate spouse benefit automatically"
                checked={income.spouseSSBenefit === null}
                onChange={(auto) => updateIncome({ spouseSSBenefit: auto ? null : 2000 })}
              />
              {income.spouseSSBenefit !== null && (
                <CurrencyInput
                  label="Spouse Monthly Benefit"
                  value={income.spouseSSBenefit}
                  onChange={(v) => updateIncome({ spouseSSBenefit: v })}
                  helpText="Monthly benefit at your spouse's claiming age"
                />
              )}
            </div>
            {income.spouseSSBenefit === null && (
              <EarningsHistoryInputs
                owner="Spouse"
                age={personal.spouseAge}
                earnedIncome={income.spouseEarnedIncome}
                yearsWorked={income.spouseYearsWorked}
                averagePastEarnings={income.spouseAveragePastEarnings}
                onYearsWorkedChange={(v) => updateIncome({ spouseYearsWorked: v })}
                onAveragePastEarningsChange={(v) => updateIncome({ spouseAveragePastEarnings: v })}
              />
            )}
          </div>
        )}

        {/* SS Benefit Reduction */}
        <div className="mt-5 pt-4 border-t border-gray-200">
          <SliderInput
            label={`Expected Benefit Reduction: ${reductionPercent}%`}
            min={0}
            max={40}
            value={reductionPercent}
            onChange={(v) => updateAssumptions({ socialSecurityReduction: v / 100 })}
            marks={['0% (no cut)', '20%', '40%']}
            helpText="The 2026 Trustees Report projects that the retirement trust fund runs out in late 2032. Income would then cover about 78% of scheduled benefits, a 22% cut, unless Congress acts. Leave at 0% if you expect benefits to be maintained."
          />
        </div>
      </div>

      {/* Pension */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <Briefcase className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Pension</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <CurrencyInput
            label="Annual Pension Amount"
            value={income.pension}
            onChange={(v) => updateIncome({ pension: v })}
            helpText="Today's dollars. Leave at $0 if no pension"
          />
          <IntegerInput
            label="Pension Start Age"
            value={income.pensionStartAge}
            onChange={(v) => updateIncome({ pensionStartAge: v })}
            min={18}
            max={100}
            helpText="Age when pension payments begin, or began"
          />
        </div>
      </div>
    </div>
  );
}
