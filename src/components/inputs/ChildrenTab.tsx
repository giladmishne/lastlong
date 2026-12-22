'use client';

import { useState } from 'react';
import { usePlanStore } from '../../store/plan-store';
import type { Child } from '../../engine/types';
import { COLLEGE_COSTS } from '../../data/college-costs';
import { Baby, Plus, ChevronDown, ChevronUp, GraduationCap } from 'lucide-react';
import {
  CurrencyInput,
  DeleteButton,
  formatCurrency,
  IntegerInput,
  SelectInput,
  TextInput,
} from './fields';

const COLLEGE_START_AGE = 18;
const WEDDING_AGE = 28; // when the engine pays wedding help

const COLLEGE_LABELS: Record<Child['collegeType'], string> = {
  inStatePublic: 'In-State Public',
  outOfStatePublic: 'Out-of-State Public',
  private: 'Private University',
  none: 'No College',
};

const COLLEGE_OPTIONS = (Object.keys(COLLEGE_LABELS) as Child['collegeType'][]).map((value) => {
  const { total } = COLLEGE_COSTS[value];
  return {
    value,
    label: COLLEGE_LABELS[value] + (total > 0 ? ` (~$${formatCurrency(total)}/yr)` : ''),
  };
});

function estimateCollegeCost(type: Child['collegeType']): number {
  return COLLEGE_COSTS[type].total * 4;
}

/** 529 money available at college start in today's dollars, before any growth. */
function estimate529Savings(child: Child): number {
  const yearsToSave = Math.max(0, COLLEGE_START_AGE - child.age);
  return child.balance529 + child.annual529Contribution * yearsToSave;
}

function estimateLaunchCost(child: Child): number {
  const college = Math.max(0, estimateCollegeCost(child.collegeType) - estimate529Savings(child));
  const support =
    child.gradSchoolHelp +
    child.rentSubsidy +
    child.carHelp +
    child.weddingHelp +
    child.downPaymentHelp;
  return college + support;
}

function ChildCard({ child, index }: { child: Child; index: number }) {
  const updateChild = usePlanStore((s) => s.updateChild);
  const removeChild = usePlanStore((s) => s.removeChild);
  const [supportOpen, setSupportOpen] = useState(false);

  const launchCost = estimateLaunchCost(child);
  const collegeCost = estimateCollegeCost(child.collegeType);
  const yearsToCollege = Math.max(0, COLLEGE_START_AGE - child.age);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
            <span className="text-sm font-bold text-blue-600">{index + 1}</span>
          </div>
          <h3 className="text-lg font-semibold text-gray-900">
            {child.name || `Child ${index + 1}`}
          </h3>
        </div>
        <DeleteButton
          label={`Delete ${child.name || `Child ${index + 1}`}`}
          onClick={() => removeChild(index)}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <TextInput
          label="Name"
          value={child.name}
          onChange={(name) => updateChild(index, { name })}
          placeholder="e.g., Emma"
        />

        <IntegerInput
          label="Current Age"
          value={child.age}
          onChange={(age) => updateChild(index, { age })}
          min={0}
          max={30}
        />

        <SelectInput
          label={
            <>
              <GraduationCap className="inline w-3.5 h-3.5 mr-1" />
              College Plan
            </>
          }
          value={child.collegeType}
          options={COLLEGE_OPTIONS}
          onChange={(collegeType) => updateChild(index, { collegeType })}
          helpText={
            child.collegeType !== 'none' &&
            `4-year estimate: $${formatCurrency(collegeCost)} in today's dollars, starting ${yearsToCollege > 0 ? `in ${yearsToCollege} years` : 'now'}`
          }
        />

        <CurrencyInput
          label="529 Plan Balance"
          value={child.balance529}
          onChange={(v) => updateChild(index, { balance529: v })}
        />

        <CurrencyInput
          label="Yearly 529 Contribution"
          value={child.annual529Contribution}
          onChange={(v) => updateChild(index, { annual529Contribution: v })}
          helpText={
            collegeCost > 0
              ? `Today's dollars, each year until college starts at ${COLLEGE_START_AGE}, paid from income left after expenses. With the balance, covers about ${Math.min(100, Math.round((estimate529Savings(child) / collegeCost) * 100))}% of the estimate before growth.`
              : 'Not used while no college is planned.'
          }
        />
      </div>

      {/* Post-College Support (collapsible) */}
      <div className="mt-4 border border-gray-200 rounded-lg">
        <button
          type="button"
          aria-expanded={supportOpen}
          onClick={() => setSupportOpen(!supportOpen)}
          className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors rounded-lg"
        >
          <span>Post-College Support</span>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400">
              ${formatCurrency(
                child.gradSchoolHelp +
                  child.rentSubsidy +
                  child.carHelp +
                  child.weddingHelp +
                  child.downPaymentHelp
              )}
            </span>
            {supportOpen ? (
              <ChevronUp className="w-4 h-4 text-gray-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-gray-400" />
            )}
          </div>
        </button>

        {supportOpen && (
          <div className="px-4 pb-4 pt-1 border-t border-gray-100">
            <p className="text-xs text-gray-500 mb-3">
              All amounts in today&apos;s dollars &mdash; automatically inflation-adjusted to the year they&apos;re spent.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <CurrencyInput
                label="Grad School Help"
                value={child.gradSchoolHelp}
                onChange={(v) => updateChild(index, { gradSchoolHelp: v })}
                helpText={`One-time at support start (child age ${child.supportStartAge})`}
              />
              <CurrencyInput
                label="Rent Subsidy (Total)"
                value={child.rentSubsidy}
                onChange={(v) => updateChild(index, { rentSubsidy: v })}
                helpText={`Spread evenly over ages ${child.supportStartAge}\u2013${child.supportEndAge}`}
              />
              <CurrencyInput
                label="Car Help"
                value={child.carHelp}
                onChange={(v) => updateChild(index, { carHelp: v })}
                helpText={`One-time at child age ${child.supportStartAge + 1}`}
              />
              <CurrencyInput
                label="Wedding Help"
                value={child.weddingHelp}
                onChange={(v) => updateChild(index, { weddingHelp: v })}
                helpText={`One-time at child age ${WEDDING_AGE}, whatever the support ages below`}
                warning={
                  child.weddingHelp > 0 && child.age > WEDDING_AGE
                    ? 'In the past, ignored'
                    : undefined
                }
              />
              <CurrencyInput
                label="Down Payment Help"
                value={child.downPaymentHelp}
                onChange={(v) => updateChild(index, { downPaymentHelp: v })}
                helpText={`One-time at support end (child age ${child.supportEndAge})`}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <IntegerInput
                label="Support Start Age"
                value={child.supportStartAge}
                onChange={(v) =>
                  updateChild(index, {
                    supportStartAge: v,
                    supportEndAge: Math.max(child.supportEndAge, v + 1),
                  })
                }
                min={18}
                max={30}
                helpText="When post-college support begins"
              />
              <IntegerInput
                label="Support End Age"
                value={child.supportEndAge}
                onChange={(v) => updateChild(index, { supportEndAge: v })}
                min={child.supportStartAge + 1}
                max={40}
                helpText="Last year of support"
              />
            </div>
          </div>
        )}
      </div>

      {/* Launch Cost Estimate */}
      <div className="mt-4 bg-amber-50 rounded-lg p-3 border border-amber-100">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-amber-800">Estimated Total Launch Cost</span>
          <span className="text-lg font-bold text-amber-900">${formatCurrency(launchCost)}</span>
        </div>
        <p className="text-xs text-amber-600 mt-1">
          College (net of 529 savings) + all post-college support, in today&apos;s dollars
        </p>
      </div>
    </div>
  );
}

