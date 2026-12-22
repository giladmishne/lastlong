'use client';

import { usePlanStore } from '../../store/plan-store';
import { Home, ArrowDownRight } from 'lucide-react';
import {
  formatCurrency,
  CurrencyInput,
  IntegerInput,
  PercentInput,
  Toggle,
} from './fields';

// Share of the sale price lost to agent fees and closing costs, for the proceeds estimate
const SELLING_COST_RATE = 0.06;

export default function HousingTab() {
  const housing = usePlanStore((s) => s.plan.housing);
  const personal = usePlanStore((s) => s.plan.personal);
  const updateHousing = usePlanStore((s) => s.updateHousing);

  // Derived by the store's updateHousing from balance, rate, and years
  const monthlyPayment = housing.monthlyMortgagePayment;

  const annualPropertyTax = Math.round(housing.homeValue * housing.propertyTaxRate);
  const annualMortgage = monthlyPayment * 12;
  const totalAnnualHousingCost =
    annualMortgage + annualPropertyTax + housing.homeInsurance + housing.maintenanceAnnual;
  const estimatedDownsizeProceeds = Math.max(
    0,
    Math.round(
      housing.homeValue * (1 - SELLING_COST_RATE) -
        housing.mortgageBalance -
        housing.downsizeHomeValue,
    ),
  );

  return (
    <div className="space-y-6">
      {/* Own vs Rent Toggle */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <Home className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Housing Status</h3>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            aria-pressed={housing.ownsHome}
            onClick={() => updateHousing({ ownsHome: true })}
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
            aria-pressed={!housing.ownsHome}
            onClick={() =>
              updateHousing({
                ownsHome: false,
                annualRent: housing.annualRent || 24_000, // $2,000/mo default
              })
            }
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
        <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-5">Rent Details</h3>

          <div className="max-w-sm">
            <CurrencyInput
              label="Monthly Rent"
              value={Math.round((housing.annualRent / 12) * 100) / 100}
              onChange={(v) => updateHousing({ annualRent: v * 12 })}
              helpText={`= $${formatCurrency(Math.round(housing.annualRent))}/year in today's dollars. Rent continues in full after you retire.`}
            />
          </div>
        </div>
      )}

      {/* Home Details (only if owning) */}
      {housing.ownsHome && (
        <>
          <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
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

              <PercentInput
                label="Mortgage Rate"
                value={housing.mortgageRate}
                onChange={(v) => updateHousing({ mortgageRate: v })}
                min={0}
                max={15}
              />

              <IntegerInput
                label="Years Left on Mortgage"
                value={housing.mortgageYearsLeft}
                onChange={(v) => updateHousing({ mortgageYearsLeft: v })}
                min={0}
                max={40}
              />

              <div>
                <p className="text-sm font-medium text-gray-700 mb-1">Monthly Payment (P&amp;I)</p>
                <div className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-800 font-mono">
                  ${formatCurrency(monthlyPayment)}
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Calculated from balance, rate &amp; term
                </p>
              </div>

              <PercentInput
                label="Property Tax Rate"
                value={housing.propertyTaxRate}
                onChange={(v) => updateHousing({ propertyTaxRate: v })}
                min={0}
                max={5}
                helpText={`= $${formatCurrency(annualPropertyTax)}/year`}
              />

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
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 mt-2 text-xs text-gray-500">
                <span>Mortgage: ${formatCurrency(annualMortgage)}</span>
                <span>Property Tax: ${formatCurrency(annualPropertyTax)}</span>
                <span>Insurance: ${formatCurrency(housing.homeInsurance)}</span>
                <span>Maintenance: ${formatCurrency(housing.maintenanceAnnual)}</span>
              </div>
            </div>
          </div>

          {/* Downsize Plan */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <ArrowDownRight className="w-5 h-5 text-blue-600" />
                <h3 className="text-lg font-semibold text-gray-900">Downsize Plan</h3>
              </div>
              <Toggle
                label="Plan to downsize"
                checked={housing.planToDownsize}
                onChange={(v) => updateHousing({ planToDownsize: v })}
              />
            </div>

            {housing.planToDownsize ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <IntegerInput
                  label="Downsize Age"
                  value={housing.downsizeAge}
                  onChange={(v) => updateHousing({ downsizeAge: v })}
                  min={personal.age}
                  max={100}
                  helpText="When you plan to sell and downsize"
                  warning={
                    housing.downsizeAge < personal.age
                      ? 'In the past: the proceeds are ignored and your costs use the new home value'
                      : undefined
                  }
                />

                <CurrencyInput
                  label="New Home Value"
                  value={housing.downsizeHomeValue}
                  onChange={(v) => updateHousing({ downsizeHomeValue: v })}
                  helpText="Cost of the smaller home, in today's dollars"
                />

                <CurrencyInput
                  label="Net Proceeds"
                  value={housing.downsizeProceedsNet}
                  onChange={(v) => updateHousing({ downsizeProceedsNet: v })}
                  helpText="Today's dollars left to invest after selling costs, paying off the mortgage and buying the new home"
                />

                <div className="md:col-span-2 lg:col-span-3 bg-blue-50 rounded-lg p-3">
                  <p className="text-sm text-blue-700">
                    At today&apos;s values, about{' '}
                    <span className="font-semibold">
                      ${formatCurrency(estimatedDownsizeProceeds)}
                    </span>{' '}
                    would be left: home value less {SELLING_COST_RATE * 100}% selling costs, the
                    mortgage balance and the new home. A mortgage you pay down before then leaves
                    more.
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
