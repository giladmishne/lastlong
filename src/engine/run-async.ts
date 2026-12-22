import type { WorkerReply } from './simulation-worker';
import type { FirePlan, SimulationResult } from './types';

/**
 * Runs the full simulation in its own Web Worker, so the page stays responsive
 * and several runs can go in parallel. Runs on the page's thread if the browser
 * cannot start the worker.
 */
export async function runSimulationAsync(plan: FirePlan): Promise<SimulationResult> {
  const reply = await runInWorker(plan);
  if (reply === null) return runInThread(plan);
  if ('error' in reply) throw new Error(reply.error);
  return reply.result;
}

/** Resolves to null if the worker cannot be created or loaded. */
function runInWorker(plan: FirePlan): Promise<WorkerReply | null> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./simulation-worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(null);
      return;
    }
    const finish = (reply: WorkerReply | null) => {
      worker.terminate();
      resolve(reply);
    };
    worker.onmessage = (event: MessageEvent<WorkerReply>) => finish(event.data);
    // The worker reports simulation errors as a reply, so this means it failed to load
    worker.onerror = () => finish(null);
    worker.postMessage(plan);
  });
}

async function runInThread(plan: FirePlan): Promise<SimulationResult> {
  const { runFullSimulation } = await import('./projection');
  // Yield a macrotask so the spinner paints before the synchronous simulation.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return runFullSimulation(plan);
}
