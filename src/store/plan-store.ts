import { create } from 'zustand';
import type {
  FirePlan,
  SimulationResult,
  LocationPreset,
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
import { createDefaultPlan } from './defaults';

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
  addChild: (child: Child) => void;
  removeChild: (index: number) => void;
  updateChild: (index: number, patch: Partial<Child>) => void;

  // ── One-off expenses ───────────────────────────────────────────────────
  addOneOffExpense: (expense: OneOffExpense) => void;
  removeOneOffExpense: (id: string) => void;

  // ── Inheritances ───────────────────────────────────────────────────────
  addInheritance: (inheritance: Inheritance) => void;
  removeInheritance: (id: string) => void;

  // ── Stress events ──────────────────────────────────────────────────────
  addStressEvent: (event: StressEvent) => void;
  removeStressEvent: (id: string) => void;
  toggleStressEvent: (id: string) => void;

  // ── Location preset ────────────────────────────────────────────────────
  applyLocationPreset: (preset: LocationPreset) => void;

  // ── Calculation ────────────────────────────────────────────────────────
  calculate: () => Promise<void>;

  // ── Plan lifecycle ─────────────────────────────────────────────────────
  resetPlan: () => void;
  exportPlanAsJSON: () => string;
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
  };
}

// ---------------------------------------------------------------------------
// Store implementation
// ---------------------------------------------------------------------------

export const usePlanStore = create<PlanStore>()((set, get) => ({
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
    set((s) => ({
      plan: { ...s.plan, housing: { ...s.plan.housing, ...patch } },
    })),

  updateAssumptions: (patch) =>
    set((s) => ({
      plan: { ...s.plan, assumptions: { ...s.plan.assumptions, ...patch } },
    })),

  // ── Children ─────────────────────────────────────────────────────────────

  addChild: (child) =>
    set((s) => ({
      plan: { ...s.plan, children: [...s.plan.children, child] },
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
        stressEvents: [...s.plan.stressEvents, event],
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

  // ── Location preset ──────────────────────────────────────────────────────

  applyLocationPreset: (preset) =>
    set((s) => {
      // Map preset names to US state names for tax/residence purposes.
      const PRESET_TO_STATE: Record<string, string> = {
        'Bay Area (SF/Berkeley/Oakland)': 'California',
        'New York City Metro': 'New York',
        'Seattle Metro': 'Washington',
        'Los Angeles Metro': 'California',
        'Boston Metro': 'Massachusetts',
        'Austin, TX': 'Texas',
        'Denver, CO': 'Colorado',
        'Portland, OR': 'Oregon',
        'Nashville, TN': 'Tennessee',
        'Midwest Average': 'Illinois',
        'Southeast Average': 'Georgia',
      };

      const stateName =
        PRESET_TO_STATE[preset.name] ?? s.plan.personal.stateOfResidence;

      // Category names that should receive the food multiplier.
      const FOOD_CATEGORIES = new Set([
        'Groceries & Household',
        'Dining Out',
      ]);

      // Category name that should receive the transport multiplier.
      const TRANSPORT_CATEGORIES = new Set(['Transportation']);

      const adjustedCategories = s.plan.expenses.categories.map((cat) => {
        if (FOOD_CATEGORIES.has(cat.name)) {
          return { ...cat, annual: Math.round(cat.annual * preset.foodMultiplier) };
        }
        if (TRANSPORT_CATEGORIES.has(cat.name)) {
          return { ...cat, annual: Math.round(cat.annual * preset.transportMultiplier) };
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
          personal: {
            ...s.plan.personal,
            stateOfResidence: stateName,
            stateEffectiveTaxRate: preset.stateIncomeTaxRate,
          },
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
    set({ isCalculating: true, showResults: false });

    try {
      // Dynamic import keeps the projection engine out of the initial bundle.
      const { runFullSimulation } = await import('../engine/projection');
      const plan = get().plan;
      const result = runFullSimulation(plan);

      set({ result, isCalculating: false, showResults: true });
    } catch (error) {
      console.error('Projection engine failed:', error);
      set({ isCalculating: false });
      throw error;
    }
  },

  // ── Plan lifecycle ───────────────────────────────────────────────────────

  resetPlan: () => set(initialState()),

  exportPlanAsJSON: () => {
    const { plan } = get();
    return JSON.stringify(plan, null, 2);
  },

  importPlanFromJSON: (json) => {
    try {
      const parsed = JSON.parse(json) as FirePlan;

      // Basic structural validation: ensure top-level keys exist.
      const requiredKeys: (keyof FirePlan)[] = [
        'personal',
        'children',
        'income',
        'assets',
        'expenses',
        'housing',
        'oneOffExpenses',
        'inheritances',
        'stressEvents',
        'assumptions',
      ];

      for (const key of requiredKeys) {
        if (!(key in parsed)) {
          throw new Error(`Missing required plan section: ${key}`);
        }
      }

      set({
        plan: parsed,
        result: null,
        showResults: false,
      });
    } catch (error) {
      console.error('Failed to import plan:', error);
      throw error;
    }
  },

  // ── UI helpers ───────────────────────────────────────────────────────────

  setActiveTab: (tab) => set({ activeTab: tab }),

  setShowResults: (show) => set({ showResults: show }),
}));
