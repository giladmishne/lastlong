import { describe, it, expect, beforeAll } from 'vitest';

// Minimal localStorage stub — the store module is imported dynamically after
// this is installed, and rehydration is manual (skipHydration), so the stub
// is in place for every storage access.
const backing = new Map<string, string>();
beforeAll(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => void backing.set(k, v),
    removeItem: (k: string) => void backing.delete(k),
  };
});

describe('plan persistence', () => {
  it('rehydrates an older-schema saved plan through normalization', async () => {
    // Old-schema plan: partial sections, a child without an id, and a stale
    // simulationMethod variant that no longer exists.
    backing.set(
      'lastlong-plan',
      JSON.stringify({
        state: {
          plan: {
            personal: { age: 51 },
            children: [{ name: 'Kid', age: 9, collegeType: 'private' }],
            assumptions: { simulationMethod: 'historical' },
          },
        },
        version: 1,
      }),
    );

    const { usePlanStore } = await import('../plan-store');
    await usePlanStore.persist.rehydrate();

    const { plan } = usePlanStore.getState();
    expect(plan.personal.age).toBe(51);
    // Missing fields filled from defaults
    expect(plan.income.earnedIncome).toBeGreaterThan(0);
    expect(plan.expenses.categories.length).toBeGreaterThan(0);
    // Normalization: id assigned, stale enum coerced
    expect(plan.children[0].id).toBeTruthy();
    expect(plan.assumptions.simulationMethod).toBe('monteCarlo');
  });

  it('persists edits (plan only) and restores them on rehydrate', async () => {
    const { usePlanStore } = await import('../plan-store');

    usePlanStore.getState().updatePersonal({ age: 47 });
    usePlanStore.getState().setActiveTab('income');

    const saved = JSON.parse(backing.get('lastlong-plan')!);
    expect(saved.state.plan.personal.age).toBe(47);
    // Only the plan is persisted — no UI state, no results
    expect(saved.state.activeTab).toBeUndefined();
    expect(saved.state.result).toBeUndefined();

    // Simulate a reload restoring an earlier save: diverge in memory (which
    // also persists), put the earlier snapshot back in storage, rehydrate.
    const savedAt47 = backing.get('lastlong-plan')!;
    usePlanStore.getState().updatePersonal({ age: 30 });
    backing.set('lastlong-plan', savedAt47);
    await usePlanStore.persist.rehydrate();
    expect(usePlanStore.getState().plan.personal.age).toBe(47);
  });
});
