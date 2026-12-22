const SUFFIX_MULTIPLIERS: Record<string, number> = { '': 1, k: 1_000, m: 1_000_000 };

/**
 * Parse a typed amount such as "1234.56", "$1,234", "150k", "1.5M" or "7%".
 * Commas are ignored wherever they are, because editing "15,000" easily leaves
 * "15,00". Returns null when the text is not a number.
 */
export function parseNumber(raw: string): number | null {
  const match = raw
    .replace(/[$%\s]/g, '')
    .match(/^(-?)(\d[\d,]*(?:\.\d*)?|\.\d+)([km]?)$/i);
  if (!match) return null;
  const [, sign, digits, suffix] = match;
  // "1,5M" means 1.5M to some and 15M to others, so do not guess
  if (suffix && /,(?!\d{3}(?!\d))/.test(digits)) return null;
  const value = Number(digits.replace(/,/g, '')) * SUFFIX_MULTIPLIERS[suffix.toLowerCase()];
  // Drops floating-point noise from the suffix, e.g. 1.1M
  return Number(`${sign}${parseFloat(value.toFixed(6))}`);
}

export interface NumberRules {
  min: number;
  max: number;
  integer?: boolean;
  /** Read a comma as the decimal point ("0,5"), for values too small to need separators. */
  decimalComma?: boolean;
  /** Value for an emptied field; leave undefined when the field needs a number. */
  emptyValue?: number | null;
  /** How bounds are written in the note. */
  format?: (value: number) => string;
}

/**
 * Turn the text of a finished edit into a value within bounds. `value` is
 * undefined when the text is not usable (keep the old value); `note` tells the
 * user about any difference from what they typed.
 */
export function commitNumber(
  raw: string,
  { min, max, integer = false, decimalComma = false, emptyValue, format = String }: NumberRules,
): { value: number | null | undefined; note: string | null } {
  if (raw.trim() === '' && emptyValue !== undefined) return { value: emptyValue, note: null };
  const parsed = parseNumber(decimalComma ? raw.replace(',', '.') : raw);
  if (parsed === null) {
    return { value: undefined, note: 'Not a number we can read; kept the previous value.' };
  }
  const value = integer ? Math.round(parsed) : parsed;
  if (value < min) return { value: min, note: `Raised to the minimum, ${format(min)}.` };
  if (value > max) return { value: max, note: `Lowered to the maximum, ${format(max)}.` };
  return { value, note: null };
}

/** End age of a yearly expense after its start moves: it keeps its length, up to age 120. */
export function shiftEndAge(startAge: number, endAge: number, newStartAge: number): number {
  return Math.min(newStartAge + (endAge - startAge), 120);
}
