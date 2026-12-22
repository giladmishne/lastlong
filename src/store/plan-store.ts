import { create } from 'zustand';
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware';
import type {
  FirePlan,
  SimulationResult,
  PersonalInfo,
  IncomeInfo,
  Assets,
  Expenses,
  Housing,
  Assumptions,
  Child,
  OneOffExpense,
  Inheritance,
  StressEvent,
} from '../engine/types';
import { DEFAULT_EXPENSE_CATEGORIES } from '../engine/types';
import type { LocationTierPreset } from '../data/location-presets';
import { createDefaultPlan } from './defaults';
import { readSavedPlans } from './saved-plans';
import { runSimulationAsync } from '../engine/run-async';

/** Generate a unique id for list items (children, events, expenses). */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

/** Compute monthly P&I payment from balance, annual rate, and years remaining. */
function computeMonthlyPayment(balance: number, annualRate: number, years: number): number {
  if (balance <= 0 || years <= 0) return 0;
  if (annualRate <= 0) return Math.round(balance / (years * 12));
  const r = annualRate / 12;
  const n = years * 12;
  return Math.round((balance * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));
}

/** Merge only values with the same primitive shape as the default. */
function mergeValidated<T extends object>(defaults: T, parsed: unknown): T {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ...defaults };
  }
  const source = parsed as Record<string, unknown>;
  const result = { ...defaults } as Record<string, unknown>;
  for (const [key, fallback] of Object.entries(defaults)) {
    const value = source[key];
    if (typeof fallback === 'number') {
      if (typeof value === 'number' && Number.isFinite(value)) result[key] = value;
    } else if (fallback === null) {
      if (value === null || (typeof value === 'number' && Number.isFinite(value))) {
        result[key] = value;
      }
    } else if (typeof value === typeof fallback) {
      result[key] = value;
    }
  }
  return result as T;
}

/** Entries kept per list, so that a hostile link or file cannot stall the page. */
const MAX_LIST_LENGTH = 100;

