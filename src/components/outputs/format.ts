// Shared display formatters for output components.

/** Full currency, e.g. $1,234,567. */
export function fmtFull(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * Compact currency, e.g. $1.2M / $123k / $45.
 * `rounding: 'fixed'` uses toFixed(0) instead of Math.round (they differ on
 * negative halves and "-0"), preserving SummaryDashboard's original output.
 */
export function fmtCompact(value: number, rounding: 'round' | 'fixed' = 'round'): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return rounding === 'fixed'
      ? `$${(value / 1_000).toFixed(0)}k`
      : `$${Math.round(value / 1_000)}k`;
  }
  return rounding === 'fixed' ? `$${value.toFixed(0)}` : `$${Math.round(value)}`;
}

/**
 * Percent from a decimal fraction, e.g. fmtPct(0.125) => "12.5%".
 * `trimZeros` drops trailing fractional zeros ("3.50%" -> "3.5%").
 */
export function fmtPct(value: number, digits = 1, trimZeros = false): string {
  const fixed = (value * 100).toFixed(digits);
  return `${trimZeros ? parseFloat(fixed) : fixed}%`;
}
