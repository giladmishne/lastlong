import type { FirePlan, StressEvent } from '../engine/types';
import { createDefaultPlan } from './defaults';

/**
 * Preset inflation spikes from when a spike replaced normal inflation; it is now
 * added to it. The market drop tells the 2008 and pandemic recessions apart.
 */
const V1_PRESET_SPIKES: Array<
  Pick<StressEvent, 'type' | 'marketDropPercent'> & { oldSpike: number; newSpike: number }
> = [
  { type: 'recession', marketDropPercent: -40, oldSpike: 0.02, newSpike: 0 },
  { type: 'extendedBearMarket', marketDropPercent: -55, oldSpike: -0.02, newSpike: 0 },
  { type: 'aiDisruption', marketDropPercent: -15, oldSpike: 0.04, newSpike: 0.01 },
  { type: 'highInflation', marketDropPercent: -15, oldSpike: 0.09, newSpike: 0.06 },
  { type: 'housingCrash', marketDropPercent: -30, oldSpike: 0.01, newSpike: 0 },
  { type: 'recession', marketDropPercent: -35, oldSpike: 0.05, newSpike: 0.02 },
];

/**
 * Bring a plan saved by the first version (browser storage version 1 and `#plan=`
 * links) up to date where a value's meaning changed. Old defaults the user never
 * touched become the current ones; anything they entered is kept.
 */
export function upgradeV1Plan(plan: FirePlan): FirePlan {
  const defaults = createDefaultPlan();

  // Healthcare used to be ignored by the calculation; it is now charged while working
  const defaultHealthcare = defaults.expenses.categories.find((c) => c.name === 'Healthcare');
  const categories = plan.expenses.categories.map((c) =>
    c.name === 'Healthcare' && c.annual === 12_000 && defaultHealthcare
      ? { ...defaultHealthcare }
      : c,
  );

  const hasOldStateDefault =
    plan.personal.stateOfResidence === 'California' && plan.personal.stateEffectiveTaxRate === 0.093;

  return {
    ...plan,
    personal: hasOldStateDefault
      ? { ...plan.personal, stateEffectiveTaxRate: defaults.personal.stateEffectiveTaxRate }
      : plan.personal,
    expenses: {
      ...plan.expenses,
      categories,
      totalAnnual: categories.reduce((sum, c) => sum + c.annual, 0),
    },
    stressEvents: plan.stressEvents.map((event) => {
      const preset = V1_PRESET_SPIKES.find(
        (p) =>
          p.type === event.type &&
          p.marketDropPercent === event.marketDropPercent &&
          p.oldSpike === event.inflationSpike,
      );
      return preset ? { ...event, inflationSpike: preset.newSpike } : event;
    }),
  };
}
