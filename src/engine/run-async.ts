import type { FirePlan, SimulationResult } from './types';

/** Runs the full simulation without loading the engine into the initial bundle. */
export async function runSimulationAsync(plan: FirePlan): Promise<SimulationResult> {
  const { runFullSimulation } = await import('./projection');
  return runFullSimulation(plan);
}
