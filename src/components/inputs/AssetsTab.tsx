'use client';

import { usePlanStore } from '../../store/plan-store';
import { Wallet, PiggyBank, TrendingUp } from 'lucide-react';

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

export default function AssetsTab() {
  const assets = usePlanStore((s) => s.plan.assets);
  const updateAssets = usePlanStore((s) => s.updateAssets);

  const totalAssets =
    assets.taxableBrokerage +
    assets.traditional401k +
    assets.traditionalIRA +
    assets.rothIRA +
    assets.hsa +
    assets.cashSavings +
    assets.otherAssets;

  return (
    <div className="space-y-6">
      {/* Summary Banner */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-4 border border-blue-100">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-blue-700 font-medium">Total Assets</p>
            <p className="text-2xl font-bold text-blue-900">${formatCurrency(totalAssets)}</p>
          </div>
          <Wallet className="w-8 h-8 text-blue-400" />
        </div>
      </div>

      {/* Current Balances */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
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
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Cost Basis: {Math.round(assets.taxableCostBasisPercent * 100)}%
            </label>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(assets.taxableCostBasisPercent * 100)}
              onChange={(e) =>
                updateAssets({ taxableCostBasisPercent: Number(e.target.value) / 100 })
              }
              className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>0% (all gains)</span>
              <span>100% (no gains)</span>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              ~${formatCurrency(Math.round(assets.taxableBrokerage * (1 - assets.taxableCostBasisPercent)))} in unrealized gains
            </p>
          </div>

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
            helpText="Rental properties, crypto, etc."
          />
        </div>

        {/* Other Assets Description */}
        {assets.otherAssets > 0 && (
          <div className="mt-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Other Assets Description
            </label>
            <input
              type="text"
              value={assets.otherAssetsDescription}
              onChange={(e) => updateAssets({ otherAssetsDescription: e.target.value })}
              placeholder="e.g., Rental property equity, cryptocurrency"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
          </div>
        )}
      </div>

      {/* Annual Contributions */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-5">
          <TrendingUp className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Annual Contributions</h3>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          How much you contribute each year while working. These stop at retirement.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <CurrencyInput
            label="401(k) Contribution"
            value={assets.annual401kContribution}
            onChange={(v) => updateAssets({ annual401kContribution: v })}
            helpText="2025 limit: $23,500 ($31,000 if 50+)"
          />

          <CurrencyInput
            label="Roth IRA Contribution"
            value={assets.annualRothContribution}
            onChange={(v) => updateAssets({ annualRothContribution: v })}
            helpText="2025 limit: $7,000 ($8,000 if 50+)"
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
            helpText="2025 limit: $4,300 individual / $8,550 family"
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
