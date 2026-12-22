'use client';

import { usePlanStore } from '../../store/plan-store';
import { describePlan } from './plan-facts';

export default function InputsSummary() {
  const plan = usePlanStore((s) => s.plan);

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
      <h3 className="text-lg font-semibold text-gray-900">Inputs &amp; Assumptions</h3>
      <p className="mb-4 text-xs text-gray-600">
        The settings this result uses. Amounts are as you entered them, in today&apos;s dollars.
      </p>

      <div className="grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-3 print:grid-cols-2">
        {describePlan(plan).map(({ title, facts }) => (
          <div key={title} className="min-w-0 print:break-inside-avoid">
            <h4 className="mb-2 border-b border-gray-200 pb-1 text-sm font-semibold text-gray-700">
              {title}
            </h4>
            <dl>
              {facts.map(([label, value], i) => (
                <div key={i} className="flex justify-between gap-4 py-1 text-sm print:py-0.5 print:text-xs">
                  <dt className="min-w-0 break-words text-gray-600">{label}</dt>
                  <dd className="min-w-0 break-words text-right font-medium text-gray-900">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>

      <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-500">
        Generated {new Date().toLocaleDateString()} &middot; Last Long FIRE Planning Calculator
      </p>
    </div>
  );
}
