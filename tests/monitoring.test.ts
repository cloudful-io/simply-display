import { describe, expect, it, vi } from 'vitest'
import { onRequestError } from '@/instrumentation'
import { requestErrorEntry, withoutQuery } from '@/lib/monitoring'
import { config } from '@/proxy'

describe('monitoring', () => {
  it('drops query strings and fragments from addresses, such as pairing codes', () => {
    expect(withoutQuery('https://display.cloudful.io/pair/approve?code=K7P-4QD')).toBe('https://display.cloudful.io/pair/approve')
    expect(withoutQuery('/signin?deleted=revoked#x')).toBe('/signin')
    expect(withoutQuery('/settings#photos')).toBe('/settings')
    expect(withoutQuery('/')).toBe('/')
  })

  it('logs a server error as one JSON line, without headers or query strings', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const error = Object.assign(new Error('x'.repeat(400)), { digest: '12345' })
    onRequestError(
      error,
      { path: '/pair/approve?code=K7P-4QD', method: 'POST', headers: { cookie: 'sd_device=secret' } },
      { routerKind: 'App Router', routePath: '/pair/approve', routeType: 'action', renderSource: 'server-rendering', revalidateReason: undefined },
    )
    expect(log).toHaveBeenCalledTimes(1)
    const line = String(log.mock.calls[0][0])
    expect(line).not.toMatch(/secret|K7P|cookie/)
    expect(JSON.parse(line)).toEqual({
      level: 'error',
      event: 'request_error',
      method: 'POST',
      path: '/pair/approve',
      routePath: '/pair/approve',
      routeType: 'action',
      name: 'Error',
      message: 'x'.repeat(300),
      digest: '12345',
    })
    log.mockRestore()
  })

  it('describes thrown values that are not errors', () => {
    expect(requestErrorEntry('boom', { path: '/', method: 'GET' }, { routePath: '/', routeType: 'render' })).toMatchObject({
      name: 'string',
      message: 'boom',
    })
  })

  it("leaves Vercel's own paths (Web Analytics) to Vercel, and gates everything else", () => {
    const [pattern] = config.matcher
    const gated = (path: string) => new RegExp(`^${pattern}$`).test(path)
    expect(gated('/_vercel/insights/script.js')).toBe(false)
    expect(gated('/_vercel/insights/view')).toBe(false)
    expect(gated('/_next/static/chunk.js')).toBe(false)
    for (const path of ['/', '/settings', '/api/photos', '/pair/approve', '/vercel']) expect(gated(path), path).toBe(true)
  })
})
