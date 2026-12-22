import { afterEach, describe, it, expect, vi } from 'vitest';
import { createDefaultPlan } from '../../store/defaults';
import { runFullSimulation } from '../projection';
import { runSimulationAsync } from '../run-async';
import type { WorkerReply } from '../simulation-worker';
import type { FirePlan, SimulationResult } from '../types';

const plan = createDefaultPlan();
plan.assumptions.simulationMethod = 'fixed';

/** Stand-in for a browser Worker that answers every plan with `respond`. */
function stubWorker(respond: (worker: Worker, plan: FirePlan) => void) {
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class {
    terminate = terminate;
    postMessage(message: FirePlan) {
      setTimeout(() => respond(this as unknown as Worker, message), 0);
    }
  });
  return terminate;
}

const reply = (worker: Worker, data: WorkerReply) =>
  worker.onmessage!({ data } as MessageEvent<WorkerReply>);

afterEach(() => vi.unstubAllGlobals());

describe('runSimulationAsync', () => {
  it('returns each worker result to its own caller', async () => {
    const terminate = stubWorker((worker, message) =>
      reply(worker, { result: { fireAge: message.personal.age } as SimulationResult }),
    );
    const results = await Promise.all(
      [50, 60].map((age) => runSimulationAsync({ ...plan, personal: { ...plan.personal, age } })),
    );
    expect(results.map((result) => result.fireAge)).toEqual([50, 60]);
    expect(terminate).toHaveBeenCalledTimes(2);
  });

  it('rejects with the simulation error from the worker', async () => {
    stubWorker((worker) => reply(worker, { error: 'bad plan' }));
    await expect(runSimulationAsync(plan)).rejects.toThrow('bad plan');
  });

  it('runs on the page thread when the worker fails to load or is unavailable', async () => {
    const expected = runFullSimulation(plan);
    stubWorker((worker) => worker.onerror!({} as ErrorEvent));
    expect(await runSimulationAsync(plan)).toEqual(expected);

    vi.stubGlobal('Worker', undefined);
    expect(await runSimulationAsync(plan)).toEqual(expected);
  });
});
