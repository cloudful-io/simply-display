import type { Metadata } from 'next'
import Display from '@/components/Display'
import Homepage from '@/components/Homepage'
import { currentHouseholdId } from '@/lib/household'
import { currentClientConfig } from '@/lib/householdConfig'

export const dynamic = 'force-dynamic'

/** The homepage is the one page search engines and Google's review should see. */
export async function generateMetadata(): Promise<Metadata> {
  if (await currentHouseholdId()) return {}
  return {
    title: 'Simply Display · A family photo frame with calendars, lists and weather',
    description:
      'Simply Display turns a tablet into an always-on photo frame with the time, the weather, your household’s Google calendars and the Google Tasks lists you share.',
    robots: { index: true, follow: true },
  }
}

/** A household's display (owner or paired tablet), or the public homepage for anyone else. */
export default async function Home() {
  if (!(await currentHouseholdId())) return <Homepage />
  return <Display config={await currentClientConfig()} />
}
