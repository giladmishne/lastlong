'use client';

export function formatCurrency(value: number): string {
  return value.toLocaleString('en-US');
}

export function parseCurrency(raw: string): number {
  return Number(raw.replace(/[^0-9.-]/g, '')) || 0;
}

export function CurrencyInput({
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

/**
 * Percent input for values stored as decimal fractions (0.03 = 3%).
 * Displays/edits the whole-number percent (rounded to `decimals` places)
 * and clamps to [min, max] (whole-number percents) on blur.
 */
export function PercentInput({
  label,
  value,
  onChange,
  min,
  max,
  step,
  decimals,
  helpText,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  decimals: number;
  helpText?: string;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <div className="relative">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={parseFloat((value * 100).toFixed(decimals))}
          onChange={(e) => onChange(Number(e.target.value) / 100)}
          onBlur={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value))) / 100)}
          className="w-full px-3 py-2 pr-8 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">%</span>
      </div>
      {helpText && <p className="text-xs text-gray-500 mt-1">{helpText}</p>}
    </div>
  );
}
