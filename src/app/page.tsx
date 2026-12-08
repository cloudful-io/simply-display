import Display from '@/components/Display'
import { currentClientConfig } from '@/lib/householdConfig'

export const dynamic = 'force-dynamic'

export default async function Home() {
  return <Display config={await currentClientConfig()} />
}
