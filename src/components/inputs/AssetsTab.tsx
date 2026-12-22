'use client';

import { usePlanStore } from '../../store/plan-store';
import { Wallet, PiggyBank, TrendingUp } from 'lucide-react';
import { formatCurrency, CurrencyInput, SliderInput, TextInput } from './fields';

export default function AssetsTab() {
  const assets = usePlanStore((s) => s.plan.assets);
  const updateAssets = usePlanStore((s) => s.updateAssets);

  // otherAssets is deliberately excluded: the engine does not simulate it (D8)
  const totalAssets =
    assets.taxableBrokerage +
    assets.traditional401k +
    assets.traditionalIRA +
    assets.rothIRA +
    assets.hsa +
    assets.cashSavings;

  return (
    <div className="space-y-6">
      {/* Summary Banner */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-4 border border-blue-100">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-blue-700 font-medium">Total Assets</p>
            <p className="text-2xl font-bold text-blue-900">${formatCurrency(totalAssets)}</p>
            {assets.otherAssets > 0 && (
              <p className="text-xs text-blue-700 mt-1">
                + ${formatCurrency(assets.otherAssets)} other assets (not included in projections)
              </p>
            )}
          </div>
          <Wallet className="w-8 h-8 text-blue-400" />
        </div>
      </div>

      {/* Current Balances */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <PiggyBank className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Account Balances</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* Taxable Brokerage */}
          <CurrencyInput
            label="Taxable Brokerage"
            value={assets.taxableBrokerage}
            onChange={(v) => updateAssets({ taxableBrokerage: v })}
            helpText="After-tax investment accounts"
          />

          {/* Cost Basis */}
          <SliderInput
            label={`Cost Basis: ${Math.round(assets.taxableCostBasisPercent * 100)}%`}
            min={0}
            max={100}
            value={Math.round(assets.taxableCostBasisPercent * 100)}
            onChange={(v) => updateAssets({ taxableCostBasisPercent: v / 100 })}
            marks={['0% (all gains)', '100% (no gains)']}
            helpText={`~$${formatCurrency(Math.round(assets.taxableBrokerage * (1 - assets.taxableCostBasisPercent)))} in unrealized gains`}
          />

          {/* Traditional 401k */}
          <CurrencyInput
            label="Traditional 401(k)"
            value={assets.traditional401k}
            onChange={(v) => updateAssets({ traditional401k: v })}
            helpText="Pre-tax employer retirement account"
          />

          {/* Traditional IRA */}
          <CurrencyInput
            label="Traditional IRA"
            value={assets.traditionalIRA}
            onChange={(v) => updateAssets({ traditionalIRA: v })}
            helpText="Pre-tax individual retirement account"
          />

          {/* Roth IRA */}
          <CurrencyInput
            label="Roth IRA Balance"
            value={assets.rothIRA}
            onChange={(v) => updateAssets({ rothIRA: v })}
            helpText="Total Roth IRA balance"
          />

          {/* Roth Contributions */}
          <CurrencyInput
            label="Roth Contributions Portion"
            value={assets.rothContributions}
            onChange={(v) => updateAssets({ rothContributions: v })}
            helpText="Can be withdrawn tax/penalty-free anytime"
          />

          {/* HSA */}
          <CurrencyInput
            label="HSA Balance"
            value={assets.hsa}
            onChange={(v) => updateAssets({ hsa: v })}
            helpText="Health Savings Account (triple tax advantage)"
          />

          {/* Cash */}
          <CurrencyInput
            label="Cash / Savings"
            value={assets.cashSavings}
            onChange={(v) => updateAssets({ cashSavings: v })}
            helpText="Emergency fund & liquid savings"
          />

          {/* Other Assets */}
          <CurrencyInput
            label="Other Assets"
            value={assets.otherAssets}
            onChange={(v) => updateAssets({ otherAssets: v })}
            helpText="Rental properties, crypto, etc. — not included in projections"
          />
        </div>

        {/* Other Assets Description */}
        {assets.otherAssets > 0 && (
          <div className="mt-4">
            <TextInput
              label="Other Assets Description"
              value={assets.otherAssetsDescription}
              onChange={(v) => updateAssets({ otherAssetsDescription: v })}
              placeholder="e.g., Rental property equity, cryptocurrency"
            />
          </div>
        )}
      </div>

      {/* Annual Contributions */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <TrendingUp className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Annual Contributions</h3>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          How much your household contributes each year. These amounts stay the same each year (they do not grow with inflation) and stop once nobody in the household is working.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <CurrencyInput
            label="401(k) Contribution"
            value={assets.annual401kContribution}
            onChange={(v) => updateAssets({ annual401kContribution: v })}
            helpText="2027 limit: $25,500 ($34,000 at 50+, $37,250 at 60-63)"
          />

          <CurrencyInput
            label="Roth IRA Contribution"
            value={assets.annualRothContribution}
            onChange={(v) => updateAssets({ annualRothContribution: v })}
            helpText="2027 limit: $7,500 ($8,600 at 50+)"
          />

          <CurrencyInput
            label="Taxable Investment"
            value={assets.annualTaxableContribution}
            onChange={(v) => updateAssets({ annualTaxableContribution: v })}
            helpText="Additional savings beyond tax-advantaged"
          />

          <CurrencyInput
            label="HSA Contribution"
            value={assets.annualHSAContribution}
            onChange={(v) => updateAssets({ annualHSAContribution: v })}
            helpText="2027 limit: $4,500 individual / $9,000 family, plus $1,000 at 55+"
          />
        </div>

        <div className="mt-4 bg-gray-50 rounded-lg p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-gray-700">Total Annual Savings</span>
            <span className="text-lg font-bold text-blue-600">
              $
              {formatCurrency(
                assets.annual401kContribution +
                  assets.annualRothContribution +
                  assets.annualTaxableContribution +
                  assets.annualHSAContribution
              )}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Savings rate:{' '}
            {(
              ((assets.annual401kContribution +
                assets.annualRothContribution +
                assets.annualTaxableContribution +
                assets.annualHSAContribution) /
                Math.max(1, usePlanStore.getState().plan.income.earnedIncome + usePlanStore.getState().plan.income.spouseEarnedIncome)) *
              100
            ).toFixed(1)}
            % of gross income
          </p>
        </div>
      </div>
    </div>
  );
}
