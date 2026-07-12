// Unit tests for stable Monte Carlo helpers.
//
// Note: the internal percentile helper (getPercentile) is not exported, so it
// is covered indirectly via runMonteCarloSimulation. The engine uses a seeded
// XorShift128 PRNG (not Math.random), so full runs are reproducible per seed.

import { describe, expect, it } from 'vitest';

import {
  portfolioReturn,
  runMonteCarloSimulation,
  XorShift128,
} from '@/engine/monte-carlo';
import type { MonteCarloParams } from '@/engine/monte-carlo';

describe('portfolioReturn', () => {
  it('blends stock and bond returns by allocation', () => {
    expect(portfolioReturn(0.10, 0.04, 0.75)).toBeCloseTo(0.085, 12);
    expect(portfolioReturn(0.10, 0.04, 0)).toBe(0.04);
    expect(portfolioReturn(0.10, 0.04, 1)).toBe(0.10);
  });
});

describe('XorShift128', () => {
  it('is deterministic for a given seed and stays in [0, 1)', () => {
    const a = new XorShift128(42);
    const b = new XorShift128(42);
    for (let i = 0; i < 1000; i++) {
      const value = a.next();
      expect(value).toBe(b.next());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('produces different sequences for different seeds', () => {
    const a = new XorShift128(1);
    const b = new XorShift128(2);
    const aValues = Array.from({ length: 10 }, () => a.next());
    const bValues = Array.from({ length: 10 }, () => b.next());
    expect(aValues).not.toEqual(bValues);
  });
});

describe('runMonteCarloSimulation', () => {
  const params: MonteCarloParams = {
    numTrials: 200,
    numYears: 30,
    seed: 42,
    stockMean: 0.08,
    stockVol: 0.17,
    bondMean: 0.04,
    bondVol: 0.06,
    correlation: -0.2,
    stockAllocation: 0.75,
    initialPortfolio: 1_000_000,
    annualCashFlows: new Array(30).fill(-40_000),
  };

  it('is reproducible for the same seed', () => {
    const first = runMonteCarloSimulation(params);
    const second = runMonteCarloSimulation(params);
    expect(second).toEqual(first);
  });

  it('returns ordered percentiles for every year', () => {
    const result = runMonteCarloSimulation(params);
    expect(result.successRate).toBeGreaterThanOrEqual(0);
    expect(result.successRate).toBeLessThanOrEqual(1);
    expect(result.percentilesByYear).toHaveLength(params.numYears);
    for (const p of result.percentilesByYear) {
      expect(p.p10).toBeLessThanOrEqual(p.p25);
      expect(p.p25).toBeLessThanOrEqual(p.p50);
      expect(p.p50).toBeLessThanOrEqual(p.p75);
      expect(p.p75).toBeLessThanOrEqual(p.p90);
    }
  });

  // With zero volatility every trial is the deterministic blended path, which
  // pins the deterministic-alignment fixes: cash flows apply BEFORE growth,
  // and stockMean is the STOCK return blended with bonds by allocation.
  it('applies cash flows before growth using the deterministic blend convention', () => {
    const result = runMonteCarloSimulation({
      numTrials: 10,
      numYears: 3,
      seed: 7,
      stockMean: 0.10,
      stockVol: 0,
      bondMean: 0.04,
      bondVol: 0,
      correlation: 0,
      stockAllocation: 0.75,
      initialPortfolio: 1_000_000,
      annualCashFlows: [-100_000, -100_000, -100_000],
    });

    // blended return = 0.75 * 0.10 + 0.25 * 0.04 = 0.085
    let expected = 1_000_000;
    for (let y = 0; y < 3; y++) {
      expected = (expected - 100_000) * 1.085;
      expect(result.percentilesByYear[y].year).toBe(y); // 0-based year index
      expect(result.percentilesByYear[y].p50).toBeCloseTo(expected, 2);
    }
    expect(result.successRate).toBe(1);
  });

  it('reports the ruin year as a 0-based index consistent with percentiles', () => {
    const result = runMonteCarloSimulation({
      numTrials: 20,
      numYears: 4,
      seed: 7,
      stockMean: 0.10,
      stockVol: 0,
      bondMean: 0.04,
      bondVol: 0,
      correlation: 0,
      stockAllocation: 0.75,
      initialPortfolio: 100_000,
      annualCashFlows: new Array(4).fill(-60_000),
    });

    // Year 0: (100k - 60k) * 1.085 = 43.4k; year 1: 43.4k - 60k < 0 -> ruin
    expect(result.successRate).toBe(0);
    expect(result.failureYearDistribution).toEqual([{ year: 1, count: 20 }]);
  });
});
