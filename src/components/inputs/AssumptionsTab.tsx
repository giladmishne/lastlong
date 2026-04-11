'use client';

import { usePlanStore } from '../../store/plan-store';
import type { Assumptions } from '../../engine/types';
import { Settings, TrendingUp, PieChart, ArrowDownRight, BarChart3, Target } from 'lucide-react';

export default function AssumptionsTab() {
  const assumptions = usePlanStore((s) => s.plan.assumptions);
  const personal = usePlanStore((s) => s.plan.personal);
  const updateAssumptions = usePlanStore((s) => s.updateAssumptions);

  const withdrawalStrategies: { value: Assumptions['withdrawalStrategy']; label: string; desc: string }[] = [
    { value: 'constant', label: 'Constant Dollar', desc: 'Withdraw a fixed inflation-adjusted amount each year' },
    { value: 'percentOfPortfolio', label: '% of Portfolio', desc: 'Withdraw a fixed percentage of current balance' },
    { value: 'guardrails', label: 'Guardrails', desc: 'Adjust spending up/down based on portfolio performance' },
    { value: 'vpw', label: 'VPW', desc: 'Variable Percentage Withdrawal based on age and balance' },
  ];

  const simulationMethods: { value: Assumptions['simulationMethod']; label: string; desc: string }[] = [
    { value: 'fixed', label: 'Fixed Returns', desc: 'Single deterministic path using your assumed return rate' },
    { value: 'monteCarlo', label: 'Monte Carlo', desc: '10,000 randomized return sequences for probability analysis' },
  ];

  const monteCarloOptions = [1000, 5000, 10000, 25000];

  return (
    <div className="space-y-6">
      {/* Return Rates */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <TrendingUp className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Return Rates</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nominal Return Rate: {parseFloat((assumptions.nominalReturnRate * 100).toFixed(2))}%
            </label>
            <input
              type="range"
              min={3}
              max={12}
              step={0.25}
              value={assumptions.nominalReturnRate * 100}
              onChange={(e) =>
                updateAssumptions({ nominalReturnRate: Number(e.target.value) / 100 })
              }
              className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>3% (conservative)</span>
              <span>7% (historical avg)</span>
              <span>12% (aggressive)</span>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              S&amp;P 500 nominal total return: ~10% (last 30yr), ~13% (last 10yr), ~10.5% (last 20yr).
              After inflation: ~7% long-term average.
            </p>
          </div>

          <div>
            <div className="flex items-center gap-3 mb-2">
              <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assumptions.useConservativeReturns}
                  onChange={(e) =>
                    updateAssumptions({ useConservativeReturns: e.target.checked })
                  }
                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
                Use conservative returns for planning
              </label>
            </div>
            {assumptions.useConservativeReturns && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Conservative Rate: {parseFloat((assumptions.conservativeReturnRate * 100).toFixed(2))}%
                </label>
                <input
                  type="range"
                  min={2}
                  max={8}
                  step={0.25}
                  value={assumptions.conservativeReturnRate * 100}
                  onChange={(e) =>
                    updateAssumptions({ conservativeReturnRate: Number(e.target.value) / 100 })
                  }
                  className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                />
                <div className="flex justify-between text-xs text-gray-400 mt-1">
                  <span>2%</span>
                  <span>5%</span>
                  <span>8%</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inflation */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <BarChart3 className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Inflation</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              General Inflation: {parseFloat((assumptions.inflationRate * 100).toFixed(2))}%
            </label>
            <input
              type="range"
              min={1}
              max={6}
              step={0.25}
              value={assumptions.inflationRate * 100}
              onChange={(e) =>
                updateAssumptions({ inflationRate: Number(e.target.value) / 100 })
              }
              className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>1% (low)</span>
              <span>3% (Fed target)</span>
              <span>6% (high)</span>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              US CPI average: ~2.5% (last 20yr), ~3.2% (last 10yr includes 2021-22 spike), ~2.9% (long-term 1926-2024).
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Healthcare Inflation: {parseFloat((assumptions.healthcareInflationRate * 100).toFixed(2))}%
            </label>
            <input
              type="range"
              min={3}
              max={8}
              step={0.25}
              value={assumptions.healthcareInflationRate * 100}
              onChange={(e) =>
                updateAssumptions({ healthcareInflationRate: Number(e.target.value) / 100 })
              }
              className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>3%</span>
              <span>5.5% (historical)</span>
              <span>8%</span>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              Medical CPI has averaged ~4-5.5% over the last 20 years, consistently outpacing general inflation.
            </p>
          </div>
        </div>
      </div>

      {/* Asset Allocation */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <PieChart className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Asset Allocation</h3>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Stocks: {Math.round(assumptions.stockAllocation * 100)}% / Bonds:{' '}
              {Math.round((1 - assumptions.stockAllocation) * 100)}%
            </label>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(assumptions.stockAllocation * 100)}
              onChange={(e) => {
                const stocks = Number(e.target.value) / 100;
                updateAssumptions({
                  stockAllocation: stocks,
                  bondAllocation: 1 - stocks,
                });
              }}
              className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>0% stocks</span>
              <span>60/40</span>
              <span>100% stocks</span>
            </div>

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
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ArrowDownRight className="w-4 h-4 text-gray-500" />
                <span className="text-sm font-medium text-gray-700">Glide Path (reduce stocks over time)</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={assumptions.useGlidePath}
                  onChange={(e) => updateAssumptions({ useGlidePath: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-200 rounded-full peer peer-checked:bg-blue-600 peer-focus:ring-2 peer-focus:ring-blue-300 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
              </label>
            </div>

            {assumptions.useGlidePath && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-gray-50 rounded-lg p-4">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">
                    Start: {Math.round(assumptions.glidPathStartStocks * 100)}% stocks
                  </label>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={Math.round(assumptions.glidPathStartStocks * 100)}
                    onChange={(e) =>
                      updateAssumptions({ glidPathStartStocks: Number(e.target.value) / 100 })
                    }
                    className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">
                    End: {Math.round(assumptions.glidePathEndStocks * 100)}% stocks
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={80}
                    value={Math.round(assumptions.glidePathEndStocks * 100)}
                    onChange={(e) =>
                      updateAssumptions({ glidePathEndStocks: Number(e.target.value) / 100 })
                    }
                    className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">
                    Over {assumptions.glidePathYears} years
                  </label>
                  <input
                    type="range"
                    min={5}
                    max={40}
                    value={assumptions.glidePathYears}
                    onChange={(e) =>
                      updateAssumptions({ glidePathYears: Number(e.target.value) })
                    }
                    className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Withdrawal Strategy */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <ArrowDownRight className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Withdrawal Strategy</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
          {withdrawalStrategies.map((strat) => (
            <button
              key={strat.value}
              type="button"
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

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Withdrawal Rate: {parseFloat((assumptions.withdrawalRate * 100).toFixed(2))}%
          </label>
          <input
            type="range"
            min={2}
            max={6}
            step={0.25}
            value={assumptions.withdrawalRate * 100}
            onChange={(e) =>
              updateAssumptions({ withdrawalRate: Number(e.target.value) / 100 })
            }
            className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between text-xs text-gray-400 mt-1">
            <span>2% (very safe)</span>
            <span>4% (traditional)</span>
            <span>6% (aggressive)</span>
          </div>
          <p className="text-xs text-gray-400 mt-2">
            The 4% rule (Trinity Study) targets 30yr horizons. For early retirees (40-60yr horizons), 3.25-3.5% is safer per ERN research.
          </p>
        </div>
      </div>

      {/* Simulation Method */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <Settings className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Simulation Settings</h3>
        </div>

        <div className="space-y-5">
          {/* Method */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Simulation Method</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {simulationMethods.map((method) => (
                <label
                  key={method.value}
                  className={`flex flex-col items-center p-3 rounded-lg border-2 cursor-pointer transition-all ${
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
          </div>

          {/* Monte Carlo Trials */}
          {(assumptions.simulationMethod === 'monteCarlo' ||
            assumptions.simulationMethod === 'both') && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Monte Carlo Trials</label>
              <select
                value={assumptions.monteCarloTrials}
                onChange={(e) =>
                  updateAssumptions({ monteCarloTrials: Number(e.target.value) })
                }
                className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
              >
                {monteCarloOptions.map((n) => (
                  <option key={n} value={n}>
                    {n.toLocaleString()} trials
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-500 mt-1">
                More trials = more accurate but slower. 10,000 is a good balance.
              </p>
            </div>
          )}

          {/* Target Retirement Age */}
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Target className="w-4 h-4 text-blue-600" />
              <label className="text-sm font-medium text-gray-700">
                Target Retirement Age: {assumptions.targetRetirementAge}
              </label>
            </div>
            <input
              type="range"
              min={personal.age}
              max={100}
              value={assumptions.targetRetirementAge}
              onChange={(e) => {
                const v = Math.max(personal.age, Math.min(100, Number(e.target.value)));
                updateAssumptions({ targetRetirementAge: v });
              }}
              className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>{personal.age} (now)</span>
              <span>50 (FIRE)</span>
              <span>65 (traditional)</span>
              <span>100</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
