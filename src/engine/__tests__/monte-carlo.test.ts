// Unit tests for the Monte Carlo module: random numbers, market sampling and
// the trial summary. Plan behavior in Monte Carlo runs is covered in
// simulation.test.ts.

import { describe, expect, it } from 'vitest';

import {
  createMarketSampler,
  runMonteCarloSimulation,
  XorShift128,
} from '@/engine/monte-carlo';
import type { MarketAssumptions, TrialRunner } from '@/engine/monte-carlo';

const MARKET: MarketAssumptions = {
  stockReturn: 0.07,
  stockVolatility: 0.17,
  bondReturn: 0.04,
  bondVolatility: 0.06,
  correlation: -0.2,
};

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

describe('createMarketSampler', () => {
  function sample(market: MarketAssumptions, years: number) {
    const stock = new Float64Array(years);
    const bond = new Float64Array(years);
    createMarketSampler(new XorShift128(42), market)(stock, bond);
    return { stock, bond };
  }
  const mean = (xs: Float64Array) => xs.reduce((sum, x) => sum + x, 0) / xs.length;
  const covariance = (xs: Float64Array, ys: Float64Array) => {
    const mx = mean(xs);
    const my = mean(ys);
    return xs.reduce((sum, x, i) => sum + (x - mx) * (ys[i] - my), 0) / xs.length;
  };
  const deviation = (xs: Float64Array) => Math.sqrt(covariance(xs, xs));

  it('realizes the stated compound returns, volatilities and correlation', () => {
    const { stock, bond } = sample(MARKET, 200_000);
    expect(Math.expm1(mean(stock.map(Math.log1p)))).toBeCloseTo(0.07, 2);
    expect(Math.expm1(mean(bond.map(Math.log1p)))).toBeCloseTo(0.04, 2);
    expect(Math.abs(deviation(stock) - 0.17)).toBeLessThan(0.002);
    expect(Math.abs(deviation(bond) - 0.06)).toBeLessThan(0.001);
    expect(covariance(stock, bond) / (deviation(stock) * deviation(bond))).toBeCloseTo(-0.2, 1);
  });

  it('returns exactly the expected returns without volatility', () => {
    const { stock, bond } = sample({ ...MARKET, stockVolatility: 0, bondVolatility: 0 }, 5);
    for (const r of stock) expect(r).toBeCloseTo(0.07, 12);
    for (const r of bond) expect(r).toBeCloseTo(0.04, 12);
  });
});

describe('runMonteCarloSimulation', () => {
  const params = { numTrials: 200, numYears: 30, seed: 42, market: MARKET };

  // Buy and hold: $1 in stocks, "failing" in the first year it is under $0.80
  const holdStocks: TrialRunner = (market, portfolioByYear) => {
    let balance = 1;
    let failureYear: number | null = null;
    for (let year = 0; year < portfolioByYear.length; year++) {
      balance *= 1 + market.stock[year];
      portfolioByYear[year] = balance;
      if (balance < 0.8 && failureYear === null) failureYear = year;
    }
    return failureYear;
  };

  it('is reproducible for the same seed', () => {
    expect(runMonteCarloSimulation(params, holdStocks)).toEqual(
      runMonteCarloSimulation(params, holdStocks),
    );
  });

  it('returns ordered percentiles for every year and counts every failure once', () => {
    const result = runMonteCarloSimulation(params, holdStocks);
    expect(result.percentilesByYear).toHaveLength(params.numYears);
    for (const p of result.percentilesByYear) {
      expect(p.p10).toBeLessThanOrEqual(p.p25);
      expect(p.p25).toBeLessThanOrEqual(p.p50);
      expect(p.p50).toBeLessThanOrEqual(p.p75);
      expect(p.p75).toBeLessThanOrEqual(p.p90);
    }
    const failures = result.failureYearDistribution.reduce((sum, f) => sum + f.count, 0);
    expect(failures).toBeGreaterThan(0);
    expect(result.successRate).toBeCloseTo(1 - failures / params.numTrials, 12);
  });

  it('interpolates percentiles and reports years as 0-based indexes', () => {
    let trial = 0;
    const result = runMonteCarloSimulation(
      { ...params, numTrials: 5, numYears: 2 },
      (_market, portfolioByYear) => {
        portfolioByYear[0] = trial * 10; // 0, 10, 20, 30, 40
        portfolioByYear[1] = 7;
        return trial++ === 0 ? 1 : null;
      },
    );
    expect(result.percentilesByYear[0]).toEqual({ year: 0, p10: 4, p25: 10, p50: 20, p75: 30, p90: 36 });
    expect(result.percentilesByYear[1].p50).toBe(7);
    expect(result.failureYearDistribution).toEqual([{ year: 1, count: 1 }]);
    expect(result.successRate).toBe(0.8);
  });
});
