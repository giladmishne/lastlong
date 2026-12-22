// ============================================================================
// Monte Carlo Simulation Engine
// Seeded PRNG, correlated log-normal market returns, percentile summaries.
// The year-by-year plan logic is supplied by the caller (see projection.ts).
// Pure computation - no external API calls
// ============================================================================

// ---------------------------------------------------------------------------
// Seeded PRNG: xorshift128
// Fast, deterministic, good enough for financial simulations
// ---------------------------------------------------------------------------

export class XorShift128 {
  private state: [number, number, number, number];

  constructor(seed: number) {
    // Initialize state from a single seed using SplitMix32
    this.state = [0, 0, 0, 0];
    let s = seed >>> 0;
    for (let i = 0; i < 4; i++) {
      s += 0x9e3779b9;
      s = s >>> 0;
      let t = s ^ (s >>> 16);
      t = Math.imul(t, 0x85ebca6b);
      t = t >>> 0;
      t = t ^ (t >>> 13);
      t = Math.imul(t, 0xc2b2ae35);
      t = t >>> 0;
      t = t ^ (t >>> 16);
      this.state[i] = t >>> 0;
    }
    // Ensure state is never all zeros
    if (this.state.every((v) => v === 0)) {
      this.state[0] = 1;
    }
  }

  // Returns a number in [0, 1)
  next(): number {
    let t = this.state[3];
    const s = this.state[0];
    this.state[3] = this.state[2];
    this.state[2] = this.state[1];
    this.state[1] = s;
    t ^= t << 11;
    t = t >>> 0;
    t ^= t >>> 8;
    t ^= s ^ (s >>> 19);
    t = t >>> 0;
    this.state[0] = t;
    return (t >>> 0) / 4294967296;
  }

  // Box-Muller transform: generate a pair of standard normal random numbers
  nextGaussian(): number {
    let u1 = this.next();
    const u2 = this.next();
    // Avoid log(0)
    while (u1 === 0) u1 = this.next();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }
}

// ---------------------------------------------------------------------------
// Market Paths
//
// Return convention: expected returns are COMPOUND annual rates (what a
// lump sum grows at over the long run), the same meaning they have in the
// fixed projection. The median sampled year therefore returns exactly the
// input, and zero volatility reproduces the fixed path. The arithmetic average
// of sampled years is higher, by roughly volatility^2 / 2 (7% compound with
// 17% volatility averages about 8.3%). Volatility is the standard deviation of
// simple annual returns.
// ---------------------------------------------------------------------------

/** One nominal return per simulated year and asset class. */
export interface MarketPath {
  stock: ArrayLike<number>;
  bond: ArrayLike<number>;
}

export interface MarketAssumptions {
  stockReturn: number; // compound nominal annual return, e.g. 0.07
  stockVolatility: number; // standard deviation of annual returns, e.g. 0.17
  bondReturn: number;
  bondVolatility: number;
  correlation: number; // stock-bond correlation, e.g. -0.2
}

/**
 * Log-space standard deviation that gives simple annual returns the requested
 * standard deviation. With growth factor exp(m + s*z) and median exp(m) = 1 + r,
 * the variance is (1 + r)^2 * y * (y - 1) where y = exp(s^2); solve for y.
 */
function logVolatility(compoundReturn: number, volatility: number): number {
  const relative = volatility / (1 + compoundReturn);
  return Math.sqrt(Math.log((1 + Math.sqrt(1 + 4 * relative * relative)) / 2));
}

