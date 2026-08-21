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

// D1: per-trial withdrawal strategy. Balance-dependent strategies must be
// computed from each trial's OWN balance, so the deterministic run supplies
// per-year non-discretionary net flows and each trial computes its own
// discretionary spend. Taxes inside trials are approximated by the
// deterministic year's tax (baked into nonDiscretionaryNetFlow).
export interface MonteCarloStrategyParams {
  type: 'percentOfPortfolio' | 'guardrails' | 'vpw';
  /** 0-based year index of the first retirement year; the strategy applies from here. */
  startYearIdx: number;
  /** Withdrawal rate as a DECIMAL fraction (0.04 = 4%); used by percentOfPortfolio. */
  withdrawalRate: number;
  /**
   * Deterministic discretionary living expenses per year (nominal $, 0 before
   * retirement). Guardrails spends this baseline in its first retirement year.
   */
  discretionaryBaseline: number[];
  /**
   * Per-year net flow EXCLUDING discretionary spending (all income − fixed
   * expenses − taxes ± contributions/lump sums, from the deterministic run).
   * Positive = net contribution. Each trial's cash flow for a strategy year is
   * nonDiscretionaryNetFlow[y] − (trial's own discretionary spend).
   */
  nonDiscretionaryNetFlow: number[];
  /**
   * Year-over-year inflation factor (1 + that year's stress-aware inflation
   * from the deterministic price index); used by guardrails.
   */
  inflationFactors: number[];
  /** Per-year VPW annuity factor (0 before retirement); used by vpw. */
  vpwFactors?: number[];
}

export interface MonteCarloParams {
  // Simulation
  numTrials: number;
  numYears: number;
  seed: number;

  // Returns. Convention matches the deterministic path: stockMean is the
  // expected STOCK return (nominalReturnRate), blended with bondMean by
  // stockAllocation.
  stockMean: number; // expected nominal annual stock return, e.g. 0.10
  stockVol: number; // standard deviation, e.g. 0.17
  bondMean: number; // e.g. 0.04
  bondVol: number; // e.g. 0.06
  correlation: number; // stock-bond correlation, e.g. -0.2
  stockAllocation: number | number[]; // 0-1, optionally one allocation per year
  /** Optional deterministic stock-return overrides (e.g. configured stress events). */
  stockReturnOverrides?: Array<number | null>;

  // Starting state
  initialPortfolio: number;

  // Annual cash flows (positive = contribution, negative = withdrawal)
  // Array of length numYears, or a function receiving the year index and the
  // START-of-year balance (cash flows apply before growth)
  annualCashFlows: number[] | ((year: number, portfolioBalance: number) => number);

  // D1: withdrawal strategy computed per trial. When set, years >=
  // startYearIdx ignore annualCashFlows and derive the flow from the trial's
  // own balance. Omit for 'constant' (precomputed annualCashFlows apply).
  strategy?: MonteCarloStrategyParams;
}

// ---------------------------------------------------------------------------
// Monte Carlo Result
// ---------------------------------------------------------------------------

export interface MonteCarloTrialResult {
  portfolioByYear: number[]; // portfolio balance at end of each year
  ruinYear: number | null; // 0-based year index the portfolio first hit 0, or null
}

// All `year` values below are 0-based year indexes (0 = first simulated
// year); callers map them to calendar years.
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
  const strategy = params.strategy;

  // Guardrails per-trial state (scalars only — the hot loop stays allocation-free)
  let guardrailsDiscretionary = 0;
  let guardrailsInitialWR = 0;

  for (let year = 0; year < params.numYears; year++) {
    // Generate correlated returns
    const generated = generateCorrelatedReturns(
      rng,
      params.stockMean,
      params.stockVol,
      params.bondMean,
      params.bondVol,
      params.correlation,
    );

    // Portfolio return based on allocation
    const stockReturn = params.stockReturnOverrides?.[year] ?? generated.stockReturn;
    const allocation = Array.isArray(params.stockAllocation)
      ? (params.stockAllocation[year] ?? params.stockAllocation.at(-1) ?? 0)
      : params.stockAllocation;
    const returnRate = portfolioReturn(stockReturn, generated.bondReturn, allocation);

    // Cash flow for the year. D1: balance-dependent withdrawal strategies
    // compute the discretionary spend from THIS trial's start-of-year
    // balance; otherwise use the precomputed deterministic cash flows.
    let cashFlow: number;
    if (strategy && year >= strategy.startYearIdx) {
      let discretionary: number;
      if (strategy.type === 'percentOfPortfolio') {
        discretionary = strategy.withdrawalRate * balance;
      } else if (strategy.type === 'vpw') {
        discretionary = balance * (strategy.vpwFactors?.[year] ?? 0);
      } else {
        // guardrails (simplified Guyton-Klinger): spend the deterministic
        // baseline in the first retirement year and record the initial
        // withdrawal rate; afterwards inflation-adjust the prior year's
        // discretionary, cutting 10% when the would-be withdrawal rate
        // exceeds 1.2x the initial rate and raising 10% below 0.8x.
        if (year === strategy.startYearIdx) {
          discretionary = strategy.discretionaryBaseline[year];
          const withdrawalNeed = Math.max(
            discretionary - strategy.nonDiscretionaryNetFlow[year],
            0,
          );
          guardrailsInitialWR = balance > 0 ? withdrawalNeed / balance : 0;
        } else {
          const candidate = guardrailsDiscretionary * strategy.inflationFactors[year];
          const withdrawalNeed = Math.max(
            candidate - strategy.nonDiscretionaryNetFlow[year],
            0,
          );
          const currentWR = balance > 0 ? withdrawalNeed / balance : Infinity;
          discretionary = candidate;
          if (guardrailsInitialWR > 0) {
            if (currentWR > guardrailsInitialWR * 1.2) discretionary = candidate * 0.9;
            else if (currentWR < guardrailsInitialWR * 0.8) discretionary = candidate * 1.1;
          }
        }
        guardrailsDiscretionary = discretionary;
      }
      cashFlow = strategy.nonDiscretionaryNetFlow[year] - discretionary;
    } else {
      cashFlow =
        typeof params.annualCashFlows === 'function'
          ? params.annualCashFlows(year, balance)
          : (params.annualCashFlows[year] ?? 0);
    }

    // Apply cash flows BEFORE growth, matching the deterministic path
    // (contributions/withdrawals happen during the year, then returns apply)
    balance += cashFlow;

    // Check for ruin (first year the balance can't cover the net outflow)
    if (balance <= 0) {
      if (ruinYear === null) ruinYear = year;
      balance = 0;
    }

    balance *= 1 + returnRate;

    portfolioByYear[year] = balance;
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

  // Calculate percentiles for each year (0-based year index, consistent with
  // failureYearDistribution; callers map indexes to calendar years)
  const percentilesByYear: MonteCarloSummary['percentilesByYear'] = [];

  for (let y = 0; y < numYears; y++) {
    // Sort the Float64Array in-place for percentile calculation
    const sorted = yearlyBalances[y].slice().sort();

    percentilesByYear.push({
      year: y,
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
