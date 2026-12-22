'use client';

import { usePlanStore } from '../../store/plan-store';
import type { Assumptions } from '../../engine/types';
import { Settings, TrendingUp, PieChart, ArrowDownRight, BarChart3, HeartPulse } from 'lucide-react';
import { CheckboxInput, SelectInput, SliderInput, Toggle } from './fields';

/** Percent for a label or slider, without floating-point noise. */
function toPercent(fraction: number): number {
  return parseFloat((fraction * 100).toFixed(2));
}

export default function AssumptionsTab() {
  const assumptions = usePlanStore((s) => s.plan.assumptions);
  const personal = usePlanStore((s) => s.plan.personal);
  const updateAssumptions = usePlanStore((s) => s.updateAssumptions);

  const withdrawalStrategies: { value: Assumptions['withdrawalStrategy']; label: string; desc: string }[] = [
    { value: 'constant', label: 'Constant Dollar', desc: 'Spend your modeled retirement expenses, adjusted for inflation each year' },
    { value: 'percentOfPortfolio', label: '% of Portfolio', desc: 'Discretionary spending = withdrawal rate × each year’s portfolio balance; fixed costs stay as planned' },
    { value: 'guardrails', label: 'Guardrails', desc: 'Inflation-adjusted spending, cut or raised 10% when your withdrawal rate drifts 20% from its starting level' },
    { value: 'vpw', label: 'VPW', desc: 'Spend the portfolio down over your remaining years — the spending percentage rises with age' },
  ];

  const simulationMethods: { value: Assumptions['simulationMethod']; label: string; desc: string }[] = [
    { value: 'fixed', label: 'Fixed Returns', desc: 'Single deterministic path using your assumed return rate' },
    { value: 'monteCarlo', label: 'Monte Carlo', desc: 'Many randomized return sequences for probability analysis' },
  ];

  const monteCarloOptions = [1000, 5000, 10000, 25000];

  const usesWithdrawalRate = assumptions.withdrawalStrategy === 'percentOfPortfolio';

  return (
    <div className="space-y-6">
      {/* Return Rates */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <TrendingUp className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Return Rates</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <SliderInput
            label={`Nominal Return Rate: ${toPercent(assumptions.nominalReturnRate)}%`}
            min={3}
            max={12}
            step={0.25}
            value={toPercent(assumptions.nominalReturnRate)}
            onChange={(v) => updateAssumptions({ nominalReturnRate: v / 100 })}
            marks={['3% (conservative)', '7% (historical avg)', '12% (aggressive)']}
            helpText="S&P 500 nominal total return: ~10% (last 30yr), ~13% (last 10yr), ~10.5% (last 20yr). After inflation: ~7% long-term average."
          />

          <div className="space-y-3">
            <CheckboxInput
              label="Use conservative returns for planning"
              checked={assumptions.useConservativeReturns}
              onChange={(v) => updateAssumptions({ useConservativeReturns: v })}
            />
            {assumptions.useConservativeReturns && (
              <SliderInput
                label={`Conservative Rate: ${toPercent(assumptions.conservativeReturnRate)}%`}
                min={2}
                max={8}
                step={0.25}
                value={toPercent(assumptions.conservativeReturnRate)}
                onChange={(v) => updateAssumptions({ conservativeReturnRate: v / 100 })}
                marks={['2%', '5%', '8%']}
              />
            )}
          </div>
        </div>
      </div>

      {/* Inflation */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <BarChart3 className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Inflation</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <SliderInput
            label={`General Inflation: ${toPercent(assumptions.inflationRate)}%`}
            min={1}
            max={6}
            step={0.25}
            value={toPercent(assumptions.inflationRate)}
            onChange={(v) => updateAssumptions({ inflationRate: v / 100 })}
            marks={['1% (low)', '3% (long-term avg)', '6% (high)']}
            helpText="US CPI average: ~2.5% (last 20yr), ~3.2% (last 10yr includes 2021-22 spike), ~2.9% (long-term 1926-2024)."
          />

          <SliderInput
            label={`Healthcare Inflation: ${toPercent(assumptions.healthcareInflationRate)}%`}
            min={3}
            max={8}
            step={0.25}
            value={toPercent(assumptions.healthcareInflationRate)}
            onChange={(v) => updateAssumptions({ healthcareInflationRate: v / 100 })}
            marks={['3%', '5.5% (historical)', '8%']}
            helpText="Medical CPI has averaged ~4-5.5% over the last 20 years, consistently outpacing general inflation."
          />
        </div>
      </div>

      {/* Healthcare Coverage */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <HeartPulse className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Healthcare Coverage</h3>
        </div>

        <div className="space-y-2">
          <CheckboxInput
            label="Assume Medicaid covers years with very low income"
            checked={assumptions.assumeMedicaid}
            onChange={(v) => updateAssumptions({ assumeMedicaid: v })}
          />
          <p className="text-xs text-gray-500">
            Applies before 65, in years when income is too low for ACA subsidies. When off, those
            years pay the full premium. From January 2027 many expansion states require work for ages
            19 to 64, and people denied Medicaid for this cannot get ACA subsidies.
          </p>
        </div>
      </div>

      {/* Asset Allocation */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <PieChart className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Asset Allocation</h3>
        </div>

        <div className="space-y-4">
          <div>
            <SliderInput
              label={`Stocks: ${Math.round(assumptions.stockAllocation * 100)}% / Bonds: ${Math.round((1 - assumptions.stockAllocation) * 100)}%`}
              min={0}
              max={100}
              value={Math.round(assumptions.stockAllocation * 100)}
              onChange={(v) => updateAssumptions({ stockAllocation: v / 100 })}
              marks={['0% stocks', '50/50', '100% stocks']}
            />

            {/* Visual bar */}
            <div className="flex h-4 rounded-full overflow-hidden mt-3 border border-gray-200">
              <div
                className="bg-blue-500 transition-all"
                style={{ width: `${assumptions.stockAllocation * 100}%` }}
              />
              <div
                className="bg-green-400 transition-all"
                style={{ width: `${(1 - assumptions.stockAllocation) * 100}%` }}
              />
            </div>
            <div className="flex justify-between text-xs mt-1">
              <span className="text-blue-600">Stocks {Math.round(assumptions.stockAllocation * 100)}%</span>
              <span className="text-green-600">Bonds {Math.round((1 - assumptions.stockAllocation) * 100)}%</span>
            </div>
          </div>

          {/* Glide Path */}
          <div className="border-t border-gray-200 pt-4">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <ArrowDownRight className="w-4 h-4 shrink-0 text-gray-500" />
                <span className="text-sm font-medium text-gray-700">Glide Path (reduce stocks over time)</span>
              </div>
              <Toggle
                label="Use a glide path"
                checked={assumptions.useGlidePath}
                onChange={(v) => updateAssumptions({ useGlidePath: v })}
              />
            </div>

            {assumptions.useGlidePath && (
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 mb-3">
                  Starts from your stock allocation above at retirement and glides down to the end allocation.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <SliderInput
                    label={`End: ${Math.round(assumptions.glidePathEndStocks * 100)}% stocks`}
                    min={10}
                    max={80}
                    value={Math.round(assumptions.glidePathEndStocks * 100)}
                    onChange={(v) => updateAssumptions({ glidePathEndStocks: v / 100 })}
                  />
                  <SliderInput
                    label={`Over ${assumptions.glidePathYears} years`}
                    min={5}
                    max={40}
                    value={assumptions.glidePathYears}
                    onChange={(v) => updateAssumptions({ glidePathYears: v })}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Withdrawal Strategy */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <ArrowDownRight className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Withdrawal Strategy</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
          {withdrawalStrategies.map((strat) => (
            <button
              key={strat.value}
              type="button"
              aria-pressed={assumptions.withdrawalStrategy === strat.value}
              onClick={() => updateAssumptions({ withdrawalStrategy: strat.value })}
              className={`text-left p-3 rounded-lg border-2 transition-all ${
                assumptions.withdrawalStrategy === strat.value
                  ? 'border-blue-600 bg-blue-50'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className="text-sm font-medium text-gray-900">{strat.label}</div>
              <div className="text-xs text-gray-500 mt-0.5">{strat.desc}</div>
            </button>
          ))}
        </div>

        <SliderInput
          label={`${usesWithdrawalRate ? 'Withdrawal Rate' : 'Withdrawal Rate for Your FI Number'}: ${toPercent(assumptions.withdrawalRate)}%`}
          min={2}
          max={6}
          step={0.25}
          value={toPercent(assumptions.withdrawalRate)}
          onChange={(v) => updateAssumptions({ withdrawalRate: v / 100 })}
          marks={['2% (very safe)', '4% (traditional)', '6% (aggressive)']}
          helpText={
            <>
              {usesWithdrawalRate
                ? 'Sets your flexible spending each year and your FI number (yearly spending ÷ this rate). '
                : 'Only sets your FI number (yearly spending ÷ this rate). It does not change spending with the strategy you chose. '}
              The 4% rule (Trinity Study) targets 30yr horizons. For early retirees (40-60yr
              horizons), 3.25-3.5% is safer per ERN research.
            </>
          }
        />
      </div>

      {/* Simulation Method */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <Settings className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Simulation Settings</h3>
        </div>

        <div className="space-y-5">
          {/* Method */}
          <fieldset>
            <legend className="text-sm font-medium text-gray-700 mb-2">Simulation Method</legend>
            <div className="grid grid-cols-2 gap-2">
              {simulationMethods.map((method) => (
                <label
                  key={method.value}
                  className={`flex flex-col items-center p-3 rounded-lg border-2 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-blue-300 ${
                    assumptions.simulationMethod === method.value
                      ? 'border-blue-600 bg-blue-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="simulationMethod"
                    value={method.value}
                    checked={assumptions.simulationMethod === method.value}
                    onChange={(e) =>
                      updateAssumptions({
                        simulationMethod: e.target.value as Assumptions['simulationMethod'],
                      })
                    }
                    className="sr-only"
                  />
                  <span className="text-sm font-medium text-gray-900">{method.label}</span>
                  <span className="text-xs text-gray-500 text-center mt-0.5">{method.desc}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {assumptions.simulationMethod === 'monteCarlo' && (
            <div className="max-w-xs">
              <SelectInput
                label="Monte Carlo Trials"
                value={assumptions.monteCarloTrials}
                options={monteCarloOptions.map((n) => ({
                  value: n,
                  label: `${n.toLocaleString()} trials`,
                }))}
                onChange={(monteCarloTrials) => updateAssumptions({ monteCarloTrials })}
                helpText="More trials = more accurate but slower. 10,000 is a good balance."
              />
            </div>
          )}

          <SliderInput
            label={`Target Retirement Age: ${assumptions.targetRetirementAge}`}
            min={personal.age}
            max={100}
            value={assumptions.targetRetirementAge}
            onChange={(v) => updateAssumptions({ targetRetirementAge: v })}
            marks={[`${personal.age} (now)`, '100']}
          />
        </div>
      </div>
    </div>
  );
}
