'use client';

import { usePlanStore } from '../../store/plan-store';
import { fmtPct } from './format';

function fmtUSD(v: number): string {
  return '$' + v.toLocaleString('en-US');
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between py-1 text-sm">
      <span className="text-gray-500">{label}</span>
      <span className="text-gray-900 font-medium">{value}</span>
    </div>
  );
}

export default function InputsSummary() {
  const plan = usePlanStore((s) => s.plan);
  const { personal, income, assets, expenses, housing, assumptions, children, oneOffExpenses, inheritances, stressEvents } = plan;

  // otherAssets is deliberately excluded: the engine does not simulate it (D8)
  const totalAssets =
    assets.taxableBrokerage + assets.traditional401k + assets.traditionalIRA +
    assets.rothIRA + assets.hsa + assets.cashSavings;

  const totalContributions =
    assets.annual401kContribution + assets.annualRothContribution +
    assets.annualTaxableContribution + assets.annualHSAContribution;

  const annualHousing = housing.ownsHome
    ? housing.monthlyMortgagePayment * 12 +
      Math.round(housing.homeValue * housing.propertyTaxRate) +
      housing.homeInsurance + housing.maintenanceAnnual
    : 0;

  const strategyLabels: Record<string, string> = {
    constant: 'Constant Dollar',
    percentOfPortfolio: '% of Portfolio',
    guardrails: 'Guardrails',
    vpw: 'Variable Percentage Withdrawal',
  };

  const methodLabels: Record<string, string> = {
    fixed: 'Fixed Returns',
    monteCarlo: 'Monte Carlo',
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-4">Inputs &amp; Assumptions</h3>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
        {/* Personal */}
        <div>
          <h4 className="text-sm font-semibold text-gray-700 border-b border-gray-200 pb-1 mb-2">Personal</h4>
          <Row label="Age" value={personal.age} />
          <Row label="Life Expectancy" value={personal.lifeExpectancy} />
          <Row label="Filing Status" value={personal.filingStatus === 'married' ? 'Married Filing Jointly' : personal.filingStatus === 'headOfHousehold' ? 'Head of Household' : 'Single'} />
          <Row label="State" value={personal.stateOfResidence} />
          <Row label="State Tax Rate" value={fmtPct(personal.stateEffectiveTaxRate, 2, true)} />
          {personal.spouseAge !== null && (
            <>
              <Row label="Spouse Age" value={personal.spouseAge} />
              <Row label="Spouse Life Expectancy" value={personal.spouseLifeExpectancy ?? '—'} />
            </>
          )}
        </div>

        {/* Income */}
        <div>
          <h4 className="text-sm font-semibold text-gray-700 border-b border-gray-200 pb-1 mb-2">Income</h4>
          <Row label="Earned Income" value={fmtUSD(income.earnedIncome)} />
          <Row label="Annual Raise" value={fmtPct(income.annualRaisePercent, 2, true)} />
          {income.spouseEarnedIncome > 0 && (
            <>
              <Row label="Spouse Income" value={fmtUSD(income.spouseEarnedIncome)} />
              <Row label="Spouse Raise" value={fmtPct(income.spouseAnnualRaisePercent, 2, true)} />
            </>
          )}
          <Row label="SS Claiming Age" value={income.socialSecurityAge} />
          {income.estimatedSSBenefit !== null && (
            <Row label="SS Monthly Benefit" value={fmtUSD(income.estimatedSSBenefit)} />
          )}
          {income.pension > 0 && (
            <>
              <Row label="Pension" value={fmtUSD(income.pension) + '/yr'} />
              <Row label="Pension Start Age" value={income.pensionStartAge} />
            </>
          )}
        </div>

        {/* Assets */}
        <div>
          <h4 className="text-sm font-semibold text-gray-700 border-b border-gray-200 pb-1 mb-2">Assets</h4>
          <Row label="Total Portfolio" value={fmtUSD(totalAssets)} />
          {assets.taxableBrokerage > 0 && <Row label="Taxable Brokerage" value={fmtUSD(assets.taxableBrokerage)} />}
          {assets.traditional401k > 0 && <Row label="Traditional 401(k)" value={fmtUSD(assets.traditional401k)} />}
          {assets.traditionalIRA > 0 && <Row label="Traditional IRA" value={fmtUSD(assets.traditionalIRA)} />}
          {assets.rothIRA > 0 && <Row label="Roth IRA" value={fmtUSD(assets.rothIRA)} />}
          {assets.hsa > 0 && <Row label="HSA" value={fmtUSD(assets.hsa)} />}
          {assets.cashSavings > 0 && <Row label="Cash/Savings" value={fmtUSD(assets.cashSavings)} />}
          {assets.otherAssets > 0 && (
            <Row label="Other Assets (not included in projections)" value={fmtUSD(assets.otherAssets)} />
          )}
          {totalContributions > 0 && <Row label="Annual Contributions" value={fmtUSD(totalContributions)} />}
        </div>

        {/* Expenses */}
        <div>
          <h4 className="text-sm font-semibold text-gray-700 border-b border-gray-200 pb-1 mb-2">Expenses</h4>
          <Row label="Annual Expenses" value={fmtUSD(expenses.totalAnnual)} />
          {housing.ownsHome && annualHousing > 0 && <Row label="Annual Housing" value={fmtUSD(annualHousing)} />}
          {!housing.ownsHome && <Row label="Housing" value="Renting (included in expenses)" />}
          {expenses.retirementSpendingOverride !== null ? (
            <Row label="Retirement Spending" value={fmtUSD(expenses.retirementSpendingOverride)} />
          ) : (
            <Row label="Retirement Spending" value={expenses.retirementSpendingPercent + '% of current'} />
          )}
          {housing.ownsHome && (
            <>
              <Row label="Home Value" value={fmtUSD(housing.homeValue)} />
              {housing.mortgageBalance > 0 && <Row label="Mortgage Balance" value={fmtUSD(housing.mortgageBalance)} />}
              {housing.planToDownsize && <Row label="Downsize Age" value={housing.downsizeAge} />}
            </>
          )}
        </div>

        {/* Assumptions */}
        <div>
          <h4 className="text-sm font-semibold text-gray-700 border-b border-gray-200 pb-1 mb-2">Assumptions</h4>
          <Row label="Nominal Return" value={fmtPct(assumptions.nominalReturnRate, 2, true)} />
          <Row label="Inflation" value={fmtPct(assumptions.inflationRate, 2, true)} />
          <Row label="Healthcare Inflation" value={fmtPct(assumptions.healthcareInflationRate, 2, true)} />
          <Row label="Stocks / Bonds" value={`${Math.round(assumptions.stockAllocation * 100)}% / ${Math.round((1 - assumptions.stockAllocation) * 100)}%`} />
          <Row label="Withdrawal Rate" value={fmtPct(assumptions.withdrawalRate, 2, true)} />
          <Row label="Withdrawal Strategy" value={strategyLabels[assumptions.withdrawalStrategy] ?? assumptions.withdrawalStrategy} />
          <Row label="Target Retirement" value={'Age ' + assumptions.targetRetirementAge} />
          <Row label="Simulation" value={methodLabels[assumptions.simulationMethod] ?? assumptions.simulationMethod} />
          {assumptions.socialSecurityReduction > 0 && (
            <Row label="SS Benefit Cut" value={fmtPct(assumptions.socialSecurityReduction, 2, true)} />
          )}
        </div>

        {/* Events & Children (if any) */}
        {(children.length > 0 || oneOffExpenses.length > 0 || inheritances.length > 0 || stressEvents.filter((e) => e.enabled).length > 0) && (
          <div>
            <h4 className="text-sm font-semibold text-gray-700 border-b border-gray-200 pb-1 mb-2">Events &amp; Children</h4>
            {children.length > 0 && (
              <Row label="Children" value={children.map((c) => c.name || `Age ${c.age}`).join(', ')} />
            )}
            {oneOffExpenses.length > 0 && (
              <div className="py-1 text-sm">
                <span className="text-gray-500">One-Off Expenses:</span>
                {oneOffExpenses.map((e) => (
                  <div key={e.id} className="ml-2 text-gray-700">
                    {e.name}: {fmtUSD(e.amount)} at age {e.age}
                    {e.recurring ? ` (recurring to ${e.recurringEndAge})` : ''}
                  </div>
                ))}
              </div>
            )}
            {inheritances.length > 0 && (
              <div className="py-1 text-sm">
                <span className="text-gray-500">Inheritances:</span>
                {inheritances.map((i) => (
                  <div key={i.id} className="ml-2 text-gray-700">
                    {i.description}: {fmtUSD(i.amount)} at age {i.expectedAge} ({Math.round(i.probability * 100)}%)
                  </div>
                ))}
              </div>
            )}
            {stressEvents.filter((e) => e.enabled).length > 0 && (
              <div className="py-1 text-sm">
                <span className="text-gray-500">Stress Tests:</span>
                {stressEvents.filter((e) => e.enabled).map((e) => (
                  <div key={e.id} className="ml-2 text-gray-700">
                    {e.name} at age {e.startAge}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <p className="text-xs text-gray-400 mt-4 pt-3 border-t border-gray-100">
        Generated {new Date().toLocaleDateString()} &middot; Last Long FIRE Planning Calculator
      </p>
    </div>
  );
}
