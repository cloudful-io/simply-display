/**
 * Monitoring on Vercel (#30): server errors become one JSON line in Vercel's runtime logs (see
 * src/instrumentation.ts), and page views are counted by Vercel Web Analytics (src/components/PageViews.tsx).
 * Neither records headers, cookies, query strings or anything a household stores.
 */

/** A page or request address without its query string or fragment (pairing codes travel in queries). */
export function withoutQuery(url: string): string {
  return url.replace(/[?#].*$/, '')
}

const MAX_MESSAGE = 300

export interface RequestErrorEntry {
  level: 'error'
  event: 'request_error'
  method: string
  path: string
  routePath: string
  routeType: string
  name: string
  message: string
  /** React's id for an error from rendering, matching the one shown in the browser. */
  digest?: string
}

/** The log entry for a server error: what failed and where, never request headers or query strings. */
export function requestErrorEntry(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
): RequestErrorEntry {
  const err = error instanceof Error ? error : null
  const digest = typeof error === 'object' && error !== null && 'digest' in error ? String(error.digest) : undefined
  return {
    level: 'error',
    event: 'request_error',
    method: request.method,
    path: withoutQuery(request.path),
    routePath: context.routePath,
    routeType: context.routeType,
    name: err?.name ?? typeof error,
    message: (err?.message ?? String(error)).slice(0, MAX_MESSAGE),
    ...(digest ? { digest } : {}),
  }
}
