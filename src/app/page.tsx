import Display from '@/components/Display'
import { readClientConfig } from '@/lib/config'

export const dynamic = 'force-dynamic'

export default function Home() {
  return <Display config={readClientConfig()} />
}
