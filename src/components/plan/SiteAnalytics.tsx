'use client';

import { Analytics } from '@vercel/analytics/react';

/** Page analytics without the query and fragment, which can hold a shared plan. */
export default function SiteAnalytics() {
  return (
    <Analytics beforeSend={(event) => ({ ...event, url: event.url.split(/[?#]/)[0] })} />
  );
}
