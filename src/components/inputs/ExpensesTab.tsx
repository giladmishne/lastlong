'use client';

import { useState } from 'react';
import { usePlanStore } from '../../store/plan-store';
import type { ExpenseCategory } from '../../engine/types';
import { Receipt, Plus, Trash2, Edit2, Check, X } from 'lucide-react';
import { formatCurrency, parseCurrency } from './fields';

function formatCompact(n: number): string {
  if (n >= 1000) return `$${Math.round(n / 1000)}k`;
  return `$${n}`;
}

// Mirrors the engine's skip check in projection.ts: these categories are
// ignored there because healthcare costs (ACA/Medicare premiums, healthcare
// inflation) are modeled separately from the Assumptions inputs.
function isHealthcareCategory(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('healthcare') || n.includes('health care');
}

// Annual ranges: [LCOL, HCOL] for common expense categories
const TYPICAL_RANGES: Record<string, [number, number]> = {
  'Groceries & Household': [9000, 24000],
  'Dining Out': [2400, 15000],
  'Transportation': [6000, 18000],
  'Healthcare': [6000, 20000],
  'Utilities': [2400, 7200],
  'Internet & Phone': [2400, 4800],
  'Clothing': [1500, 8000],
  'Entertainment & Streaming': [1200, 6000],
  'Personal Care': [1200, 5000],
  'Travel (Domestic)': [2000, 10000],
  'Travel (International)': [3000, 20000],
  'Gifts & Holidays': [1500, 6000],
  'Charitable Giving': [500, 10000],
  'Gym & Fitness': [600, 5000],
  'Professional Fees': [300, 3000],
  'Miscellaneous': [2000, 10000],
  'Rent': [6000, 36000],
  'Pet Care': [1000, 4000],
  'Childcare': [6000, 30000],
  'Education': [2000, 15000],
  'Insurance (Non-Health)': [2000, 8000],
};

