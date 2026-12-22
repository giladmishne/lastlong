// ============================================================================
// Characterization tests for the projection engine.
//
// These snapshots pin down CURRENT behavior (bugs and all) as a baseline for
// later fix waves. When a fix wave deliberately changes engine behavior, the
// snapshots should be regenerated and the diff explained in that wave's report.
// ============================================================================

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runFullSimulation } from '@/engine/projection';
import { STRESS_EVENT_PRESETS } from '@/engine/types';
import type { FirePlan, SimulationResult } from '@/engine/types';
import { createDefaultPlan } from '@/store/defaults';

// projection.ts derives the start year and birth years from
// `new Date().getFullYear()`, so freeze time for stable snapshots.
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-07-11T12:00:00Z'));
});

afterAll(() => {
  vi.useRealTimers();
});

// Distill each projection year to a small, rounded row so snapshots stay
// readable and are insensitive to fields we don't care about here.
function distill(result: SimulationResult) {
  return result.projections.map((p) => ({
    year: p.year,
    age: p.age,
    portfolioEnd: Math.round(p.portfolioEnd),
    totalIncome: Math.round(p.totalIncome),
    totalExpenses: Math.round(p.totalExpenses),
    totalTax: Math.round(p.totalTax),
    ssIncome: Math.round(p.socialSecurity + p.spouseSocialSecurity),
  }));
}

function summarize(result: SimulationResult) {
  return {
    years: result.projections.length,
    successRate: result.successRate,
    fireAge: result.fireAge,
    fireYear: result.fireYear,
    medianEndingPortfolio: result.medianEndingPortfolio,
  };
}

// Deterministic-only plan: 'fixed' skips Monte Carlo entirely.
function deterministicDefaultPlan(): FirePlan {
  const plan = createDefaultPlan();
  plan.assumptions.simulationMethod = 'fixed';
  return plan;
}

describe('runFullSimulation - deterministic scenario snapshots', () => {
  it('default plan (single, deterministic only)', () => {
    const result = runFullSimulation(deterministicDefaultPlan());
    expect(summarize(result)).toMatchSnapshot('summary');
    expect(distill(result)).toMatchSnapshot('yearly table');
  });

  it('married variant: spouse age 38, spouse income $90k, spouse SS at 67', () => {
    const plan = deterministicDefaultPlan();
    plan.personal.filingStatus = 'married';
    plan.personal.spouseAge = 38;
    plan.personal.spouseLifeExpectancy = 88;
    plan.income.spouseEarnedIncome = 90_000;
    plan.income.spouseSocialSecurityAge = 67; // default claiming age, auto-calculated benefit

    const result = runFullSimulation(plan);
    expect(summarize(result)).toMatchSnapshot('summary');
    expect(distill(result)).toMatchSnapshot('yearly table');
  });

  it('two children (ages 5 and 8, in-state college) with 2008-style recession at 55', () => {
    const plan = deterministicDefaultPlan();
    plan.children = [
      {
        id: 'child-a',
        name: 'Child A',
        age: 5,
        collegeType: 'inStatePublic',
        balance529: 20_000,
        annual529Contribution: 0,
        gradSchoolHelp: 0,
        rentSubsidy: 0,
        carHelp: 0,
        weddingHelp: 0,
        downPaymentHelp: 0,
        supportStartAge: 22,
        supportEndAge: 30,
      },
      {
        id: 'child-b',
        name: 'Child B',
        age: 8,
        collegeType: 'inStatePublic',
        balance529: 30_000,
        annual529Contribution: 0,
        gradSchoolHelp: 0,
        rentSubsidy: 0,
        carHelp: 0,
        weddingHelp: 0,
        downPaymentHelp: 0,
        supportStartAge: 22,
        supportEndAge: 30,
      },
    ];
    plan.stressEvents = [
      {
        ...STRESS_EVENT_PRESETS.recession2008,
        id: 'stress-recession-2008',
        startAge: 55,
        enabled: true,
      },
    ];

    const result = runFullSimulation(plan);
    expect(summarize(result)).toMatchSnapshot('summary');
    expect(distill(result)).toMatchSnapshot('yearly table');
  });

  it('retired start: age 66, no earned income, $1.5M traditional + $500k taxable (RMD/SS paths)', () => {
    const plan = deterministicDefaultPlan();
    plan.personal.age = 66; // birth year 1960 -> RMDs start at 75
    plan.income.earnedIncome = 0;
    plan.income.estimatedSSBenefit = 2_800; // monthly at FRA, claimed at default age 67
    plan.assets.taxableBrokerage = 500_000;
    plan.assets.traditional401k = 1_500_000;
    plan.assets.traditionalIRA = 0;
    plan.assets.rothIRA = 0;
    plan.assets.rothContributions = 0;
    plan.assets.hsa = 0;
    plan.assets.cashSavings = 0;
    plan.assets.annual401kContribution = 0;
    plan.assets.annualRothContribution = 0;
    plan.assets.annualTaxableContribution = 0;
    plan.assets.annualHSAContribution = 0;

    const result = runFullSimulation(plan);
    expect(summarize(result)).toMatchSnapshot('summary');
    expect(distill(result)).toMatchSnapshot('yearly table');
  });
});

describe('runFullSimulation - Monte Carlo structural assertions', () => {
  it('produces well-formed Monte Carlo results for the default plan', () => {
    const plan = createDefaultPlan(); // simulationMethod defaults to 'monteCarlo'
    plan.assumptions.monteCarloTrials = 2_000; // keep the test fast

    const result = runFullSimulation(plan);

    expect(result.successRate).toBeGreaterThanOrEqual(0);
    expect(result.successRate).toBeLessThanOrEqual(1);

    expect(result.monteCarloResults).toBeDefined();
    const mc = result.monteCarloResults!;
    expect(mc.successRate).toBe(result.successRate);

    // One percentile row per projected year, keyed by the same calendar years
    // as YearProjection.year (PortfolioChart joins the two on that key)
    expect(mc.percentilePortfolios).toHaveLength(result.projections.length);
    expect(mc.percentilePortfolios[0].year).toBe(result.projections[0].year);
    expect(mc.percentilePortfolios[mc.percentilePortfolios.length - 1].year).toBe(
      result.projections[result.projections.length - 1].year,
    );

    // Percentiles must be ordered within every year
    for (const p of mc.percentilePortfolios) {
      expect(p.p10).toBeLessThanOrEqual(p.p25);
      expect(p.p25).toBeLessThanOrEqual(p.p50);
      expect(p.p50).toBeLessThanOrEqual(p.p75);
      expect(p.p75).toBeLessThanOrEqual(p.p90);
    }

    // Top-level ending-portfolio percentiles ordered too
    expect(result.percentile10Portfolio).toBeLessThanOrEqual(result.percentile25Portfolio);
    expect(result.percentile25Portfolio).toBeLessThanOrEqual(result.medianEndingPortfolio);
    expect(result.medianEndingPortfolio).toBeLessThanOrEqual(result.percentile75Portfolio);
    expect(result.percentile75Portfolio).toBeLessThanOrEqual(result.percentile90Portfolio);

    // Failure years use the same calendar-year scale and fall in the horizon
    for (const f of mc.failureYearDistribution) {
      expect(f.year).toBeGreaterThanOrEqual(result.projections[0].year);
      expect(f.year).toBeLessThanOrEqual(
        result.projections[result.projections.length - 1].year,
      );
      expect(f.count).toBeGreaterThan(0);
    }
  });
});
