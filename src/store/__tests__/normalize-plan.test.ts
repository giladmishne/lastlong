import { describe, it, expect } from 'vitest';
import type { FirePlan, StressEvent } from '../../engine/types';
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

  it('converts old preset inflation spikes, once, and leaves other events alone', () => {
    const spike = (type: StressEvent['type'], marketDropPercent: number, inflationSpike: number) =>
      normalizePlan({
        ...FULL_PLAN,
        stressEvents: [
          { ...FULL_PLAN.stressEvents[0], presetKey: undefined, type, marketDropPercent, inflationSpike },
        ],
      }).stressEvents[0].inflationSpike;

    for (const [type, drop, oldSpike, newSpike] of [
      ['recession', -40, 0.02, 0],
      ['extendedBearMarket', -55, -0.02, 0],
      ['aiDisruption', -15, 0.04, 0.01],
      ['highInflation', -15, 0.09, 0.06],
      ['housingCrash', -30, 0.01, 0],
      ['recession', -35, 0.05, 0.02],
    ] as const) {
      expect(spike(type, drop, oldSpike)).toBe(newSpike);
      expect(spike(type, drop, newSpike)).toBe(newSpike);
    }
    expect(spike('custom', -40, 0.02)).toBe(0.02);
    expect(spike('recession', -40, 0.03)).toBe(0.03);
  });

  it('leaves events and retirement ages that have passed at their stored age', () => {
    const older: FirePlan = {
      ...FULL_PLAN,
      personal: { ...FULL_PLAN.personal, age: 80, spouseAge: 77 },
    };
    expect(normalizePlan(older)).toEqual(older);
  });
});
