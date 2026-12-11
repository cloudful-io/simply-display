import type { Instrumentation } from 'next'
import { requestErrorEntry } from '@/lib/monitoring'

/**
 * Server errors (pages, API routes, server actions, the proxy) as one JSON line each in Vercel's
 * runtime logs, where they can be searched for `"event":"request_error"`.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  console.error(JSON.stringify(requestErrorEntry(error, request, context)))
}
