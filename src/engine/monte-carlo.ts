// ============================================================================
// Monte Carlo Simulation Engine
// Seeded PRNG, correlated returns, log-normal sampling
// Designed to run 10,000 trials in <2 seconds in the browser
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
// Generate Correlated Returns
//
// Given stock and bond parameters and their correlation, generate a pair
// of correlated returns using the Cholesky decomposition approach.
// ---------------------------------------------------------------------------

export function generateCorrelatedReturns(
  rng: XorShift128,
  stockMean: number,
  stockVol: number,
  bondMean: number,
  bondVol: number,
  correlation: number,
): { stockReturn: number; bondReturn: number } {
  // Generate two independent standard normals
  const z1 = rng.nextGaussian();
  const z2 = rng.nextGaussian();

  // Apply Cholesky decomposition for correlation
  const z2Correlated = correlation * z1 + Math.sqrt(1 - correlation * correlation) * z2;

  // Convert to log-normal returns
  // For log-normal: mean of log returns = ln(1+mu) - sigma^2/2
  // We use the convention that stockMean and bondMean are arithmetic means
  const stockLogMean = Math.log(1 + stockMean) - (stockVol * stockVol) / 2;
  const bondLogMean = Math.log(1 + bondMean) - (bondVol * bondVol) / 2;

  const stockReturn = Math.exp(stockLogMean + stockVol * z1) - 1;
  const bondReturn = Math.exp(bondLogMean + bondVol * z2Correlated) - 1;

  return { stockReturn, bondReturn };
}

// ---------------------------------------------------------------------------
// Calculate Portfolio Return from Stock/Bond Allocation
// ---------------------------------------------------------------------------

export function portfolioReturn(
  stockReturn: number,
  bondReturn: number,
  stockAllocation: number,
): number {
  return stockReturn * stockAllocation + bondReturn * (1 - stockAllocation);
}

// ---------------------------------------------------------------------------
// Monte Carlo Parameters
// ---------------------------------------------------------------------------

export interface MonteCarloParams {
  // Simulation
  numTrials: number;
  numYears: number;
  seed: number;

  // Returns
  stockMean: number; // expected nominal annual return, e.g. 0.10
  stockVol: number; // standard deviation, e.g. 0.17
  bondMean: number; // e.g. 0.04
  bondVol: number; // e.g. 0.06
  correlation: number; // stock-bond correlation, e.g. -0.2
  stockAllocation: number; // 0-1

  // Starting state
  initialPortfolio: number;

  // Annual cash flows (positive = contribution, negative = withdrawal)
  // Array of length numYears, or a function that returns the amount for each year
  annualCashFlows: number[] | ((year: number, portfolioBalance: number) => number);

  // Optional: inflation rate for tracking real values
  inflationRate?: number;
}

// ---------------------------------------------------------------------------
// Monte Carlo Result
// ---------------------------------------------------------------------------

export interface MonteCarloTrialResult {
  portfolioByYear: number[]; // portfolio balance at end of each year
  ruinYear: number | null; // year portfolio hit 0, or null
}

export interface MonteCarloSummary {
  successRate: number; // fraction of trials that didn't ruin
  percentilesByYear: {
    year: number;
    p10: number;
    p25: number;
    p50: number;
    p75: number;
    p90: number;
  }[];
  failureYearDistribution: { year: number; count: number }[];
  medianEndingPortfolio: number;
  p10EndingPortfolio: number;
  p25EndingPortfolio: number;
  p75EndingPortfolio: number;
  p90EndingPortfolio: number;
}

// ---------------------------------------------------------------------------
// Run a Single Trial
// ---------------------------------------------------------------------------

function runSingleTrial(
  rng: XorShift128,
  params: MonteCarloParams,
): MonteCarloTrialResult {
  const portfolioByYear: number[] = new Array(params.numYears);
  let balance = params.initialPortfolio;
  let ruinYear: number | null = null;

  for (let year = 0; year < params.numYears; year++) {
    // Generate correlated returns
    const { stockReturn, bondReturn } = generateCorrelatedReturns(
      rng,
      params.stockMean,
      params.stockVol,
      params.bondMean,
      params.bondVol,
      params.correlation,
    );

    // Portfolio return based on allocation
    const returnRate = portfolioReturn(stockReturn, bondReturn, params.stockAllocation);

    // Apply return to portfolio
    balance *= 1 + returnRate;

    // Apply cash flows
    const cashFlow =
      typeof params.annualCashFlows === 'function'
        ? params.annualCashFlows(year, balance)
        : (params.annualCashFlows[year] ?? 0);

    balance += cashFlow;

    // Check for ruin
    if (balance <= 0 && ruinYear === null) {
      ruinYear = year;
      balance = 0;
    }

    portfolioByYear[year] = Math.max(balance, 0);
  }

  return { portfolioByYear, ruinYear };
}

