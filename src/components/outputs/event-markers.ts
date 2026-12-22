import type { YearProjection } from '../../engine/types';
import type { DollarBasis } from '../../store/view-store';
import { eventText } from './dollars';
import { firstUnfundedYear } from './outcome';

export interface EventMarker {
  age: number;
  text: string;
  color: string;
}

const KEY_EVENTS = [
  / begins$/, // stress events
  /income reduced/,
  /^Income changed/,
  /retired/i,
  /Social Security/,
  /in college$/,
  /^Inheritance:/,
  /^Downsized home/,
  /^RMDs begin /,
  /Financial Independence/,
  /passes \(life expectancy\)/,
];

const ADVERSE = [/ begins$/, /income reduced/];
const WINDFALL = [/^Inheritance:/, /Financial Independence/];

const matches = (patterns: RegExp[], event: string) => patterns.some((p) => p.test(event));

/**
 * Events worth numbering on the charts, one marker per age: red for adverse
 * events, green for windfalls, indigo otherwise.
 */
export function extractEventMarkers(
  projections: YearProjection[],
  basis: DollarBasis,
): EventMarker[] {
  const unfundedAge = firstUnfundedYear(projections)?.age;
  return projections.flatMap((yr) => {
    const events = yr.events.filter((event) => matches(KEY_EVENTS, event));
    const shortfall = yr.age === unfundedAge;
    if (events.length === 0 && !shortfall) return [];
    const adverse = shortfall || events.some((event) => matches(ADVERSE, event));
    const windfall = events.some((event) => matches(WINDFALL, event));
    return [
      {
        age: yr.age,
        text: [
          ...events.map((event) => eventText(event, yr.priceIndex, basis)),
          ...(shortfall ? ['Expenses first go unfunded'] : []),
        ].join('; '),
        color: adverse ? '#dc2626' : windfall ? '#047857' : '#4f46e5',
      },
    ];
  });
}
