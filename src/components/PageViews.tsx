'use client'

import { Analytics } from '@vercel/analytics/next'
import { withoutQuery } from '@/lib/monitoring'

/**
 * Vercel Web Analytics: counts page views without cookies. Addresses are sent without their query
 * string, so pairing codes and similar values never leave the site. Production builds only.
 */
export default function PageViews() {
  return <Analytics mode="production" beforeSend={(event) => ({ ...event, url: withoutQuery(event.url) })} />
}
