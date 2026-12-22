import { describe, expect, it } from 'vitest';
import { runFullSimulation } from '../../../engine/projection';
import { createDefaultPlan } from '../../../store/defaults';
import { endingToBasis, eventText, portfolioChange, startBalance, toBasis } from '../dollars';
import { fmtChance, fmtFull } from '../format';
import { deriveRiskFlags } from '../risk-flags';

const plan = createDefaultPlan();
plan.assumptions.monteCarloTrials = 200;
const result = runFullSimulation(plan);

describe('dollar basis', () => {
  it("matches the engine's own today's-dollar values", () => {
    for (const yr of result.projections) {
      expect(Math.abs(toBasis(yr.portfolioEnd, yr.priceIndex, 'today') - yr.portfolioEndReal)).toBeLessThan(2);
    }
  });

  it("converts ending values at the last year's prices", () => {
    const { priceIndex } = result.projections.at(-1)!;
    expect(endingToBasis(priceIndex * 100, result, 'today')).toBeCloseTo(100);
    expect(endingToBasis(100, result, 'future')).toBe(100);
  });

  it('measures the yearly change with both year-ends in the same basis', () => {
    const [first, second] = result.projections;
    expect(portfolioChange(result.projections, 0, 'today')).toBeCloseTo(
      first.portfolioEnd / first.priceIndex - first.portfolioStart,
    );
    expect(portfolioChange(result.projections, 1, 'today')).toBeCloseTo(
      second.portfolioEnd / second.priceIndex - first.portfolioEnd / first.priceIndex,
    );
    expect(portfolioChange(result.projections, 1, 'future')).toBe(second.portfolioEnd - first.portfolioEnd);
  });

  it("opens each year at the previous year-end's value", () => {
    const { projections } = result;
    expect(startBalance(projections, 0, 'today')).toBe(projections[0].portfolioStart);
    for (let i = 1; i < projections.length; i++) {
      const prev = projections[i - 1];
      expect(startBalance(projections, i, 'today')).toBeCloseTo(prev.portfolioEnd / prev.priceIndex, 0);
    }
  });

  it("converts only the engine's own amount in event text", () => {
    expect(eventText('Kitchen: $50,000', 2, 'today')).toBe('Kitchen: $25,000');
    expect(eventText('Kitchen: $50,000', 2, 'future')).toBe('Kitchen: $50,000');
    expect(eventText('Aunt ($10,000, 50% probability)', 2, 'today')).toBe('Aunt ($5,000, 50% probability)');
    expect(eventText('Started Social Security at age 67 ($40,000/yr)', 2, 'today')).toBe(
      'Started Social Security at age 67 ($20,000/yr)',
    );
    // Amounts typed into names stay as typed
    expect(eventText('The $20k car, not $8,000: $20,000', 2, 'today')).toBe('The $20k car, not $8,000: $10,000');
    expect(eventText('Lose $5,000 a month begins', 2, 'today')).toBe('Lose $5,000 a month begins');
  });

  it('raises the same risk flags in either basis', () => {
    const count = (basis: 'today' | 'future') =>
      deriveRiskFlags(result.projections, basis, plan.personal.lifeExpectancy).length;
    expect(count('today')).toBe(count('future'));
  });
});

describe('formatting', () => {
  it('never shows an uncertain chance as 0% or 100%', () => {
    expect(fmtChance(0.996)).toBe('>99%');
    expect(fmtChance(0.004)).toBe('<1%');
    expect(fmtChance(1)).toBe('100%');
    expect(fmtChance(0)).toBe('0%');
    expect(fmtChance(0.794)).toBe('79%');
  });

  it('shows no negative zero', () => {
    expect(fmtFull(-0.2)).toBe('$0');
  });
});
