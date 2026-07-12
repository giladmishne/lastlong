import type { YearProjection } from '../../engine/types';

export interface EventMarker {
  age: number;
  /** Event text, truncated to fit chart annotation labels. */
  label: string;
  color: string;
  /** The projection year the marker belongs to. */
  projection: YearProjection;
}

/** Substring match for projection-log events worth annotating on charts. */
function isKeyEvent(ev: string): boolean {
  return (
    ev.includes('retired') || ev.includes('Retired') ||
    ev.includes('Social Security') ||
    ev.includes('college') || ev.includes('College') ||
    ev.includes('Recession') || ev.includes('recession') ||
    ev.includes('AI') || ev.includes('Pandemic') || ev.includes('pandemic') ||
    ev.includes('Stagflation') || ev.includes('Bear Market') ||
    ev.includes('Health Crisis') || ev.includes('Housing') ||
    ev.includes('Inheritance') || ev.includes('inheritance') ||
    ev.includes('Financial Independence') ||
    ev.includes('RMD') ||
    ev.includes('income reduced') || ev.includes('Income changed')
  );
}

/**
 * Extract chart-annotation markers from the projections' event logs: the first
 * key event per age, colored red for adverse events (market shocks, income
 * loss, housing shocks), green for windfalls (inheritance, FI), indigo
 * otherwise.
 */
export function extractEventMarkers(projections: YearProjection[]): EventMarker[] {
  const markers: EventMarker[] = [];
  const seen = new Set<number>();
  for (const yr of projections) {
    if (seen.has(yr.age)) continue;
    for (const ev of yr.events) {
      if (!isKeyEvent(ev)) continue;
      const isNegative = ev.includes('reduced') || ev.includes('Recession') ||
        ev.includes('recession') || ev.includes('AI') || ev.includes('Pandemic') ||
        ev.includes('Stagflation') || ev.includes('Bear') || ev.includes('Crisis') ||
        ev.includes('Housing');
      const isPositive = ev.includes('Inheritance') || ev.includes('inheritance') ||
        ev.includes('Financial Independence');
      const color = isNegative ? '#ef4444' : isPositive ? '#10b981' : '#6366f1';
      const label = ev.length > 25 ? ev.slice(0, 22) + '...' : ev;
      markers.push({ age: yr.age, label, color, projection: yr });
      seen.add(yr.age);
      break;
    }
  }
  return markers;
}
