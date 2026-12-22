import { create } from 'zustand';
import type { ScenarioRun } from '../components/outputs/scenarios';

/** 'today' = today's purchasing power; 'future' = the dollars of each year. */
export type DollarBasis = 'today' | 'future';

interface ViewStore {
  basis: DollarBasis;
  setBasis: (basis: DollarBasis) => void;

  /** What-if runs, shared by the scenario table and the advice in the summary. */
  scenarioRun: ScenarioRun | null;
  setScenarioRun: (run: ScenarioRun) => void;
}

/** How results are displayed. Separate from the plan, and not saved. */
export const useViewStore = create<ViewStore>()((set) => ({
  basis: 'today',
  setBasis: (basis) => set({ basis }),
  scenarioRun: null,
  setScenarioRun: (scenarioRun) => set({ scenarioRun }),
}));
