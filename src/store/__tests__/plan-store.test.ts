import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { FirePlan, SimulationResult } from '../../engine/types';
import { runSimulationAsync } from '../../engine/run-async';
import { parsePlan, usePlanStore } from '../plan-store';
import { createDefaultPlan } from '../defaults';
import { FULL_PLAN } from './full-plan';

vi.mock('../../engine/run-async', () => ({ runSimulationAsync: vi.fn() }));

/** Each started simulation, to be finished by the test. */
let runs: Array<{
  plan: FirePlan;
  resolve: (result: SimulationResult) => void;
  reject: (error: Error) => void;
}>;
const store = () => usePlanStore.getState();
const resultFor = (successRate: number) => ({ successRate }) as SimulationResult;

beforeEach(() => {
  runs = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(runSimulationAsync).mockImplementation(
    (plan) => new Promise((resolve, reject) => runs.push({ plan, resolve, reject })),
  );
  usePlanStore.setState(usePlanStore.getInitialState(), true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('calculate', () => {
  it('recalculates when the plan changed while it was running', async () => {
    const done = store().calculate();
    store().updatePersonal({ age: 45 });
    runs[0].resolve(resultFor(0.1));
    await vi.waitFor(() => expect(runs).toHaveLength(2));
    expect(store()).toMatchObject({ result: null, isCalculating: true });
    expect(runs[1].plan.personal.age).toBe(45);

    runs[1].resolve(resultFor(0.9));
    await done;
    expect(store()).toMatchObject({ result: { successRate: 0.9 }, showResults: true, isCalculating: false });
  });

  it('drops the outcome when the plan is replaced', async () => {
    const done = store().calculate();
    store().resetPlan();
    runs[0].resolve(resultFor(0.1));
    await done;
    expect(runs).toHaveLength(1);
    expect(store()).toMatchObject({ result: null, showResults: false, isCalculating: false });
  });

  it('shows the error of a failed run', async () => {
    const done = store().calculate();
    runs[0].reject(new Error('boom'));
    await done;
    expect(store()).toMatchObject({ calcError: 'boom', isCalculating: false, showResults: false });
  });
});

describe('replacing the plan', () => {
  it('keeps the replaced plan so it can be restored', () => {
    store().replacePlan(FULL_PLAN);
    store().resetPlan();
    expect(store().plan).toEqual(createDefaultPlan());
    expect(store().previousPlan).toEqual(FULL_PLAN);
  });

  it('does not lose the replaced plan to an untouched default', () => {
    const other = { ...FULL_PLAN, personal: { ...FULL_PLAN.personal, age: 60 } };
    store().replacePlan(FULL_PLAN);
    store().resetPlan();
    store().replacePlan(other);
    expect(store().previousPlan).toEqual(FULL_PLAN);
  });

  it('parses exported plans and rejects other JSON', () => {
    expect(parsePlan(JSON.stringify(FULL_PLAN))).toEqual(FULL_PLAN);
    for (const json of ['null', '[]', '{}', '{"personal":null}', 'nope']) {
      expect(() => parsePlan(json)).toThrow();
    }
  });
});

describe('blocked localStorage', () => {
  it('still edits and rehydrates', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('SecurityError');
      },
    });
    await usePlanStore.persist.rehydrate();
    store().updatePersonal({ age: 44 });
    expect(store().plan.personal.age).toBe(44);
  });
});
