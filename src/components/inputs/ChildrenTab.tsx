'use client';

import { useState } from 'react';
import { usePlanStore } from '../../store/plan-store';
import type { Child } from '../../engine/types';
import { Baby, Plus, Trash2, ChevronDown, ChevronUp, GraduationCap } from 'lucide-react';

function formatCurrency(value: number): string {
  return value.toLocaleString('en-US');
}

function parseCurrency(raw: string): number {
  return Number(raw.replace(/[^0-9.-]/g, '')) || 0;
}

const COLLEGE_TYPES: { value: Child['collegeType']; label: string; annualCost: number }[] = [
  { value: 'inStatePublic', label: 'In-State Public', annualCost: 28000 },
  { value: 'outOfStatePublic', label: 'Out-of-State Public', annualCost: 46000 },
  { value: 'private', label: 'Private University', annualCost: 62000 },
  { value: 'none', label: 'No College', annualCost: 0 },
];

function estimateCollegeCost(type: Child['collegeType']): number {
  const entry = COLLEGE_TYPES.find((c) => c.value === type);
  return (entry?.annualCost ?? 0) * 4;
}

function estimateLaunchCost(child: Child): number {
  const college = Math.max(0, estimateCollegeCost(child.collegeType) - child.balance529);
  const support =
    child.gradSchoolHelp +
    child.rentSubsidy +
    child.carHelp +
    child.weddingHelp +
    child.downPaymentHelp;
  return college + support;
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

function ChildCard({ child, index }: { child: Child; index: number }) {
  const updateChild = usePlanStore((s) => s.updateChild);
  const removeChild = usePlanStore((s) => s.removeChild);
  const [supportOpen, setSupportOpen] = useState(false);

  const launchCost = estimateLaunchCost(child);
  const collegeCost = estimateCollegeCost(child.collegeType);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
            <span className="text-sm font-bold text-blue-600">{index + 1}</span>
          </div>
          <h3 className="text-lg font-semibold text-gray-900">
            {child.name || `Child ${index + 1}`}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => removeChild(index)}
          className="p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Name */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
          <input
            type="text"
            value={child.name}
            onChange={(e) => updateChild(index, { name: e.target.value })}
            placeholder="e.g., Emma"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
          />
        </div>

        {/* Age */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Current Age</label>
          <input
            type="number"
            min={0}
            max={30}
            value={child.age}
            onChange={(e) => updateChild(index, { age: Number(e.target.value) })}
            onBlur={(e) => {
              const v = Math.max(0, Math.min(30, Number(e.target.value)));
              updateChild(index, { age: v });
            }}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
          />
        </div>

        {/* College Type */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            <GraduationCap className="inline w-3.5 h-3.5 mr-1" />
            College Plan
          </label>
          <select
            value={child.collegeType}
            onChange={(e) =>
              updateChild(index, { collegeType: e.target.value as Child['collegeType'] })
            }
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
          >
            {COLLEGE_TYPES.map((ct) => (
              <option key={ct.value} value={ct.value}>
                {ct.label} {ct.annualCost > 0 ? `(~$${formatCurrency(ct.annualCost)}/yr)` : ''}
              </option>
            ))}
          </select>
          {child.collegeType !== 'none' && (
            <p className="text-xs text-gray-500 mt-1">
              4-year estimate: ${formatCurrency(collegeCost)} (today&apos;s dollars, inflation-adjusted at college age {18 - child.age > 0 ? `in ${18 - child.age} yrs` : 'now'})
            </p>
          )}
        </div>

        {/* 529 Balance */}
        <CurrencyInput
          label="529 Plan Balance"
          value={child.balance529}
          onChange={(v) => updateChild(index, { balance529: v })}
          helpText={
            collegeCost > 0
              ? `Covers ${Math.min(100, Math.round((child.balance529 / collegeCost) * 100))}% of estimated cost`
              : undefined
          }
        />
      </div>

      {/* Post-College Support (collapsible) */}
      <div className="mt-4 border border-gray-200 rounded-lg">
        <button
          type="button"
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
                helpText="One-time at child age 28"
              />
              <CurrencyInput
                label="Down Payment Help"
                value={child.downPaymentHelp}
                onChange={(v) => updateChild(index, { downPaymentHelp: v })}
                helpText={`One-time at support end (child age ${child.supportEndAge})`}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Support Start Age
                </label>
                <input
                  type="number"
                  min={18}
                  max={30}
                  value={child.supportStartAge}
                  onChange={(e) => updateChild(index, { supportStartAge: Number(e.target.value) })}
                  onBlur={(e) => {
                    const v = Math.max(18, Math.min(30, Number(e.target.value)));
                    updateChild(index, { supportStartAge: v });
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
                <p className="text-xs text-gray-500 mt-1">When post-college support begins</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Support End Age
                </label>
                <input
                  type="number"
                  min={child.supportStartAge + 1}
                  max={40}
                  value={child.supportEndAge}
                  onChange={(e) => updateChild(index, { supportEndAge: Number(e.target.value) })}
                  onBlur={(e) => {
                    const v = Math.max(child.supportStartAge + 1, Math.min(40, Number(e.target.value)));
                    updateChild(index, { supportEndAge: v });
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
                <p className="text-xs text-gray-500 mt-1">When support stops (child is fully launched)</p>
              </div>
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
          College (net of 529) + all post-college support
        </p>
      </div>
    </div>
  );
}

export default function ChildrenTab() {
  const children = usePlanStore((s) => s.plan.children);
  const addChild = usePlanStore((s) => s.addChild);

  function handleAddChild() {
    const newChild: Child = {
      name: '',
      age: 5,
      collegeType: 'inStatePublic',
      balance529: 0,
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
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">Children</h3>
          <p className="text-sm text-gray-500">
            Add children to include education and launch costs in your FIRE plan.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAddChild}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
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
            <ChildCard key={idx} child={child} index={idx} />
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