export default function ExpensesTab() {
  const expenses = usePlanStore((s) => s.plan.expenses);
  const updateExpenses = usePlanStore((s) => s.updateExpenses);

  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [newName, setNewName] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const useOverride = expenses.retirementSpendingOverride !== null;

  const totalAnnual = expenses.categories.reduce((sum, c) => sum + c.annual, 0);

  function updateCategory(idx: number, patch: Partial<ExpenseCategory>) {
    const updated = expenses.categories.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    const newTotal = updated.reduce((sum, c) => sum + c.annual, 0);
    updateExpenses({ categories: updated, totalAnnual: newTotal });
  }

  function removeCategory(idx: number) {
    const updated = expenses.categories.filter((_, i) => i !== idx);
    const newTotal = updated.reduce((sum, c) => sum + c.annual, 0);
    updateExpenses({ categories: updated, totalAnnual: newTotal });
    // Keep the in-progress edit pointing at the same row after indices shift
    if (editIdx !== null) {
      if (idx === editIdx) setEditIdx(null);
      else if (idx < editIdx) setEditIdx(editIdx - 1);
    }
  }

  function addCategory() {
    if (!newName || !newAmount) return;
    const cat: ExpenseCategory = { name: newName, annual: Math.max(0, parseCurrency(newAmount)) };
    const updated = [...expenses.categories, cat];
    const newTotal = updated.reduce((sum, c) => sum + c.annual, 0);
    updateExpenses({ categories: updated, totalAnnual: newTotal });
    setNewName('');
    setNewAmount('');
  }

  function startEdit(idx: number) {
    setEditIdx(idx);
    setEditName(expenses.categories[idx].name);
    setEditAmount(formatCurrency(expenses.categories[idx].annual));
  }

  function saveEdit() {
    if (editIdx === null) return;
    updateCategory(editIdx, { name: editName, annual: Math.max(0, parseCurrency(editAmount)) });
    setEditIdx(null);
  }

  function cancelEdit() {
    setEditIdx(null);
  }

  return (
    <div className="space-y-6">
      {/* Expense Categories */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-blue-600" />
            <h3 className="text-lg font-semibold text-gray-900">Annual Expenses</h3>
          </div>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          All amounts in today&apos;s dollars &mdash; automatically inflation-adjusted each year in the projection.
          Excludes housing costs (mortgage, rent, property tax), which are in the Housing tab.
        </p>

        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-gray-600">Category</th>
                <th className="text-right px-4 py-2.5 font-medium text-gray-600 w-40">Annual</th>
                <th className="text-right px-4 py-2.5 font-medium text-gray-600 w-32">Monthly</th>
                <th className="text-center px-3 py-2.5 font-medium text-gray-400 w-32 text-xs">LCOL–HCOL range</th>
                <th className="w-20" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {expenses.categories.map((cat, idx) => (
                <tr key={cat.name} className="hover:bg-gray-50">
                  {editIdx === idx ? (
                    <>
                      <td className="px-4 py-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-blue-500 outline-none"
                        />
                      </td>
                      <td className="px-4 py-2">
                        <div className="relative">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs">$</span>
                          <input
                            type="text"
                            value={editAmount}
                            onChange={(e) => setEditAmount(e.target.value)}
                            className="w-full pl-5 pr-2 py-1 border border-gray-300 rounded text-sm text-right focus:ring-1 focus:ring-blue-500 outline-none"
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2 text-right text-gray-400">
                        ${formatCurrency(Math.round(parseCurrency(editAmount) / 12))}
                      </td>
                      <td className="px-3 py-2 text-center text-xs text-gray-400 font-mono">
                        {TYPICAL_RANGES[editName]
                          ? `${formatCompact(TYPICAL_RANGES[editName][0])}–${formatCompact(TYPICAL_RANGES[editName][1])}`
                          : '—'}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <div className="flex gap-1 justify-end">
                          <button
                            type="button"
                            onClick={saveEdit}
                            className="p-1 text-green-600 hover:text-green-700"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={cancelEdit}
                            className="p-1 text-gray-400 hover:text-gray-600"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-4 py-2 text-gray-800">
                        {cat.name}
                        {isHealthcareCategory(cat.name) && (
                          <span className="block text-xs text-gray-400">
                            Modeled separately &mdash; see Assumptions
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-gray-800">
                        ${formatCurrency(cat.annual)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-gray-400">
                        ${formatCurrency(Math.round(cat.annual / 12))}
                      </td>
                      <td className="px-3 py-2 text-center text-xs text-gray-400 font-mono">
                        {TYPICAL_RANGES[cat.name]
                          ? `${formatCompact(TYPICAL_RANGES[cat.name][0])}–${formatCompact(TYPICAL_RANGES[cat.name][1])}`
                          : '—'}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {!isHealthcareCategory(cat.name) && (
                          <div className="flex gap-1 justify-end">
                            <button
                              type="button"
                              onClick={() => startEdit(idx)}
                              className="p-1 text-gray-400 hover:text-blue-600 transition-colors"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeCategory(idx)}
                              className="p-1 text-gray-400 hover:text-red-600 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-gray-50 border-t-2 border-gray-200">
              <tr>
                <td className="px-4 py-3 font-semibold text-gray-900">Total</td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-gray-900">
                  ${formatCurrency(totalAnnual)}
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-gray-500">
                  ${formatCurrency(Math.round(totalAnnual / 12))}
                </td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Add Category */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Category Name</label>
            <input
              type="text"
              placeholder="e.g., Pet Care"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Annual Amount</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
              <input
                type="text"
                placeholder="3,000"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={addCategory}
            disabled={!newName || !newAmount}
            className="flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            Add Category
          </button>
        </div>
      </div>

      {/* Retirement Spending */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Retirement Spending</h3>
        <p className="text-sm text-gray-500 mb-4">
          How much of your current spending will you need in retirement? Most people spend 70-90% of
          pre-retirement levels.
        </p>

        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="retirementSpending"
                checked={!useOverride}
                onChange={() => updateExpenses({ retirementSpendingOverride: null })}
                className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">Percentage of current spending</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="retirementSpending"
                checked={useOverride}
                onChange={() =>
                  updateExpenses({ retirementSpendingOverride: Math.round(totalAnnual * 0.85) })
                }
                className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">Specific dollar amount</span>
            </label>
          </div>

          {!useOverride ? (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Retirement Spending: {expenses.retirementSpendingPercent}% of current
              </label>
              <input
                type="range"
                min={0}
                max={150}
                value={expenses.retirementSpendingPercent}
                onChange={(e) => {
                  const v = Math.max(0, Math.min(150, Number(e.target.value)));
                  updateExpenses({ retirementSpendingPercent: v });
                }}
                className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
              />
              <div className="flex justify-between text-xs text-gray-400 mt-1">
                <span>0%</span>
                <span>85% (typical)</span>
                <span>150%</span>
              </div>
              <p className="text-sm text-gray-600 mt-2">
                = ${formatCurrency(Math.round(totalAnnual * (expenses.retirementSpendingPercent / 100)))}/year in retirement
              </p>
            </div>
          ) : (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Annual Retirement Spending (excluding healthcare)
              </label>
              <div className="relative max-w-xs">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
                <input
                  type="text"
                  value={
                    expenses.retirementSpendingOverride !== null
                      ? formatCurrency(expenses.retirementSpendingOverride)
                      : ''
                  }
                  onChange={(e) =>
                    updateExpenses({ retirementSpendingOverride: Math.max(0, parseCurrency(e.target.value)) })
                  }
                  className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">
                That&apos;s {totalAnnual > 0 ? Math.round(((expenses.retirementSpendingOverride ?? 0) / totalAnnual) * 100) : 0}%
                of current spending. Modeled healthcare costs are added on top.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
