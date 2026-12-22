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

  it('leaves events and retirement ages that have passed at their stored age', () => {
    const older: FirePlan = {
      ...FULL_PLAN,
      personal: { ...FULL_PLAN.personal, age: 80, spouseAge: 77 },
    };
    expect(normalizePlan(older)).toEqual(older);
  });
});