function objectItems(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value
        .slice(0, MAX_LIST_LENGTH)
        .filter(
          (item): item is Record<string, unknown> =>
            typeof item === 'object' && item !== null && !Array.isArray(item),
        )
    : [];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Events may lie in the past: they stay at their stored age rather than moving to today. */
function clampEventAge(age: number): number {
  return clamp(age, 0, 120);
}

/**
 * Preset stress events saved while inflationSpike replaced inflation; it is now
 * added to it. An event with a preset's type, market drop and old spike gets the
 * preset's new spike. The market drop is part of the match because 0.02 is both
 * the old 2008 value and the new pandemic value, and both are recessions.
 * Custom events are left as they are.
 */
const OLD_PRESET_SPIKES: Array<
  Pick<StressEvent, 'type' | 'marketDropPercent'> & { oldSpike: number; newSpike: number }
> = [
  { type: 'recession', marketDropPercent: -40, oldSpike: 0.02, newSpike: 0 },
  { type: 'extendedBearMarket', marketDropPercent: -55, oldSpike: -0.02, newSpike: 0 },
  { type: 'aiDisruption', marketDropPercent: -15, oldSpike: 0.04, newSpike: 0.01 },
  { type: 'highInflation', marketDropPercent: -15, oldSpike: 0.09, newSpike: 0.06 },
  { type: 'housingCrash', marketDropPercent: -30, oldSpike: 0.01, newSpike: 0 },
  { type: 'recession', marketDropPercent: -35, oldSpike: 0.05, newSpike: 0.02 },
];

function currentInflationSpike(event: StressEvent): number {
  const old = OLD_PRESET_SPIKES.find(
    (preset) =>
      preset.type === event.type &&
      preset.marketDropPercent === event.marketDropPercent &&
      preset.oldSpike === event.inflationSpike,
  );
  return old ? old.newSpike : event.inflationSpike;
}

/**
 * Build a complete FirePlan from possibly-partial or older-schema parsed
 * JSON (e.g. old share URLs): each section is merged over the defaults so
 * missing fields get default values, arrays are taken whole from the parsed
 * plan when present, and normalization fills ids / recomputes derived fields.
 */
export function normalizePlan(parsed: Partial<FirePlan>): FirePlan {
  const defaults = createDefaultPlan();

  const personal = mergeValidated(defaults.personal, parsed.personal);
  if (!['single', 'married', 'headOfHousehold'].includes(personal.filingStatus)) {
    personal.filingStatus = defaults.personal.filingStatus;
  }
  personal.age = clamp(personal.age, 18, 100);
  personal.lifeExpectancy = clamp(personal.lifeExpectancy, personal.age, 120);
  personal.spouseAge = personal.spouseAge === null ? null : clamp(personal.spouseAge, 18, 100);
  personal.spouseLifeExpectancy =
    personal.spouseLifeExpectancy === null
      ? null
      : clamp(personal.spouseLifeExpectancy, personal.spouseAge ?? 18, 120);
  personal.stateEffectiveTaxRate = clamp(personal.stateEffectiveTaxRate, 0, 1);
  personal.stateRetirementTaxRate =
    personal.stateRetirementTaxRate === null ? null : clamp(personal.stateRetirementTaxRate, 0, 1);

  const housing = mergeValidated(defaults.housing, parsed.housing);
  for (const key of [
    'homeValue', 'mortgageBalance', 'mortgageRate', 'mortgageYearsLeft',
    'propertyTaxRate', 'homeInsurance', 'maintenanceAnnual', 'downsizeHomeValue',
    'downsizeProceedsNet', 'annualRent',
  ] as const) {
    housing[key] = Math.max(housing[key], 0);
  }
  housing.downsizeAge = clampEventAge(housing.downsizeAge);
  // monthlyMortgagePayment is derived; recompute rather than trusting the JSON
  housing.monthlyMortgagePayment = computeMonthlyPayment(
    housing.mortgageBalance,
    housing.mortgageRate,
    housing.mortgageYearsLeft,
  );

  const expenses = mergeValidated(defaults.expenses, parsed.expenses);
  const parsedCategories =
    typeof parsed.expenses === 'object' && parsed.expenses !== null
      ? (parsed.expenses as Partial<Expenses>).categories
      : undefined;
  expenses.categories = Array.isArray(parsedCategories)
    ? objectItems(parsedCategories).map((category, index) => ({
        name:
          typeof category.name === 'string' && category.name.trim()
            ? category.name
            : `Expense ${index + 1}`,
        annual:
          typeof category.annual === 'number' && Number.isFinite(category.annual)
            ? Math.max(category.annual, 0)
            : 0,
        ...(typeof category.inflationRate === 'number' &&
        Number.isFinite(category.inflationRate)
          ? { inflationRate: category.inflationRate }
          : {}),
      }))
    : defaults.expenses.categories.map((category) => ({ ...category }));
  // Older plans stored rent as an ordinary expense category
  if (!housing.ownsHome && housing.annualRent === 0) {
    housing.annualRent = expenses.categories
      .filter((c) => c.name === 'Rent')
      .reduce((sum, c) => sum + c.annual, 0);
    expenses.categories = expenses.categories.filter((c) => c.name !== 'Rent');
  }
  expenses.totalAnnual = expenses.categories.reduce((sum, c) => sum + c.annual, 0);
  if (expenses.retirementHealthcareOverride !== null) {
    expenses.retirementHealthcareOverride = Math.max(expenses.retirementHealthcareOverride, 0);
  }

  const assumptions = mergeValidated(defaults.assumptions, parsed.assumptions);
  // Older plans could carry removed simulationMethod variants ('historical'/'both')
  if (assumptions.simulationMethod !== 'fixed' && assumptions.simulationMethod !== 'monteCarlo') {
    assumptions.simulationMethod = 'monteCarlo';
  }
  if (!['constant', 'percentOfPortfolio', 'guardrails', 'vpw'].includes(assumptions.withdrawalStrategy)) {
    assumptions.withdrawalStrategy = defaults.assumptions.withdrawalStrategy;
  }
  assumptions.stockAllocation = clamp(assumptions.stockAllocation, 0, 1);
  assumptions.glidePathEndStocks = clamp(assumptions.glidePathEndStocks, 0, 1);
  assumptions.glidePathYears = clamp(assumptions.glidePathYears, 1, 100);
  assumptions.targetRetirementAge = clamp(assumptions.targetRetirementAge, 18, 100);
  assumptions.monteCarloTrials = clamp(Math.round(assumptions.monteCarloTrials), 1, 100_000);
  assumptions.withdrawalRate = clamp(assumptions.withdrawalRate, 0, 1);
  assumptions.socialSecurityReduction = clamp(assumptions.socialSecurityReduction, 0, 1);

  return {
    personal,
    // Plans saved before ids existed get ids assigned on import
    children: Array.isArray(parsed.children)
      ? objectItems(parsed.children).map((c) => {
          const child = mergeValidated<Child>(
            {
              id: generateId(), name: 'Child', age: 0, collegeType: 'none', balance529: 0,
              annual529Contribution: 0,
              gradSchoolHelp: 0, rentSubsidy: 0, carHelp: 0, weddingHelp: 0,
              downPaymentHelp: 0, supportStartAge: 22, supportEndAge: 30,
            },
            c,
          );
          if (!['inStatePublic', 'outOfStatePublic', 'private', 'none'].includes(child.collegeType)) {
            child.collegeType = 'none';
          }
          return child;
        })
      : defaults.children,
    income: (() => {
      const income = mergeValidated(defaults.income, parsed.income);
      income.earnedIncome = Math.max(income.earnedIncome, 0);
      income.spouseEarnedIncome = Math.max(income.spouseEarnedIncome, 0);
      income.annualRaisePercent = clamp(income.annualRaisePercent, -0.99, 1);
      income.spouseAnnualRaisePercent = clamp(income.spouseAnnualRaisePercent, -0.99, 1);
      income.socialSecurityAge = clamp(income.socialSecurityAge, 62, 70);
      income.spouseSocialSecurityAge =
        income.spouseSocialSecurityAge === null
          ? null
          : clamp(income.spouseSocialSecurityAge, 62, 70);
      income.spouseRetirementAge =
        income.spouseRetirementAge === null
          ? null
          : clamp(income.spouseRetirementAge, 18, 100);
      income.estimatedSSBenefit =
        income.estimatedSSBenefit === null ? null : Math.max(income.estimatedSSBenefit, 0);
      income.spouseSSBenefit =
        income.spouseSSBenefit === null ? null : Math.max(income.spouseSSBenefit, 0);
      for (const key of ['yearsWorked', 'spouseYearsWorked'] as const) {
        income[key] = income[key] === null ? null : clamp(Math.round(income[key]), 0, 60);
      }
      for (const key of ['averagePastEarnings', 'spouseAveragePastEarnings'] as const) {
        income[key] = income[key] === null ? null : Math.max(income[key], 0);
      }
      const parsedChanges =
        typeof parsed.income === 'object' && parsed.income !== null
          ? (parsed.income as Partial<IncomeInfo>).incomeChanges
          : undefined;
      income.incomeChanges = objectItems(parsedChanges).map((change) => {
        const normalized = mergeValidated(
          { age: personal.age, newIncome: 0, description: '' },
          change,
        );
        normalized.age = clampEventAge(normalized.age);
        normalized.newIncome = Math.max(normalized.newIncome, 0);
        return normalized;
      });
      if (personal.spouseAge !== null && income.spouseSocialSecurityAge === null) {
        income.spouseSocialSecurityAge = 67;
      }
      return income;
    })(),
    assets: (() => {
      const assets = mergeValidated(defaults.assets, parsed.assets);
      for (const key of Object.keys(assets) as Array<keyof Assets>) {
        if (typeof assets[key] === 'number') {
          (assets[key] as number) = Math.max(assets[key] as number, 0);
        }
      }
      assets.taxableCostBasisPercent = clamp(assets.taxableCostBasisPercent, 0, 1);
      return assets;
    })(),
    expenses,
    housing,
    oneOffExpenses: Array.isArray(parsed.oneOffExpenses)
      ? objectItems(parsed.oneOffExpenses).map((expense) => {
          const normalized = mergeValidated<OneOffExpense>(
            {
              id: generateId(), name: 'Expense', category: 'other', amount: 0,
              age: personal.age, recurring: false, inflationAdjusted: true,
            },
            expense,
          );
          normalized.amount = Math.max(normalized.amount, 0);
          normalized.age = clampEventAge(normalized.age);
          if (typeof expense.recurringEndAge === 'number' && Number.isFinite(expense.recurringEndAge)) {
            normalized.recurringEndAge = clamp(expense.recurringEndAge, normalized.age, 120);
          }
          return normalized;
        })
      : defaults.oneOffExpenses,
    inheritances: Array.isArray(parsed.inheritances)
      ? objectItems(parsed.inheritances).map((inheritance) => {
          const normalized = mergeValidated<Inheritance>(
            {
              id: generateId(), description: 'Inheritance', amount: 0,
              expectedAge: personal.age, probability: 1, taxable: false,
              isRetirementAccount: false,
            },
            inheritance,
          );
          normalized.amount = Math.max(normalized.amount, 0);
          normalized.expectedAge = clampEventAge(normalized.expectedAge);
          normalized.probability = clamp(normalized.probability, 0, 1);
          if (normalized.isRetirementAccount) normalized.taxable = false;
          return normalized;
        })
      : defaults.inheritances,
    stressEvents: Array.isArray(parsed.stressEvents)
      ? objectItems(parsed.stressEvents).map((event) => {
          const normalized = mergeValidated<StressEvent>(
            {
              id: generateId(), type: 'custom', name: 'Stress event', description: '',
              marketDropPercent: 0, incomeLossPercent: 0, incomeLossDurationYears: 0,
              extraExpenseAnnual: 0, extraExpenseDurationYears: 0, inflationSpike: 0,
              recoveryYears: 0, startAge: personal.age, enabled: true,
            },
            event,
          );
          normalized.marketDropPercent = clamp(normalized.marketDropPercent, -100, 100);
          normalized.incomeLossPercent = clamp(normalized.incomeLossPercent, -100, 100);
          normalized.incomeLossDurationYears = clamp(
            Math.round(normalized.incomeLossDurationYears), 0, 100,
          );
          normalized.extraExpenseAnnual = Math.max(normalized.extraExpenseAnnual, 0);
          normalized.extraExpenseDurationYears = clamp(
            Math.round(normalized.extraExpenseDurationYears), 0, 100,
          );
          normalized.inflationSpike = clamp(currentInflationSpike(normalized), -0.99, 1);
          normalized.recoveryYears = clamp(Math.round(normalized.recoveryYears), 0, 100);
          normalized.startAge = clampEventAge(normalized.startAge);
          if (typeof event.presetKey === 'string') normalized.presetKey = event.presetKey;
          return normalized;
        })
      : defaults.stressEvents,
    assumptions,
  };
}

/** Whether two plans hold the same values, regardless of how they were built. */
export function samePlan(a: FirePlan, b: FirePlan): boolean {
  return JSON.stringify(normalizePlan(a)) === JSON.stringify(normalizePlan(b));
}

/** Whether the plan holds nothing of the user's: it is still the default. */
export function isDefaultPlan(plan: FirePlan): boolean {
  return samePlan(plan, createDefaultPlan());
}

/** Largest plan JSON accepted from a link or file; a real plan is a few kilobytes. */
export const MAX_PLAN_BYTES = 1_000_000;

/** Read a plan from a share link or an exported file. Throws if it does not hold one. */
export function parsePlan(json: string): FirePlan {
  if (json.length > MAX_PLAN_BYTES) throw new Error('Plan is too large');
  const parsed = JSON.parse(json) as Partial<FirePlan> | null;
  if (typeof parsed?.personal !== 'object' || parsed.personal === null) {
    throw new Error('Not a Last Long plan');
  }
  return normalizePlan(parsed);
}

// ---------------------------------------------------------------------------
// Store shape
// ---------------------------------------------------------------------------

/** Message shown under the header until it is dismissed or replaced. */
export interface Notice {
  kind: 'info' | 'error';
  text: string;
  /** The plan that was just replaced; shown as an Undo button. */
  undoTo?: FirePlan;
}

interface PlanState {
  /** The full plan data the user is editing. */
  plan: FirePlan;

  /** The user's last plan that a switch would otherwise have lost, so it can be restored. */
  previousPlan: FirePlan | null;

  /** Changes with every plan switch; components that hold edit state use it as their key. */
  planVersion: number;

  notice: Notice | null;

  /** Simulation output – null until the user runs calculate(). */
  result: SimulationResult | null;

  /** Currently active tab in the UI. */
  activeTab: string;

  /** True while the projection engine is running. */
  isCalculating: boolean;

  /** True after a successful calculation (controls result panel visibility). */
  showResults: boolean;

  /** Error message from the last calculate() run – null when it succeeded. */
  calcError: string | null;
}

interface PlanActions {
  // ── Section-level updates ──────────────────────────────────────────────
  updatePersonal: (patch: Partial<PersonalInfo>) => void;
  updateIncome: (patch: Partial<IncomeInfo>) => void;
  updateAssets: (patch: Partial<Assets>) => void;
  updateExpenses: (patch: Partial<Expenses>) => void;
  updateHousing: (patch: Partial<Housing>) => void;
  updateAssumptions: (patch: Partial<Assumptions>) => void;

  // ── Children ───────────────────────────────────────────────────────────
  addChild: (child: Omit<Child, 'id'>) => void;
  removeChild: (index: number) => void;
  updateChild: (index: number, patch: Partial<Child>) => void;

  // ── One-off expenses ───────────────────────────────────────────────────
  addOneOffExpense: (expense: OneOffExpense) => void;
  removeOneOffExpense: (id: string) => void;

  // ── Inheritances ───────────────────────────────────────────────────────
  addInheritance: (inheritance: Inheritance) => void;
  removeInheritance: (id: string) => void;

  // ── Stress events ──────────────────────────────────────────────────────
  addStressEvent: (event: Omit<StressEvent, 'id'>) => void;
  removeStressEvent: (id: string) => void;
  toggleStressEvent: (id: string) => void;
  updateStressEvent: (id: string, patch: Partial<StressEvent>) => void;

  // ── Location preset ────────────────────────────────────────────────────
  applyLocationPreset: (preset: LocationTierPreset) => void;

  // ── Calculation ────────────────────────────────────────────────────────
  calculate: () => Promise<void>;

  // ── Plan lifecycle ─────────────────────────────────────────────────────
  /**
   * Switch to another plan and show `message` with an Undo button. The current
   * plan becomes previousPlan unless it is unchanged, the default or a saved plan.
   */
  replacePlan: (plan: FirePlan, message: string) => void;
  resetPlan: () => void;

  // ── UI helpers ─────────────────────────────────────────────────────────
  setActiveTab: (tab: string) => void;
  setShowResults: (show: boolean) => void;
  setNotice: (notice: Notice | null) => void;
}

export type PlanStore = PlanState & PlanActions;

// ---------------------------------------------------------------------------
// Initial state factory
// ---------------------------------------------------------------------------

function initialState(): PlanState {
  return {
    plan: createDefaultPlan(),
    previousPlan: null,
    planVersion: 0,
    notice: null,
    result: null,
    activeTab: 'personal',
    isCalculating: false,
    showResults: false,
    calcError: null,
  };
}

// ---------------------------------------------------------------------------
// Store implementation
// ---------------------------------------------------------------------------

/** Whether the browser refused the last attempt to read or save the plan. */
export const useStorageStatus = create(() => ({ failed: false }));

/** localStorage throws when the browser blocks it or it is full; the app then runs unsaved. */
const safeLocalStorage: StateStorage = {
  getItem: (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      useStorageStatus.setState({ failed: true });
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      localStorage.setItem(key, value);
      useStorageStatus.setState({ failed: false });
    } catch (error) {
      console.warn('The plan could not be saved in this browser:', error);
      useStorageStatus.setState({ failed: true });
    }
  },
  removeItem: (key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing was stored
    }
  },
};

