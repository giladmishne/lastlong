import { describe, expect, it } from 'vitest';

import { getSurvivalProbability, lookupPlanningLifeExpectancy } from '@/data/mortality-tables';

describe('planning life expectancy', () => {
  it('is 95 at 65 and never lower for younger people', () => {
    for (const age of [0, 25, 40, 55, 65]) expect(lookupPlanningLifeExpectancy(age)).toBe(95);
  });

  it('leaves a 10-20% chance of living longer from 65', () => {
    // CDC 2023: men 6,432 / 79,011 = 8.1%, women 12,715 / 87,354 = 14.6%
    expect(getSurvivalProbability(65, 95)).toBeCloseTo((0.0814 + 0.1456) / 2, 3);
  });

  it('keeps rising past the end of the table for the very old', () => {
    expect(lookupPlanningLifeExpectancy(80)).toBeGreaterThan(95);
    expect(lookupPlanningLifeExpectancy(100)).toBeGreaterThan(104);
  });
});
