// Shared display formatters for output components.

/** Full currency, e.g. $1,234,567. */
export function fmtFull(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value) || 0); // "|| 0" avoids "-$0"
}

/** Compact currency, e.g. $1.2M / $123k / $45. */
export function fmtCompact(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `$${Math.round(value / 1_000)}k`;
  return `$${Math.round(value)}`;
}

/**
 * Percent from a decimal fraction, e.g. fmtPct(0.125) => "12.5%".
 * `trimZeros` drops trailing fractional zeros ("3.50%" -> "3.5%").
 */
export function fmtPct(value: number, digits = 1, trimZeros = false): string {
  const fixed = (value * 100).toFixed(digits);
  return `${trimZeros ? parseFloat(fixed) : fixed}%`;
}

/** Whole-percent probability that never rounds an uncertain result to 0% or 100%. */
export function fmtChance(probability: number): string {
  if (probability > 0 && probability < 0.01) return '<1%';
  if (probability > 0.99 && probability < 1) return '>99%';
  return fmtPct(probability, 0);
}
