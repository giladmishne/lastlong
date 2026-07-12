import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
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

/** Merge a parsed plan section over its defaults, ignoring non-object values. */
function mergeSection<T extends object>(defaults: T, parsed: unknown): T {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return defaults;
  }
  return { ...defaults, ...(parsed as Partial<T>) };
}

/**
 * Build a complete FirePlan from possibly-partial or older-schema parsed
 * JSON (e.g. old share URLs): each section is merged over the defaults so
 * missing fields get default values, arrays are taken whole from the parsed
 * plan when present, and normalization fills ids / recomputes derived fields.
 */
function normalizePlan(parsed: Partial<FirePlan>): FirePlan {
  const defaults = createDefaultPlan();

  const housing = mergeSection(defaults.housing, parsed.housing);
  // monthlyMortgagePayment is derived; recompute rather than trusting the JSON
  housing.monthlyMortgagePayment = computeMonthlyPayment(
    housing.mortgageBalance,
    housing.mortgageRate,
    housing.mortgageYearsLeft,
  );

  const expenses = mergeSection(defaults.expenses, parsed.expenses);
  expenses.totalAnnual = expenses.categories.reduce((sum, c) => sum + c.annual, 0);

  const assumptions = mergeSection(defaults.assumptions, parsed.assumptions);
  // Older plans could carry removed simulationMethod variants ('historical'/'both')
  if (assumptions.simulationMethod !== 'fixed' && assumptions.simulationMethod !== 'monteCarlo') {
    assumptions.simulationMethod = 'monteCarlo';
  }

  return {
    personal: mergeSection(defaults.personal, parsed.personal),
    // Plans saved before ids existed get ids assigned on import
    children: Array.isArray(parsed.children)
      ? parsed.children.map((c) => ({ ...c, id: c.id || generateId() }))
      : defaults.children,
    income: mergeSection(defaults.income, parsed.income),
    assets: mergeSection(defaults.assets, parsed.assets),
    expenses,
    housing,
    oneOffExpenses: Array.isArray(parsed.oneOffExpenses)
      ? parsed.oneOffExpenses
      : defaults.oneOffExpenses,
    inheritances: Array.isArray(parsed.inheritances)
      ? parsed.inheritances
      : defaults.inheritances,
    stressEvents: Array.isArray(parsed.stressEvents)
      ? parsed.stressEvents.map((e) => ({ ...e, id: e.id || generateId() }))
      : defaults.stressEvents,
    assumptions,
  };
}

// ---------------------------------------------------------------------------
// Store shape
// ---------------------------------------------------------------------------

interface PlanState {
  /** The full plan data the user is editing. */
  plan: FirePlan;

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
  resetPlan: () => void;
  importPlanFromJSON: (json: string) => void;

  // ── UI helpers ─────────────────────────────────────────────────────────
  setActiveTab: (tab: string) => void;
  setShowResults: (show: boolean) => void;
}

export type PlanStore = PlanState & PlanActions;

// ---------------------------------------------------------------------------
// Initial state factory
// ---------------------------------------------------------------------------

function initialState(): PlanState {
  return {
    plan: createDefaultPlan(),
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
        set({ isCalculating: true, showResults: false, calcError: null });

        // Yield a macrotask so the spinner paints before the synchronous simulation.
        await new Promise((resolve) => setTimeout(resolve, 0));

        try {
          // Dynamic import keeps the projection engine out of the initial bundle.
          const { runFullSimulation } = await import('../engine/projection');
          const plan = get().plan;
          const result = runFullSimulation(plan);

          set({ result, isCalculating: false, showResults: true });
        } catch (error) {
          console.error('Projection engine failed:', error);
          set({
            isCalculating: false,
            calcError: error instanceof Error ? error.message : 'Simulation failed',
          });
        }
      },

      // ── Plan lifecycle ───────────────────────────────────────────────────────

      resetPlan: () => set(initialState()),

      importPlanFromJSON: (json) => {
        try {
          const parsed = JSON.parse(json) as Partial<FirePlan>;
          if (typeof parsed !== 'object' || parsed === null) {
            throw new Error('Plan JSON must be an object');
          }

          set({
            plan: normalizePlan(parsed),
            result: null,
            showResults: false,
            calcError: null,
          });
        } catch (error) {
          console.error('Failed to import plan:', error);
          throw error;
        }
      },

      // ── UI helpers ───────────────────────────────────────────────────────────

      setActiveTab: (tab) => set({ activeTab: tab }),

      setShowResults: (show) => set({ showResults: show }),
    }),
    {
      name: 'lastlong-plan',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Persist only the plan itself — results are recomputable and UI state
      // (active tab, spinners, errors) should not survive a reload.
      partialize: (s) => ({ plan: s.plan }),
      // Saved plans go through the same normalization as imported share URLs,
      // so a plan persisted under an older schema rehydrates safely.
      merge: (persistedState, currentState) => {
        const persisted = persistedState as { plan?: Partial<FirePlan> } | null;
        if (!persisted?.plan || typeof persisted.plan !== 'object') {
          return currentState;
        }
        return { ...currentState, plan: normalizePlan(persisted.plan) };
      },
      // The page is prerendered with default state; rehydration is triggered
      // after mount (see page.tsx) to avoid a hydration mismatch, and before
      // the URL-hash import so a shared link overrides the saved plan.
      skipHydration: true,
    },
  ),
);
