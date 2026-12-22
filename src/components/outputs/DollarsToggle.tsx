'use client';

import { useViewStore, type DollarBasis } from '../../store/view-store';

const OPTIONS: { basis: DollarBasis; label: string }[] = [
  { basis: 'today', label: "Today's dollars" },
  { basis: 'future', label: 'Future dollars' },
];

/** Sets the dollar basis of every result on the page. Stays in view while scrolling. */
export default function DollarsToggle() {
  const basis = useViewStore((s) => s.basis);
  const setBasis = useViewStore((s) => s.setBasis);

  return (
    <div className="sticky top-16 z-40 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-gray-200 bg-gray-50 px-4 py-2 sm:mx-0 sm:px-0 print:static print:mx-0 print:border-0 print:bg-transparent print:px-0">
      <div
        role="group"
        aria-label="Show results in"
        className="inline-flex rounded-lg border border-gray-300 bg-white p-0.5 print:hidden"
      >
        {OPTIONS.map((option) => (
          <button
            key={option.basis}
            type="button"
            aria-pressed={basis === option.basis}
            onClick={() => setBasis(option.basis)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              basis === option.basis
                ? 'bg-blue-600 text-white'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="hidden text-xs text-gray-600 sm:block print:block">
        {basis === 'today'
          ? "All results are in today's dollars: inflation is taken out, so amounts are what they would buy now."
          : 'All results are in future dollars: the actual amounts in each year, after inflation.'}
      </p>
    </div>
  );
}
