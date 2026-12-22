import { ReferenceLine } from 'recharts';
import type { EventMarker } from './event-markers';

export const AXIS_TICK = { fontSize: 11, fill: '#6b7280' };

export const AGE_LABEL = {
  value: 'Age',
  position: 'insideBottom' as const,
  offset: -5,
  style: { fontSize: 12, fill: '#6b7280' },
};

/** Room above the plot for two rows of event numbers. */
export const CHART_MARGIN = { top: 28, right: 12, left: 0, bottom: 10 };

/** Vertical lines numbered to match the event list under the chart. */
export function eventLines(markers: EventMarker[]) {
  return markers.map((marker, i) => (
    <ReferenceLine
      key={marker.age}
      x={marker.age}
      stroke={marker.color}
      strokeDasharray="4 3"
      strokeOpacity={0.6}
      label={{
        value: i + 1,
        position: 'top',
        // Alternate rows so neighboring numbers don't overlap
        dy: i % 2 === 0 ? 0 : -11,
        style: { fontSize: 10, fill: marker.color, fontWeight: 600 },
      }}
    />
  ));
}

/** One line of a chart tooltip. */
export function TooltipRow({
  label,
  value,
  color,
  strong,
}: {
  label: string;
  value: string;
  color?: string;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-4 text-xs ${
        strong ? 'font-semibold text-gray-900' : 'text-gray-700'
      }`}
    >
      <span className="flex items-center gap-1.5">
        {color && (
          <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />
        )}
        {label}
      </span>
      <span>{value}</span>
    </div>
  );
}

export function TooltipCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-w-[200px] space-y-0.5 rounded-lg border border-gray-200 bg-white p-3 text-sm shadow-lg">
      {children}
    </div>
  );
}