// ---------------------------------------------------------------------------
// Run Full Monte Carlo Simulation
//
// Optimized for performance:
// - Pre-allocates arrays
// - Sorts in-place for percentile calculation
// - Avoids unnecessary object creation
// ---------------------------------------------------------------------------

export function runMonteCarloSimulation(params: MonteCarloParams): MonteCarloSummary {
  const { numTrials, numYears, seed } = params;
  const rng = new XorShift128(seed);

  // Storage for all ending balances by year (for percentile calculation)
  // We use a column-major approach: for each year, store all trial values
  const yearlyBalances: Float64Array[] = new Array(numYears);
  for (let y = 0; y < numYears; y++) {
    yearlyBalances[y] = new Float64Array(numTrials);
  }

  let successCount = 0;
  const failureYears: number[] = [];

  // Run all trials
  for (let trial = 0; trial < numTrials; trial++) {
    const result = runSingleTrial(rng, params);

    // Store balances for each year
    for (let y = 0; y < numYears; y++) {
      yearlyBalances[y][trial] = result.portfolioByYear[y];
    }

    if (result.ruinYear === null) {
      successCount++;
    } else {
      failureYears.push(result.ruinYear);
    }
  }

  // Calculate percentiles for each year
  const percentilesByYear: MonteCarloSummary['percentilesByYear'] = [];

  for (let y = 0; y < numYears; y++) {
    // Sort the Float64Array in-place for percentile calculation
    const sorted = yearlyBalances[y].slice().sort();

    percentilesByYear.push({
      year: y + 1,
      p10: getPercentile(sorted, 0.10),
      p25: getPercentile(sorted, 0.25),
      p50: getPercentile(sorted, 0.50),
      p75: getPercentile(sorted, 0.75),
      p90: getPercentile(sorted, 0.90),
    });
  }

  // Final year percentiles
  const lastYear = percentilesByYear[numYears - 1];

  // Failure year distribution
  const failureDistMap = new Map<number, number>();
  for (const fy of failureYears) {
    failureDistMap.set(fy, (failureDistMap.get(fy) ?? 0) + 1);
  }
  const failureYearDistribution = Array.from(failureDistMap.entries())
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => a.year - b.year);

  return {
    successRate: successCount / numTrials,
    percentilesByYear,
    failureYearDistribution,
    medianEndingPortfolio: lastYear?.p50 ?? 0,
    p10EndingPortfolio: lastYear?.p10 ?? 0,
    p25EndingPortfolio: lastYear?.p25 ?? 0,
    p75EndingPortfolio: lastYear?.p75 ?? 0,
    p90EndingPortfolio: lastYear?.p90 ?? 0,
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

// ---------------------------------------------------------------------------
// Utility: Calculate success rate for a given withdrawal rate
// Useful for finding the safe withdrawal rate
// ---------------------------------------------------------------------------

export function findSafeWithdrawalRate(
  initialPortfolio: number,
  numYears: number,
  targetSuccessRate: number,
  investmentParams: {
    stockMean: number;
    stockVol: number;
    bondMean: number;
    bondVol: number;
    correlation: number;
    stockAllocation: number;
  },
  seed: number = 42,
  numTrials: number = 5000,
): number {
  // Binary search for the withdrawal rate that achieves the target success rate
  let low = 0.02;
  let high = 0.08;
  let bestRate = 0.04;

  for (let iteration = 0; iteration < 20; iteration++) {
    const mid = (low + high) / 2;
    const annualWithdrawal = -initialPortfolio * mid;

    const result = runMonteCarloSimulation({
      numTrials,
      numYears,
      seed,
      ...investmentParams,
      initialPortfolio,
      annualCashFlows: new Array(numYears).fill(annualWithdrawal),
    });

    if (result.successRate >= targetSuccessRate) {
      bestRate = mid;
      low = mid;
    } else {
      high = mid;
    }
  }

  return Math.round(bestRate * 10000) / 10000;
}
