'use client';

import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { ResponsiveContainer } from 'recharts';
import type { EventMarker } from './event-markers';

/** Width of a chart on a portrait page, in CSS pixels. */
const PRINT_WIDTH = 640;

/** True while the page prints. Updates at once, because printing doesn't wait for React. */
function usePrinting(): boolean {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const start = () => flushSync(() => setPrinting(true));
    const end = () => setPrinting(false);
    window.addEventListener('beforeprint', start);
    window.addEventListener('afterprint', end);
    return () => {
      window.removeEventListener('beforeprint', start);
      window.removeEventListener('afterprint', end);
    };
  }, []);
  return printing;
}

/**
 * Frame shared by the charts: a heading with units, a one-sentence summary that
 * doubles as the text alternative, a legend, and the key to numbered events.
 * Charts should turn animation off: printing would catch it halfway.
 */
export default function ChartFigure({
  title,
  units,
  summary,
  legend,
  markers = [],
  height,
  children,
}: {
  title: string;
  units: string;
  summary: string;
  legend: { label: string; color: string; line?: boolean }[];
  markers?: EventMarker[];
  height: number;
  children: React.ReactElement;
}) {
  const printing = usePrinting();

  return (
    <figure className="min-w-0 print:break-inside-avoid print:[print-color-adjust:exact]">
      <figcaption className="mb-3">
        <h4 className="text-sm font-semibold text-gray-900">
          {title} <span className="font-normal text-gray-600">({units})</span>
        </h4>
        <p className="mt-0.5 text-sm text-gray-600">{summary}</p>
      </figcaption>

      {/* In print, the drawing also scales to the page in case the paper is another size */}
      <div className="print:[&_*:has(svg)]:h-auto! print:[&_*:has(svg)]:w-full! print:[&_svg]:h-auto! print:[&_svg]:w-full!">
        <ResponsiveContainer width={printing ? PRINT_WIDTH : '100%'} height={height}>
          {children}
        </ResponsiveContainer>
      </div>

      {legend.length > 1 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
          {legend.map(({ label, color, line }) => (
            <li key={label} className="flex items-center gap-1.5">
              {line ? (
                <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: color }} />
              ) : (
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
              )}
              {label}
            </li>
          ))}
        </ul>
      )}

      {markers.length > 0 && (
        <div className="mt-3 border-t border-gray-100 pt-2 text-xs text-gray-600">
          <p className="font-medium text-gray-700">Numbered events</p>
          <ol className="mt-1 grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
            {markers.map((marker, i) => (
              <li key={marker.age} className="break-words">
                <span className="font-semibold" style={{ color: marker.color }}>
                  {i + 1}.
                </span>{' '}
                Age {marker.age}: {marker.text}
              </li>
            ))}
          </ol>
        </div>
      )}
    </figure>
  );
}
