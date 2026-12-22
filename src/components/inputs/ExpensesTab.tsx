'use client';

import { useState } from 'react';
import { usePlanStore } from '../../store/plan-store';
import type { ExpenseCategory } from '../../engine/types';
import { Receipt, Plus, Edit2, Check } from 'lucide-react';
import { CurrencyInput, DeleteButton, formatCurrency, SliderInput, TextInput } from './fields';

function formatCompact(n: number): string {
  if (n >= 1000) return `$${Math.round(n / 1000)}k`;
  return `$${n}`;
}

// Mirrors the engine's check in projection.ts: these categories are what the
// household pays while someone works; healthcare in retirement is separate.
function isHealthcareCategory(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('healthcare') || n.includes('health care');
}

// Annual ranges: [LCOL, HCOL] for common expense categories
const TYPICAL_RANGES: Record<string, [number, number]> = {
  'Groceries & Household': [9000, 24000],
  'Dining Out': [2400, 15000],
  'Transportation': [6000, 18000],
  'Healthcare': [2000, 12000],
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
  'Pet Care': [1000, 4000],
  'Childcare': [6000, 30000],
  'Education': [2000, 15000],
  'Insurance (Non-Health)': [2000, 8000],
};

function typicalRange(name: string): string {
  const range = TYPICAL_RANGES[name];
  return range ? `${formatCompact(range[0])}–${formatCompact(range[1])}` : '—';
}

