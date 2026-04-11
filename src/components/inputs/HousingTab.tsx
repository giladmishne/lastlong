'use client';

import { useEffect } from 'react';
import { usePlanStore } from '../../store/plan-store';
import { Home, ArrowDownRight } from 'lucide-react';

function formatCurrency(value: number): string {
  return value.toLocaleString('en-US');
}

function parseCurrency(raw: string): number {
  return Number(raw.replace(/[^0-9.-]/g, '')) || 0;
}

function CurrencyInput({
  label,
  value,
  onChange,
  helpText,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  helpText?: string;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
        <input
          type="text"
          value={formatCurrency(value)}
          onChange={(e) => onChange(Math.max(0, parseCurrency(e.target.value)))}
          className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
        />
      </div>
      {helpText && <p className="text-xs text-gray-500 mt-1">{helpText}</p>}
    </div>
  );
}

/**
 * Upsert a "Rent" expense category in the expenses list. If one already
 * exists, update its annual value; otherwise, add it as the first category.
 */
function useRentSync() {
  const categories = usePlanStore((s) => s.plan.expenses.categories);
  const updateExpenses = usePlanStore((s) => s.updateExpenses);

  /** Set the annual rent value in the expense categories. */
  const setRentExpense = (annualRent: number) => {
    const existingIdx = categories.findIndex(
      (c) => c.name === 'Rent',
    );

    let updated;
    if (existingIdx >= 0) {
      updated = categories.map((c, i) =>
        i === existingIdx ? { ...c, annual: annualRent } : c,
      );
    } else {
      updated = [{ name: 'Rent', annual: annualRent }, ...categories];
    }

    const newTotal = updated.reduce((sum, c) => sum + c.annual, 0);
    updateExpenses({ categories: updated, totalAnnual: newTotal });
  };

  /** Remove the "Rent" category when switching back to owning. */
  const removeRentExpense = () => {
    const updated = categories.filter((c) => c.name !== 'Rent');
    const newTotal = updated.reduce((sum, c) => sum + c.annual, 0);
    updateExpenses({ categories: updated, totalAnnual: newTotal });
  };

  const currentRentAnnual =
    categories.find((c) => c.name === 'Rent')?.annual ?? 0;

  return { setRentExpense, removeRentExpense, currentRentAnnual };
}

/** Compute monthly P&I payment from balance, annual rate, and years remaining. */
function computeMonthlyPayment(balance: number, annualRate: number, years: number): number {
  if (balance <= 0 || years <= 0) return 0;
  if (annualRate <= 0) return Math.round(balance / (years * 12));
  const r = annualRate / 12;
  const n = years * 12;
  return Math.round((balance * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));
}

