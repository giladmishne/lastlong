import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { deleteSavedPlan, readSavedPlans, renameSavedPlan, savePlanAs } from '../saved-plans';
import { FULL_PLAN } from './full-plan';

const KEY = 'lastlong-saved-plans';
const names = () => readSavedPlans().map((saved) => saved.name);

let backing: Map<string, string>;
beforeEach(() => {
  backing = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => void backing.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('saved plans', () => {
  it('saves, replaces, renames and deletes by name', () => {
    savePlanAs('A', FULL_PLAN);
    savePlanAs('B', FULL_PLAN);
    expect(names()).toEqual(['B', 'A']);
    expect(readSavedPlans()[0].plan).toEqual(FULL_PLAN);

    const older = { ...FULL_PLAN, personal: { ...FULL_PLAN.personal, age: 55 } };
    savePlanAs('A', older);
    expect(names()).toEqual(['A', 'B']);
    expect(readSavedPlans()[0].plan.personal.age).toBe(55);

    renameSavedPlan('A', 'C');
    expect(names()).toEqual(['C', 'B']);
    expect(() => renameSavedPlan('C', 'B')).toThrow('already have');

    deleteSavedPlan('C');
    expect(names()).toEqual(['B']);
  });

  it('normalizes stored plans and skips unusable entries', () => {
    backing.set(KEY, JSON.stringify([null, { name: 'No plan' }, { name: 'Old', plan: { personal: { age: 51 } } }]));
    expect(names()).toEqual(['Old']);
    const [{ plan }] = readSavedPlans();
    expect(plan.personal.age).toBe(51);
    expect(plan.expenses.categories.length).toBeGreaterThan(0);

    backing.set(KEY, 'not json');
    expect(readSavedPlans()).toEqual([]);
  });

  it('reads as empty and reports a failed save when storage is blocked', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(readSavedPlans()).toEqual([]);
    expect(() => savePlanAs('A', FULL_PLAN)).toThrow('blocked');
  });
});
