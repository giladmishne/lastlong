import { describe, expect, it } from 'vitest';
import { STRESS_EVENT_PRESETS, type FirePlan } from '@/engine/types';
import { createDefaultPlan } from '@/store/defaults';
import { upgradeV1Plan } from '@/store/upgrade-plan';
import { FULL_PLAN } from './full-plan';

const OLD_SPIKES: Record<string, number> = {
  recession2008: 0.02, greatDepression: -0.02, aiDisruption: 0.04,
  stagflation: 0.09, housingCrash: 0.01, pandemic: 0.05,
};

describe('upgradeV1Plan', () => {
  it('replaces untouched old defaults', () => {
    const current = createDefaultPlan();
    const old: FirePlan = {
      ...current,
      personal: { ...current.personal, stateEffectiveTaxRate: 0.093 },
      expenses: {
        ...current.expenses,
        categories: current.expenses.categories.map((c) =>
          c.name === 'Healthcare' ? { ...c, annual: 12_000 } : c,
        ),
        totalAnnual: current.expenses.totalAnnual + 8_000,
      },
    };
    expect(upgradeV1Plan(old)).toEqual(current);
  });

  it('keeps what the user entered', () => {
    expect(upgradeV1Plan(FULL_PLAN)).toEqual(FULL_PLAN);
  });

  it.each(Object.entries(OLD_SPIKES))('converts the old %s inflation spike', (key, oldSpike) => {
    const preset = STRESS_EVENT_PRESETS[key];
    const event = { ...preset, id: 'e', startAge: 60, enabled: true, inflationSpike: oldSpike };
    const [upgraded] = upgradeV1Plan({ ...FULL_PLAN, stressEvents: [event] }).stressEvents;
    expect(upgraded.inflationSpike).toBe(preset.inflationSpike);
  });
});
