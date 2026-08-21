'use client';

import { useState } from 'react';
import { usePlanStore } from '../../store/plan-store';
import type { IncomeChange } from '../../engine/types';
import { DollarSign, TrendingUp, Plus, Trash2, Briefcase } from 'lucide-react';
import { formatCurrency, parseCurrency, PercentInput } from './fields';

export default function IncomeTab() {
  const income = usePlanStore((s) => s.plan.income);
  const personal = usePlanStore((s) => s.plan.personal);
  const assumptions = usePlanStore((s) => s.plan.assumptions);
  const updateIncome = usePlanStore((s) => s.updateIncome);
  const updateAssumptions = usePlanStore((s) => s.updateAssumptions);

  const hasSpouse = personal.spouseAge !== null;
  const autoCalcSS = income.estimatedSSBenefit === null;
  const autoCalcSpouseSS = income.spouseSSBenefit === null;

  // Income change form
  const [changeAge, setChangeAge] = useState(personal.age + 5);
  const [changeIncome, setChangeIncome] = useState('');
  const [changeDesc, setChangeDesc] = useState('');

  function addIncomeChange() {
    if (!changeIncome || !changeDesc) return;
    const newChange: IncomeChange = {
      age: changeAge,
      newIncome: parseCurrency(changeIncome),
      description: changeDesc,
    };
    updateIncome({ incomeChanges: [...income.incomeChanges, newChange] });
    setChangeIncome('');
    setChangeDesc('');
    setChangeAge(personal.age + 5);
  }

  function removeIncomeChange(idx: number) {
    updateIncome({
      incomeChanges: income.incomeChanges.filter((_, i) => i !== idx),
    });
  }

  return (
    <div className="space-y-6">
      {/* Earned Income */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-2">
          <DollarSign className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Earned Income</h3>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Enter today&apos;s salary &mdash; grows each year by the annual raise percentage you set.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Your Income */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Your Annual Earned Income</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
              <input
                type="text"
                value={formatCurrency(income.earnedIncome)}
                onChange={(e) => updateIncome({ earnedIncome: Math.max(0, parseCurrency(e.target.value)) })}
                className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Gross annual salary or net self-employment profit
            </p>
            <label className="mt-2 flex items-center gap-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={income.earnedIncomeIsSelfEmployment}
                onChange={(e) =>
                  updateIncome({ earnedIncomeIsSelfEmployment: e.target.checked })
                }
                className="w-4 h-4 text-blue-600 rounded border-gray-300"
              />
              This is self-employment income
            </label>
          </div>

          {/* Your Raise */}
          <PercentInput
            label="Annual Raise"
            value={income.annualRaisePercent}
            onChange={(v) => updateIncome({ annualRaisePercent: v })}
            min={0}
            max={20}
            step={0.5}
            decimals={1}
            helpText="Expected annual salary growth"
          />

          {/* Spouse Income (conditional) */}
          {hasSpouse && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Spouse Annual Earned Income
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                  <input
                    type="text"
                    value={formatCurrency(income.spouseEarnedIncome)}
                    onChange={(e) =>
                      updateIncome({ spouseEarnedIncome: Math.max(0, parseCurrency(e.target.value)) })
                    }
                    className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <label className="mt-2 flex items-center gap-2 text-sm text-gray-600">
                  <input
                    type="checkbox"
                    checked={income.spouseEarnedIncomeIsSelfEmployment}
                    onChange={(e) =>
                      updateIncome({ spouseEarnedIncomeIsSelfEmployment: e.target.checked })
                    }
                    className="w-4 h-4 text-blue-600 rounded border-gray-300"
                  />
                  This is self-employment income
                </label>
              </div>

              <PercentInput
                label="Spouse Annual Raise"
                value={income.spouseAnnualRaisePercent}
                onChange={(v) => updateIncome({ spouseAnnualRaisePercent: v })}
                min={0}
                max={20}
                step={0.5}
                decimals={1}
              />

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Spouse Retirement Age
                </label>
                <input
                  type="number"
                  min={personal.spouseAge ?? 18}
                  max={100}
                  value={income.spouseRetirementAge ?? assumptions.targetRetirementAge}
                  onChange={(e) =>
                    updateIncome({ spouseRetirementAge: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Household retirement spending begins after both people retire
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Income Changes */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <TrendingUp className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Planned Income Changes</h3>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Add career changes, sabbaticals, part-time transitions, or other income shifts. Each change sets your new base income from that age onward, with annual raises continuing from the new amount.
        </p>

        {income.incomeChanges.length > 0 && (
          <div className="mb-4 border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-4 py-2 font-medium text-gray-600">Age</th>
                  <th className="text-left px-4 py-2 font-medium text-gray-600">New Income</th>
                  <th className="text-left px-4 py-2 font-medium text-gray-600">Description</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-800">
                {income.incomeChanges.map((change, idx) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="px-4 py-2">{change.age}</td>
                    <td className="px-4 py-2">${formatCurrency(change.newIncome)}</td>
                    <td className="px-4 py-2 text-gray-600">{change.description}</td>
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => removeIncomeChange(idx)}
                        className="p-1 text-red-400 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">At Age</label>
            <input
              type="number"
              min={personal.age + 1}
              max={100}
              value={changeAge}
              onChange={(e) => setChangeAge(Number(e.target.value))}
              onBlur={(e) => {
                const v = Math.max(personal.age + 1, Math.min(100, Number(e.target.value)));
                setChangeAge(v);
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">New Income</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
              <input
                type="text"
                placeholder="120,000"
                value={changeIncome}
                onChange={(e) => setChangeIncome(e.target.value)}
                className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Description</label>
            <input
              type="text"
              placeholder="e.g., Switch to part-time"
              value={changeDesc}
              onChange={(e) => setChangeDesc(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
            />
          </div>
          <button
            type="button"
            onClick={addIncomeChange}
            disabled={!changeIncome || !changeDesc}
            className="flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </div>

      {/* Social Security */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <Briefcase className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Social Security</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Your SS */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Your Claiming Age: {income.socialSecurityAge}
            </label>
            <input
              type="range"
              min={62}
              max={70}
              value={income.socialSecurityAge}
              onChange={(e) => updateIncome({ socialSecurityAge: Number(e.target.value) })}
              className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>62 (reduced)</span>
              <span>67 (full)</span>
              <span>70 (max)</span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Estimated Monthly Benefit
            </label>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCalcSS}
                  onChange={(e) =>
                    updateIncome({ estimatedSSBenefit: e.target.checked ? null : 2500 })
                  }
                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
                Auto-calculate
              </label>
            </div>
            {!autoCalcSS && (
              <div className="mt-2">
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                  <input
                    type="text"
                    value={income.estimatedSSBenefit !== null ? formatCurrency(income.estimatedSSBenefit) : ''}
                    onChange={(e) =>
                      updateIncome({ estimatedSSBenefit: Math.max(0, parseCurrency(e.target.value)) })
                    }
                    className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <p className="text-xs text-gray-500 mt-1">Monthly benefit at your claiming age (find yours at ssa.gov)</p>
              </div>
            )}
          </div>

          {/* Spouse SS (conditional) */}
          {hasSpouse && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Spouse Claiming Age: {income.spouseSocialSecurityAge ?? 67}
                </label>
                <input
                  type="range"
                  min={62}
                  max={70}
                  value={income.spouseSocialSecurityAge ?? 67}
                  onChange={(e) =>
                    updateIncome({ spouseSocialSecurityAge: Number(e.target.value) })
                  }
                  className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                />
                <div className="flex justify-between text-xs text-gray-400 mt-1">
                  <span>62</span>
                  <span>67</span>
                  <span>70</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Spouse Monthly Benefit
                </label>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCalcSpouseSS}
                      onChange={(e) =>
                        updateIncome({ spouseSSBenefit: e.target.checked ? null : 2000 })
                      }
                      className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                    />
                    Auto-calculate
                  </label>
                </div>
                {!autoCalcSpouseSS && (
                  <div className="relative mt-2">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                    <input
                      type="text"
                      value={
                        income.spouseSSBenefit !== null
                          ? formatCurrency(income.spouseSSBenefit)
                          : ''
                      }
                      onChange={(e) =>
                        updateIncome({ spouseSSBenefit: Math.max(0, parseCurrency(e.target.value)) })
                      }
                      className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* SS Benefit Reduction */}
        <div className="mt-5 pt-4 border-t border-gray-200">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Expected Benefit Reduction: {Math.round(assumptions.socialSecurityReduction * 100)}%
          </label>
          <input
            type="range"
            min={0}
            max={40}
            step={5}
            value={Math.round(assumptions.socialSecurityReduction * 100)}
            onChange={(e) =>
              updateAssumptions({ socialSecurityReduction: Number(e.target.value) / 100 })
            }
            className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between text-xs text-gray-400 mt-1">
            <span>0% (no cut)</span>
            <span>20% (CBO estimate)</span>
            <span>40%</span>
          </div>
          <p className="text-xs text-gray-400 mt-2">
            SS trust fund projected to be depleted by ~2033-2035. Without Congressional action, benefits could be cut ~20-25%. Set to 0% if you believe benefits will be maintained.
          </p>
        </div>
      </div>

      {/* Pension */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <Briefcase className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Pension</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Annual Pension Amount</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
              <input
                type="text"
                value={formatCurrency(income.pension)}
                onChange={(e) => updateIncome({ pension: Math.max(0, parseCurrency(e.target.value)) })}
                className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
            <p className="text-xs text-gray-500 mt-1">Leave at $0 if no pension</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Pension Start Age</label>
            <input
              type="number"
              min={personal.age}
              max={100}
              value={income.pensionStartAge}
              onChange={(e) => updateIncome({ pensionStartAge: Number(e.target.value) })}
              onBlur={(e) => {
                const v = Math.max(personal.age, Math.min(100, Number(e.target.value)));
                updateIncome({ pensionStartAge: v });
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
            <p className="text-xs text-gray-500 mt-1">Age when pension payments begin</p>
          </div>
        </div>
      </div>
    </div>
  );
}