export default function ChildrenTab() {
  const children = usePlanStore((s) => s.plan.children);
  const addChild = usePlanStore((s) => s.addChild);

  function handleAddChild() {
    // The store assigns the id on insert.
    const newChild: Omit<Child, 'id'> = {
      name: '',
      age: 5,
      collegeType: 'inStatePublic',
      balance529: 0,
      annual529Contribution: 0,
      gradSchoolHelp: 0,
      rentSubsidy: 0,
      carHelp: 0,
      weddingHelp: 0,
      downPaymentHelp: 0,
      supportStartAge: 22,
      supportEndAge: 30,
    };
    addChild(newChild);
  }

  const totalLaunchCost = children.reduce((sum, c) => sum + estimateLaunchCost(c), 0);

  return (
    <div className="space-y-6">
      {/* Header & Add Button */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">Children</h3>
          <p className="text-sm text-gray-500">
            Add children to include education and launch costs in your FIRE plan.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAddChild}
          className="shrink-0 flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
        >
          <Plus className="w-4 h-4" />
          Add Child
        </button>
      </div>

      {/* Children Cards */}
      {children.length === 0 ? (
        <div className="bg-gray-50 rounded-xl p-8 text-center">
          <Baby className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">
            No children added yet. Click &quot;Add Child&quot; to include education and support costs.
          </p>
        </div>
      ) : (
        <>
          {children.map((child, idx) => (
            <ChildCard key={child.id} child={child} index={idx} />
          ))}

          {/* Total Summary */}
          {children.length > 1 && (
            <div className="bg-gradient-to-r from-amber-50 to-orange-50 rounded-xl p-4 border border-amber-200">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-amber-800">
                    Combined Launch Cost ({children.length} children)
                  </p>
                  <p className="text-xs text-amber-600 mt-0.5">
                    Education + post-college support for all children
                  </p>
                </div>
                <p className="text-2xl font-bold text-amber-900">
                  ${formatCurrency(totalLaunchCost)}
                </p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
