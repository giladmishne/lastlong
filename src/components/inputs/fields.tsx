'use client';

import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { commitNumber } from './numbers';
import type { NumberRules } from './numbers';

const INPUT_CLASS =
  'w-full h-[42px] py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white';
const LABEL_CLASS = 'block text-sm font-medium text-gray-700 mb-1';

export function formatCurrency(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** Note for an event whose age has already passed, or undefined. */
export function pastEventNote(eventAge: number, currentAge: number): string | undefined {
  return eventAge < currentAge ? 'In the past, ignored' : undefined;
}

interface FieldTextProps {
  label: ReactNode;
  /** Keep the label for screen readers only (e.g. inside a table with headers). */
  hideLabel?: boolean;
  helpText?: ReactNode;
  /** Amber note shown under the field. */
  warning?: string;
}

function FieldText({ id, helpText, warning }: { id: string } & Pick<FieldTextProps, 'helpText' | 'warning'>) {
  return (
    <div id={id} aria-live="polite">
      {warning && <p className="text-xs text-amber-700 mt-1">{warning}</p>}
      {helpText && <p className="text-xs text-gray-500 mt-1">{helpText}</p>}
    </div>
  );
}

/** Required fields hold a number; optional ones may be left empty (null). */
type NumericValueProps =
  | { optional?: false; value: number; onChange: (v: number) => void }
  | { optional: true; value: number | null; onChange: (v: number | null) => void };

/**
 * Text input for numbers: the typed text is kept as is while editing and only
 * parsed and clamped on blur or Enter.
 */
function NumericField({
  label,
  hideLabel,
  helpText,
  warning,
  value,
  onCommit,
  rules,
  display = String,
  prefix,
  suffix,
  placeholder,
}: FieldTextProps & {
  value: number | null;
  onCommit: (v: number | null) => void;
  rules: NumberRules;
  /** Formatting used until the user starts typing. */
  display?: (value: number) => string;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  // Tied to the value it was written for, so it disappears once that changes
  const [note, setNote] = useState<{ text: string; value: number | null } | null>(null);

  const shownValue = value === null ? '' : display(value);

  function commit() {
    if (draft !== null && draft !== shownValue) {
      const result = commitNumber(draft, rules);
      const next = result.value === undefined ? value : result.value;
      setNote(result.note ? { text: result.note, value: next } : null);
      if (next !== value) onCommit(next);
    }
    setDraft(null);
  }

  return (
    <div>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : LABEL_CLASS}>
        {label}
      </label>
      <div className="relative">
        {prefix && (
          <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type="text"
          // The iPhone decimal keypad has no minus key
          inputMode={rules.min < 0 ? 'text' : 'decimal'}
          autoComplete="off"
          aria-describedby={`${id}-text`}
          placeholder={placeholder}
          value={draft ?? shownValue}
          onFocus={() => setNote(null)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className={`${INPUT_CLASS} ${prefix ? 'pl-7' : 'pl-3'} ${suffix ? 'pr-8' : 'pr-3'}`}
        />
        {suffix && (
          <span aria-hidden className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">
            {suffix}
          </span>
        )}
      </div>
      <FieldText
        id={`${id}-text`}
        warning={note && note.value === value ? note.text : warning}
        helpText={helpText}
      />
    </div>
  );
}

export function CurrencyInput({
  optional,
  onChange,
  ...field
}: FieldTextProps & NumericValueProps & { placeholder?: string }) {
  return (
    <NumericField
      {...field}
      onCommit={onChange as (v: number | null) => void}
      rules={{
        min: 0,
        max: Infinity,
        emptyValue: optional ? null : 0,
        format: (v) => `$${formatCurrency(v)}`,
      }}
      display={formatCurrency}
      prefix="$"
    />
  );
}

/**
 * Percent input for values stored as decimal fractions (0.03 = 3%).
 * `min` and `max` are whole-number percents.
 */
export function PercentInput({
  optional,
  value,
  onChange,
  min,
  max,
  ...field
}: FieldTextProps & NumericValueProps & { min: number; max: number; placeholder?: string }) {
  return (
    <NumericField
      {...field}
      value={value === null ? null : parseFloat((value * 100).toFixed(3))}
      onCommit={(v) => (onChange as (v: number | null) => void)(v === null ? null : v / 100)}
      rules={{
        min,
        max,
        decimalComma: true,
        emptyValue: optional ? null : undefined,
        format: (v) => `${v}%`,
      }}
      suffix="%"
    />
  );
}

/** Whole-number input for ages and numbers of years. */
export function IntegerInput({
  optional,
  onChange,
  min,
  max,
  ...field
}: FieldTextProps & NumericValueProps & { min: number; max: number; placeholder?: string }) {
  return (
    <NumericField
      {...field}
      onCommit={onChange as (v: number | null) => void}
      rules={{ min, max, integer: true, emptyValue: optional ? null : undefined }}
    />
  );
}

export function TextInput({
  label,
  hideLabel,
  value,
  onChange,
  placeholder,
}: {
  label: ReactNode;
  hideLabel?: boolean;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : LABEL_CLASS}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${INPUT_CLASS} px-3`}
      />
    </div>
  );
}

export function SelectInput<T extends string | number>({
  label,
  helpText,
  value,
  options,
  onChange,
}: {
  label: ReactNode;
  helpText?: ReactNode;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(options[e.target.selectedIndex].value)}
        aria-describedby={`${id}-text`}
        className={`${INPUT_CLASS} px-3`}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <FieldText id={`${id}-text`} helpText={helpText} />
    </div>
  );
}

export function SliderInput({
  label,
  helpText,
  value,
  onChange,
  min,
  max,
  step = 1,
  marks,
}: {
  /** Include the current value: the slider itself does not show it. */
  label: ReactNode;
  helpText?: ReactNode;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  /** Captions spread evenly under the slider. */
  marks?: string[];
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-describedby={`${id}-text`}
        className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
      />
      {marks && (
        <div className="flex justify-between gap-2 text-xs text-gray-500 mt-1">
          {marks.map((mark) => (
            <span key={mark}>{mark}</span>
          ))}
        </div>
      )}
      <FieldText id={`${id}-text`} helpText={helpText} />
    </div>
  );
}

export function CheckboxInput({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 shrink-0 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
      />
      {label}
    </label>
  );
}

/** On/off switch placed next to a visible heading that `label` repeats. */
export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="relative inline-flex shrink-0 items-center cursor-pointer">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only peer"
      />
      <div className="w-11 h-6 bg-gray-200 rounded-full peer-checked:bg-blue-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-300 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
      <span aria-hidden className="ml-2 text-sm text-gray-600 w-6">
        {checked ? 'Yes' : 'No'}
      </span>
    </label>
  );
}

export function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="shrink-0 p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
    >
      <Trash2 className="w-4 h-4" />
    </button>
  );
}