/** Identifies the newest calculation, so that an older one still running cannot set the result. */
let latestCalculation = 0;

export const usePlanStore = create<PlanStore>()(
  persist(
    (set, get) => ({
      ...initialState(),

      // ── Section-level updates ────────────────────────────────────────────────

      updatePersonal: (patch) =>
        set((s) => ({
          plan: { ...s.plan, personal: { ...s.plan.personal, ...patch } },
        })),

      updateIncome: (patch) =>
        set((s) => ({
          plan: { ...s.plan, income: { ...s.plan.income, ...patch } },
        })),

      updateAssets: (patch) =>
        set((s) => ({
          plan: { ...s.plan, assets: { ...s.plan.assets, ...patch } },
        })),

      updateExpenses: (patch) =>
        set((s) => ({
          plan: { ...s.plan, expenses: { ...s.plan.expenses, ...patch } },
        })),

      updateHousing: (patch) =>
        set((s) => {
          const housing = { ...s.plan.housing, ...patch };
          // monthlyMortgagePayment is derived from the mortgage inputs
          housing.monthlyMortgagePayment = computeMonthlyPayment(
            housing.mortgageBalance,
            housing.mortgageRate,
            housing.mortgageYearsLeft,
          );
          return { plan: { ...s.plan, housing } };
        }),

      updateAssumptions: (patch) =>
        set((s) => ({
          plan: { ...s.plan, assumptions: { ...s.plan.assumptions, ...patch } },
        })),

      // ── Children ─────────────────────────────────────────────────────────────

      addChild: (child) =>
        set((s) => ({
          plan: {
            ...s.plan,
            children: [...s.plan.children, { ...child, id: generateId() }],
          },
        })),

      removeChild: (index) =>
        set((s) => ({
          plan: {
            ...s.plan,
            children: s.plan.children.filter((_, i) => i !== index),
          },
        })),

      updateChild: (index, patch) =>
        set((s) => ({
          plan: {
            ...s.plan,
            children: s.plan.children.map((c, i) =>
              i === index ? { ...c, ...patch } : c,
            ),
          },
        })),

      // ── One-off expenses ─────────────────────────────────────────────────────

      addOneOffExpense: (expense) =>
        set((s) => ({
          plan: {
            ...s.plan,
            oneOffExpenses: [...s.plan.oneOffExpenses, expense],
          },
        })),

      removeOneOffExpense: (id) =>
        set((s) => ({
          plan: {
            ...s.plan,
            oneOffExpenses: s.plan.oneOffExpenses.filter((e) => e.id !== id),
          },
        })),

      // ── Inheritances ─────────────────────────────────────────────────────────

      addInheritance: (inheritance) =>
        set((s) => ({
          plan: {
            ...s.plan,
            inheritances: [...s.plan.inheritances, inheritance],
          },
        })),

      removeInheritance: (id) =>
        set((s) => ({
          plan: {
            ...s.plan,
            inheritances: s.plan.inheritances.filter((h) => h.id !== id),
          },
        })),

      // ── Stress events ────────────────────────────────────────────────────────

      addStressEvent: (event) =>
        set((s) => ({
          plan: {
            ...s.plan,
            stressEvents: [...s.plan.stressEvents, { ...event, id: generateId() }],
          },
        })),

      removeStressEvent: (id) =>
        set((s) => ({
          plan: {
            ...s.plan,
            stressEvents: s.plan.stressEvents.filter((e) => e.id !== id),
          },
        })),

      toggleStressEvent: (id) =>
        set((s) => ({
          plan: {
            ...s.plan,
            stressEvents: s.plan.stressEvents.map((e) =>
              e.id === id ? { ...e, enabled: !e.enabled } : e,
            ),
          },
        })),

      updateStressEvent: (id, patch) =>
        set((s) => ({
          plan: {
            ...s.plan,
            stressEvents: s.plan.stressEvents.map((e) =>
              e.id === id ? { ...e, ...patch } : e,
            ),
          },
        })),

      // ── Location preset ──────────────────────────────────────────────────────

      applyLocationPreset: (preset) =>
        set((s) => {
          // Category names that should receive the food multiplier.
          const FOOD_CATEGORIES = new Set([
            'Groceries & Household',
            'Dining Out',
          ]);

          // Category name that should receive the transport multiplier.
          const TRANSPORT_CATEGORIES = new Set(['Transportation']);

          // Multipliers apply to the DEFAULT baselines (not current values) so
          // re-applying or switching presets never compounds the adjustment.
          const baselines = new Map(
            DEFAULT_EXPENSE_CATEGORIES.map((c) => [c.name, c.annual]),
          );

          const adjustedCategories = s.plan.expenses.categories.map((cat) => {
            const base = baselines.get(cat.name);
            if (base !== undefined && FOOD_CATEGORIES.has(cat.name)) {
              return { ...cat, annual: Math.round(base * preset.foodMultiplier) };
            }
            if (base !== undefined && TRANSPORT_CATEGORIES.has(cat.name)) {
              return { ...cat, annual: Math.round(base * preset.transportMultiplier) };
            }
            if (cat.name === 'Utilities') {
              return { ...cat, annual: preset.utilitiesAnnual };
            }
            return cat;
          });

          const adjustedTotal = adjustedCategories.reduce(
            (sum, c) => sum + c.annual,
            0,
          );

          return {
            plan: {
              ...s.plan,
              housing: {
                ...s.plan.housing,
                homeValue: preset.homeValue,
                propertyTaxRate: preset.propertyTaxRate,
                homeInsurance: preset.homeInsurance,
              },
              expenses: {
                ...s.plan.expenses,
                categories: adjustedCategories,
                totalAnnual: adjustedTotal,
              },
            },
          };
        }),

      // ── Calculation ──────────────────────────────────────────────────────────

      calculate: async () => {
        const calculation = ++latestCalculation;
        set({ isCalculating: true, showResults: false, calcError: null });

        // The plan can be edited while the simulation runs; repeat until the
        // outcome belongs to the plan on screen.
        while (true) {
          const { plan } = get();
          let outcome: Partial<PlanState>;
          try {
            outcome = { result: await runSimulationAsync(plan), showResults: true };
          } catch (error) {
            console.error('Projection engine failed:', error);
            outcome = { calcError: error instanceof Error ? error.message : 'Simulation failed' };
          }

          if (calculation !== latestCalculation) return;
          if (get().plan === plan) {
            set({ ...outcome, isCalculating: false });
            return;
          }
        }
      },

      // ── Plan lifecycle ───────────────────────────────────────────────────────

      replacePlan: (plan, message) => {
        latestCalculation++;
        set((s) => {
          const unchanged = samePlan(s.plan, plan);
          const isKept =
            unchanged ||
            isDefaultPlan(s.plan) ||
            readSavedPlans().some((saved) => samePlan(saved.plan, s.plan));
          return {
            plan,
            previousPlan: isKept ? s.previousPlan : s.plan,
            planVersion: s.planVersion + 1,
            notice: { kind: 'info', text: message, undoTo: unchanged ? undefined : s.plan },
            result: null,
            isCalculating: false,
            showResults: false,
            calcError: null,
          };
        });
      },

      resetPlan: () => {
        get().replacePlan(createDefaultPlan(), 'Plan reset to the default values.');
        set({ activeTab: 'personal' });
      },

      // ── UI helpers ───────────────────────────────────────────────────────────

      setActiveTab: (tab) => set({ activeTab: tab }),

      setShowResults: (show) => set({ showResults: show }),

      setNotice: (notice) => set({ notice }),
    }),
    {
      name: 'lastlong-plan',
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      // Persist only the plans — results are recomputable and UI state
      // (active tab, spinners, errors) should not survive a reload.
      partialize: (s) => ({ plan: s.plan, previousPlan: s.previousPlan }),
      // Saved plans go through the same normalization as imported share URLs,
      // so a plan persisted under an older schema rehydrates safely.
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<
          Record<'plan' | 'previousPlan', Partial<FirePlan> | null>
        > | null;
        if (!persisted?.plan || typeof persisted.plan !== 'object') {
          return currentState;
        }
        return {
          ...currentState,
          plan: normalizePlan(persisted.plan),
          planVersion: currentState.planVersion + 1,
          previousPlan: persisted.previousPlan ? normalizePlan(persisted.previousPlan) : null,
        };
      },
      // The page is prerendered with default state; rehydration is triggered
      // after mount (see page.tsx) to avoid a hydration mismatch.
      skipHydration: true,
    },
  ),
);