/** Returns a function that fills the arrays with a new correlated log-normal path. */
export function createMarketSampler(
  rng: XorShift128,
  market: MarketAssumptions,
): (stock: Float64Array, bond: Float64Array) => void {
  const stockLogReturn = Math.log(1 + market.stockReturn);
  const bondLogReturn = Math.log(1 + market.bondReturn);
  const stockLogVol = logVolatility(market.stockReturn, market.stockVolatility);
  const bondLogVol = logVolatility(market.bondReturn, market.bondVolatility);
  const { correlation } = market;
  const independentWeight = Math.sqrt(1 - correlation * correlation);

  return (stock, bond) => {
    for (let year = 0; year < stock.length; year++) {
      const zStock = rng.nextGaussian();
      const zBond = correlation * zStock + independentWeight * rng.nextGaussian();
      stock[year] = Math.exp(stockLogReturn + stockLogVol * zStock) - 1;
      bond[year] = Math.exp(bondLogReturn + bondLogVol * zBond) - 1;
    }
  };
}

// ---------------------------------------------------------------------------
// Monte Carlo Parameters and Result
// ---------------------------------------------------------------------------

export interface MonteCarloParams {
  numTrials: number;
  numYears: number;
  seed: number;
  market: MarketAssumptions;
}

/**
 * Simulates one trial on the given market path. Writes the end-of-year
 * portfolio for every year into `portfolioByYear` and returns the 0-based index
 * of the first year with unfunded expenses, or null if there was none. The
 * arrays are reused between trials.
 */
export type TrialRunner = (market: MarketPath, portfolioByYear: Float64Array) => number | null;

// All `year` values below are 0-based year indexes (0 = first simulated
// year); callers map them to calendar years.
export interface MonteCarloSummary {
  successRate: number; // fraction of trials that funded every year
  percentilesByYear: {
    year: number;
    p10: number;
    p25: number;
    p50: number;
    p75: number;
    p90: number;
  }[];
  failureYearDistribution: { year: number; count: number }[];
}

// ---------------------------------------------------------------------------
// Run Full Monte Carlo Simulation
// ---------------------------------------------------------------------------

export function runMonteCarloSimulation(
  params: MonteCarloParams,
  runTrial: TrialRunner,
): MonteCarloSummary {
  const { numTrials, numYears, seed, market } = params;
  const sampleMarket = createMarketSampler(new XorShift128(seed), market);
  const stock = new Float64Array(numYears);
  const bond = new Float64Array(numYears);
  const portfolioByYear = new Float64Array(numYears);

  // Balances of all trials for each year (for percentile calculation)
  const yearlyBalances = Array.from({ length: numYears }, () => new Float64Array(numTrials));
  const failuresByYear = new Array<number>(numYears).fill(0);

  for (let trial = 0; trial < numTrials; trial++) {
    sampleMarket(stock, bond);
    const failureYear = runTrial({ stock, bond }, portfolioByYear);
    if (failureYear !== null) failuresByYear[failureYear]++;
    for (let y = 0; y < numYears; y++) {
      yearlyBalances[y][trial] = portfolioByYear[y];
    }
  }

  const percentilesByYear = yearlyBalances.map((balances, year) => {
    const sorted = balances.sort();
    return {
      year,
      p10: getPercentile(sorted, 0.10),
      p25: getPercentile(sorted, 0.25),
      p50: getPercentile(sorted, 0.50),
      p75: getPercentile(sorted, 0.75),
      p90: getPercentile(sorted, 0.90),
    };
  });

  const failureYearDistribution = failuresByYear
    .map((count, year) => ({ year, count }))
    .filter((f) => f.count > 0);
  const failures = failuresByYear.reduce((sum, count) => sum + count, 0);

  return {
    successRate: (numTrials - failures) / numTrials,
    percentilesByYear,
    failureYearDistribution,
  };
}

// ---------------------------------------------------------------------------
// Percentile Helper (on a sorted array)
// ---------------------------------------------------------------------------

function getPercentile(sorted: Float64Array, p: number): number {
  const n = sorted.length;
  if (n === 0) return 0;

  const index = p * (n - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const frac = index - lower;

  if (lower === upper) return sorted[lower];
  return sorted[lower] * (1 - frac) + sorted[upper] * frac;
}