export default function HousingTab() {
  const housing = usePlanStore((s) => s.plan.housing);
  const personal = usePlanStore((s) => s.plan.personal);
  const updateHousing = usePlanStore((s) => s.updateHousing);
  const { setRentExpense, removeRentExpense, currentRentAnnual } = useRentSync();

  // Derive monthly payment from balance, rate, and years
  const monthlyPayment = computeMonthlyPayment(
    housing.mortgageBalance,
    housing.mortgageRate,
    housing.mortgageYearsLeft,
  );

  // Keep the store in sync so the projection engine uses the right value
  useEffect(() => {
    if (monthlyPayment !== housing.monthlyMortgagePayment) {
      updateHousing({ monthlyMortgagePayment: monthlyPayment });
    }
  }, [monthlyPayment, housing.monthlyMortgagePayment, updateHousing]);

  const annualPropertyTax = Math.round(housing.homeValue * housing.propertyTaxRate);
  const annualMortgage = monthlyPayment * 12;
  const totalAnnualHousingCost = housing.ownsHome
    ? annualMortgage + annualPropertyTax + housing.homeInsurance + housing.maintenanceAnnual
    : 0;

  const monthlyRent = Math.round(currentRentAnnual / 12);

  return (
    <div className="space-y-6">
      {/* Own vs Rent Toggle */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <Home className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Housing Status</h3>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => {
              updateHousing({ ownsHome: true });
              removeRentExpense();
            }}
            className={`flex-1 py-3 px-4 rounded-lg border-2 text-sm font-medium transition-all ${
              housing.ownsHome
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
            }`}
          >
            Own / Mortgage
          </button>
          <button
            type="button"
            onClick={() => {
              updateHousing({ ownsHome: false });
              // Ensure a Rent category exists when switching to renter
              if (currentRentAnnual === 0) {
                setRentExpense(24000); // $2,000/mo default
              }
            }}
            className={`flex-1 py-3 px-4 rounded-lg border-2 text-sm font-medium transition-all ${
              !housing.ownsHome
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
            }`}
          >
            Rent
          </button>
        </div>
      </div>

      {/* Rent Input (only if renting) */}
      {!housing.ownsHome && (
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-5">Rent Details</h3>

          <div className="max-w-sm">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Monthly Rent
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
              <input
                type="text"
                value={formatCurrency(monthlyRent)}
                onChange={(e) => {
                  const monthly = Math.max(0, parseCurrency(e.target.value));
                  setRentExpense(monthly * 12);
                }}
                className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
            <p className="text-xs text-gray-500 mt-1">
              = ${formatCurrency(currentRentAnnual)}/year &mdash; automatically included in your expenses
            </p>
          </div>
        </div>
      )}

      {/* Home Details (only if owning) */}
      {housing.ownsHome && (
        <>
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-5">Home Details</h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <CurrencyInput
                label="Home Value"
                value={housing.homeValue}
                onChange={(v) => updateHousing({ homeValue: v })}
                helpText="Current market value estimate"
              />

              <CurrencyInput
                label="Mortgage Balance"
                value={housing.mortgageBalance}
                onChange={(v) => updateHousing({ mortgageBalance: v })}
                helpText="Remaining principal balance"
              />

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mortgage Rate</label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={15}
                    step={0.125}
                    value={parseFloat((housing.mortgageRate * 100).toFixed(3))}
                    onChange={(e) => {
                      updateHousing({ mortgageRate: Number(e.target.value) / 100 });
                    }}
                    onBlur={(e) => {
                      const v = Math.max(0, Math.min(15, Number(e.target.value)));
                      updateHousing({ mortgageRate: v / 100 });
                    }}
                    className="w-full px-3 py-2 pr-8 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Years Left on Mortgage</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={housing.mortgageYearsLeft}
                  onChange={(e) => updateHousing({ mortgageYearsLeft: Number(e.target.value) })}
                  onBlur={(e) => {
                    const v = Math.max(0, Math.min(40, Number(e.target.value)));
                    updateHousing({ mortgageYearsLeft: v });
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Monthly Payment (P&amp;I)</label>
                <div className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-800 font-mono">
                  ${formatCurrency(monthlyPayment)}
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Calculated from balance, rate &amp; term
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Property Tax Rate</label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step={0.05}
                    value={parseFloat((housing.propertyTaxRate * 100).toFixed(2))}
                    onChange={(e) => {
                      updateHousing({ propertyTaxRate: Number(e.target.value) / 100 });
                    }}
                    onBlur={(e) => {
                      const v = Math.max(0, Math.min(5, Number(e.target.value)));
                      updateHousing({ propertyTaxRate: v / 100 });
                    }}
                    className="w-full px-3 py-2 pr-8 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  = ${formatCurrency(annualPropertyTax)}/year
                </p>
              </div>

              <CurrencyInput
                label="Home Insurance (Annual)"
                value={housing.homeInsurance}
                onChange={(v) => updateHousing({ homeInsurance: v })}
              />

              <CurrencyInput
                label="Maintenance (Annual)"
                value={housing.maintenanceAnnual}
                onChange={(v) => updateHousing({ maintenanceAnnual: v })}
                helpText="Rule of thumb: 1-2% of home value"
              />
            </div>

            {/* Annual Housing Cost Summary */}
            <div className="mt-5 bg-gray-50 rounded-lg p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-700">Total Annual Housing Cost</span>
                <span className="text-lg font-bold text-blue-600">
                  ${formatCurrency(totalAnnualHousingCost)}
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2 text-xs text-gray-500">
                <span>Mortgage: ${formatCurrency(annualMortgage)}</span>
                <span>Property Tax: ${formatCurrency(annualPropertyTax)}</span>
                <span>Insurance: ${formatCurrency(housing.homeInsurance)}</span>
                <span>Maintenance: ${formatCurrency(housing.maintenanceAnnual)}</span>
              </div>
            </div>
          </div>

          {/* Downsize Plan */}
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <ArrowDownRight className="w-5 h-5 text-blue-600" />
                <h3 className="text-lg font-semibold text-gray-900">Downsize Plan</h3>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={housing.planToDownsize}
                  onChange={(e) => updateHousing({ planToDownsize: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-200 rounded-full peer peer-checked:bg-blue-600 peer-focus:ring-2 peer-focus:ring-blue-300 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
                <span className="ml-2 text-sm text-gray-600">
                  {housing.planToDownsize ? 'Yes' : 'No'}
                </span>
              </label>
            </div>

            {housing.planToDownsize ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Downsize Age</label>
                  <input
                    type="number"
                    min={personal.age + 1}
                    max={100}
                    value={housing.downsizeAge}
                    onChange={(e) => updateHousing({ downsizeAge: Number(e.target.value) })}
                    onBlur={(e) => {
                      const v = Math.max(personal.age + 1, Math.min(100, Number(e.target.value)));
                      updateHousing({ downsizeAge: v });
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">When you plan to sell and downsize</p>
                </div>

                <CurrencyInput
                  label="New Home Value"
                  value={housing.downsizeHomeValue}
                  onChange={(v) => updateHousing({ downsizeHomeValue: v })}
                  helpText="Cost of the smaller home"
                />

                <CurrencyInput
                  label="Net Proceeds"
                  value={housing.downsizeProceedsNet}
                  onChange={(v) => updateHousing({ downsizeProceedsNet: v })}
                  helpText="After selling costs, reinvested into portfolio"
                />

                <div className="md:col-span-2 lg:col-span-3 bg-blue-50 rounded-lg p-3">
                  <p className="text-sm text-blue-700">
                    Estimated equity at downsize:{' '}
                    <span className="font-semibold">
                      ${formatCurrency(Math.max(0, housing.homeValue - housing.mortgageBalance))}
                    </span>{' '}
                    (current). Actual amount will depend on appreciation and mortgage paydown.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                Toggle on if you plan to sell your home and move to a smaller/cheaper one in the
                future. The net proceeds get added to your investment portfolio.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