export default function ExpensesTab() {
  const expenses = usePlanStore((s) => s.plan.expenses);
  const updateExpenses = usePlanStore((s) => s.updateExpenses);

  const [editIdx, setEditIdx] = useState<number | null>(null);

  const totalAnnual = expenses.categories.reduce((sum, c) => sum + c.annual, 0);
  // What the retirement spending inputs apply to
  const totalExcludingHealthcare = expenses.categories
    .filter((c) => !isHealthcareCategory(c.name))
    .reduce((sum, c) => sum + c.annual, 0);
  const percentSpending = Math.round(
    totalExcludingHealthcare * (expenses.retirementSpendingPercent / 100),
  );

  function setCategories(categories: ExpenseCategory[]) {
    updateExpenses({ categories, totalAnnual: categories.reduce((sum, c) => sum + c.annual, 0) });
  }

  function updateCategory(idx: number, patch: Partial<ExpenseCategory>) {
    setCategories(expenses.categories.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  }

  function removeCategory(idx: number) {
    setCategories(expenses.categories.filter((_, i) => i !== idx));
    // Keep the in-progress edit pointing at the same row after indices shift
    if (editIdx !== null) {
      if (idx === editIdx) setEditIdx(null);
      else if (idx < editIdx) setEditIdx(editIdx - 1);
    }
  }

  function addCategory() {
    setCategories([...expenses.categories, { name: '', annual: 0 }]);
    setEditIdx(expenses.categories.length);
  }

  return (
    <div className="space-y-6">
      {/* Expense Categories */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-2">
          <Receipt className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Annual Expenses</h3>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          What your household spends today, in today&apos;s dollars. Amounts grow with inflation in
          the projection. Leave out housing costs (rent, mortgage, property tax): they are in the
          Housing tab.
        </p>

        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-2 sm:px-4 py-2.5 font-medium text-gray-600">Category</th>
                <th className="text-right px-2 sm:px-4 py-2.5 font-medium text-gray-600 sm:w-40">Annual</th>
                <th className="hidden sm:table-cell text-right px-4 py-2.5 font-medium text-gray-600 w-32">Monthly</th>
                <th className="hidden sm:table-cell text-center px-3 py-2.5 font-medium text-gray-500 w-32 text-xs">LCOL–HCOL range</th>
                <th className="w-20">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {expenses.categories.map((cat, idx) =>
                editIdx === idx ? (
                  <tr key={idx}>
                    <td colSpan={5} className="px-2 sm:px-4 py-2 bg-blue-50">
                      <div className="flex items-start gap-2">
                        <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <TextInput
                            label="Category Name"
                            hideLabel
                            value={cat.name}
                            onChange={(name) => updateCategory(idx, { name })}
                            placeholder="e.g., Pet Care"
                          />
                          <CurrencyInput
                            label="Annual Amount"
                            hideLabel
                            value={cat.annual}
                            onChange={(annual) => updateCategory(idx, { annual })}
                          />
                        </div>
                        <button
                          type="button"
                          aria-label="Done editing"
                          title="Done editing"
                          onClick={() => setEditIdx(null)}
                          className="p-2 text-green-600 hover:text-green-700"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="px-2 sm:px-4 py-1 text-gray-800">
                      {cat.name || 'Unnamed'}
                      {isHealthcareCategory(cat.name) && (
                        <span className="block text-xs text-gray-500">Only while working</span>
                      )}
                    </td>
                    <td className="px-2 sm:px-4 py-1 text-right font-mono text-gray-800">
                      ${formatCurrency(cat.annual)}
                    </td>
                    <td className="hidden sm:table-cell px-4 py-1 text-right font-mono text-gray-500">
                      ${formatCurrency(Math.round(cat.annual / 12))}
                    </td>
                    <td className="hidden sm:table-cell px-3 py-1 text-center text-xs text-gray-500 font-mono">
                      {typicalRange(cat.name)}
                    </td>
                    <td className="py-1 pr-1">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          aria-label={`Edit ${cat.name || 'unnamed category'}`}
                          title="Edit"
                          onClick={() => setEditIdx(idx)}
                          className="p-2 text-gray-400 hover:text-blue-600 transition-colors"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <DeleteButton
                          label={`Delete ${cat.name || 'unnamed category'}`}
                          onClick={() => removeCategory(idx)}
                        />
                      </div>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
            <tfoot className="bg-gray-50 border-t-2 border-gray-200">
              <tr>
                <td className="px-2 sm:px-4 py-3 font-semibold text-gray-900">Total while working</td>
                <td className="px-2 sm:px-4 py-3 text-right font-mono font-semibold text-gray-900">
                  ${formatCurrency(totalAnnual)}
                </td>
                <td className="hidden sm:table-cell px-4 py-3 text-right font-mono font-semibold text-gray-500">
                  ${formatCurrency(Math.round(totalAnnual / 12))}
                </td>
                <td className="hidden sm:table-cell" />
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-xs text-gray-500 mt-2">
          Healthcare here is what your household pays while anyone is working: your share of employer
          premiums plus out-of-pocket costs. Healthcare in retirement is set below.
        </p>

        <button
          type="button"
          onClick={addCategory}
          className="mt-4 flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
        >
          <Plus className="w-4 h-4" />
          Add Category
        </button>
      </div>

      {/* Retirement Spending */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Retirement Spending</h3>
        <p className="text-sm text-gray-500 mb-4">
          How much of your current spending will you need in retirement? Most people spend 70-90% of
          pre-retirement levels. Housing and healthcare are added on top, so leave them out here.
        </p>

        <div className="space-y-4">
          <div
            role="radiogroup"
            aria-label="Retirement spending method"
            className="flex flex-wrap items-center gap-x-4 gap-y-2"
          >
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="retirementSpending"
                checked={expenses.retirementSpendingOverride === null}
                onChange={() => updateExpenses({ retirementSpendingOverride: null })}
                className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">Percentage of current spending</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="retirementSpending"
                checked={expenses.retirementSpendingOverride !== null}
                onChange={() => updateExpenses({ retirementSpendingOverride: percentSpending })}
                className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">Specific dollar amount</span>
            </label>
          </div>

          {expenses.retirementSpendingOverride === null ? (
            <div>
              <SliderInput
                label={`Retirement Spending: ${expenses.retirementSpendingPercent}% of current`}
                min={0}
                max={150}
                value={expenses.retirementSpendingPercent}
                onChange={(v) => updateExpenses({ retirementSpendingPercent: v })}
                marks={['0%', '75%', '150%']}
              />
              <p className="text-sm text-gray-600 mt-2">
                = ${formatCurrency(percentSpending)}/year in retirement, plus housing and healthcare
              </p>
            </div>
          ) : (
            <div className="max-w-sm">
              <CurrencyInput
                label="Annual Retirement Spending (excluding housing and healthcare)"
                value={expenses.retirementSpendingOverride}
                onChange={(v) => updateExpenses({ retirementSpendingOverride: v })}
                helpText={
                  totalExcludingHealthcare > 0
                    ? `Today's dollars. That's ${Math.round((expenses.retirementSpendingOverride / totalExcludingHealthcare) * 100)}% of the $${formatCurrency(totalExcludingHealthcare)} you spend now without healthcare.`
                    : "Today's dollars"
                }
              />
            </div>
          )}

          <div className="max-w-sm pt-4 border-t border-gray-200">
            <CurrencyInput
              label="Annual Healthcare in Retirement (optional)"
              optional
              value={expenses.retirementHealthcareOverride}
              onChange={(v) => updateExpenses({ retirementHealthcareOverride: v })}
              placeholder="Estimated for you"
              helpText="Leave empty to have it estimated: marketplace (ACA) coverage before 65, Medicare after. Or enter a yearly household amount in today's dollars to use instead."
            />
          </div>
        </div>
      </div>
    </div>
  );
}
