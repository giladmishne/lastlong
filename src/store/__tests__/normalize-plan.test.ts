import { describe, it, expect } from 'vitest';
import type { FirePlan } from '../../engine/types';
import { normalizePlan } from '../plan-store';
import { FULL_PLAN } from './full-plan';

describe('normalizePlan', () => {
  it('keeps every field of a complete plan', () => {
    expect(normalizePlan(JSON.parse(JSON.stringify(FULL_PLAN)))).toEqual(FULL_PLAN);
  });

  it('drops optional fields of the wrong type', () => {
    const plan = normalizePlan({
      ...FULL_PLAN,
      oneOffExpenses: [{ ...FULL_PLAN.oneOffExpenses[0], recurringEndAge: '63' }],
      stressEvents: [{ ...FULL_PLAN.stressEvents[0], presetKey: 7 }],
    } as unknown as FirePlan);
    expect(plan.oneOffExpenses[0]).not.toHaveProperty('recurringEndAge');
    expect(plan.stressEvents[0]).not.toHaveProperty('presetKey');
  });

  it('caps the length of lists', () => {
    const children = Array.from({ length: 5_000 }, () => FULL_PLAN.children[0]);
    expect(normalizePlan({ ...FULL_PLAN, children }).children).toHaveLength(100);
  });

  it('moves a Rent expense into housing only when no rent is set there', () => {
    const plan = (annualRent: number) =>
      normalizePlan({
        ...FULL_PLAN,
        housing: { ...FULL_PLAN.housing, ownsHome: false, annualRent },
        expenses: { ...FULL_PLAN.expenses, categories: [{ name: 'Rent', annual: 30_000 }] },
      });
    expect(plan(0).housing.annualRent).toBe(30_000);
    expect(plan(0).expenses.categories).toEqual([]);
    expect(plan(24_000).housing.annualRent).toBe(24_000);
    expect(plan(24_000).expenses.categories).toEqual([{ name: 'Rent', annual: 30_000 }]);
  });

  it('leaves events and retirement ages that have passed at their stored age', () => {
    const older: FirePlan = {
      ...FULL_PLAN,
      personal: { ...FULL_PLAN.personal, age: 80, spouseAge: 77 },
    };
    expect(normalizePlan(older)).toEqual(older);
  });
});
