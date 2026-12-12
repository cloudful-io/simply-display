/**
 * Rate limits for pairing, sign-in and ticking list items off. Fixed windows per key, counted in a store
 * every serverless instance shares (Postgres in production, memory in tests). Keys are hashes of
 * the limit's name and what it counts, so IP addresses and codes aren't stored as such.
 */
import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import type { Db } from './db/sql'

export interface Limit {
  name: string
  max: number
  windowMs: number
}

const MINUTES_10 = 10 * 60 * 1000

/**
 * Generous enough that normal use never reaches them: a tablet asks for a code every 10 minutes and
 * checks its status every 3 seconds (200 checks in 10 minutes), and an owner retries a mistyped
 * code a few times. Per-IP limits leave room for several tablets and people behind one connection.
 */
export const LIMITS = {
  /** New codes, per IP address and per tablet (its nonce). */
  pairStartPerIp: { name: 'pair-start:ip', max: 60, windowMs: MINUTES_10 },
  pairStartPerTablet: { name: 'pair-start:tablet', max: 20, windowMs: MINUTES_10 },
  /** Status checks, per IP address and per code. */
  pairStatusPerIp: { name: 'pair-status:ip', max: 1200, windowMs: MINUTES_10 },
  pairStatusPerCode: { name: 'pair-status:code', max: 400, windowMs: MINUTES_10 },
  /** Approval attempts, per IP address and per code typed. */
  approvePerIp: { name: 'approve:ip', max: 20, windowMs: MINUTES_10 },
  approvePerCode: { name: 'approve:code', max: 10, windowMs: MINUTES_10 },
  /** Starting Google sign-in, and the Auth.js routes (callback, sign-out), per IP address. */
  signInPerIp: { name: 'sign-in:ip', max: 20, windowMs: MINUTES_10 },
  authRoutesPerIp: { name: 'auth-routes:ip', max: 60, windowMs: MINUTES_10 },
  /** Ticking list items off (and Undo), per household and per IP address: a busy kitchen ticks a few dozen. */
  taskStatusPerHousehold: { name: 'task-status:household', max: 300, windowMs: MINUTES_10 },
  taskStatusPerIp: { name: 'task-status:ip', max: 300, windowMs: MINUTES_10 },
} satisfies Record<string, Limit>

export interface RateLimitStore {
  /** Counts one hit for `key` in the window starting at `windowStart`; returns the window's count. */
  hit(key: Buffer, windowStart: Date, now: Date): Promise<number>
}

/** Counts in the `rate_limits` table, atomically, so every instance sees the same counts. */
export function postgresStore(db: Db, cleanupChance = 0.02, random: () => number = Math.random): RateLimitStore {
  return {
    async hit(key, windowStart, now) {
      const { rows } = await db.query<{ count: number }>(
        `INSERT INTO rate_limits (key, window_start, count) VALUES ($1, $2, 1)
         ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
         RETURNING count`,
        [key, windowStart],
      )
      // Windows are 10 minutes; anything over an hour old is no longer counted.
      if (random() < cleanupChance) {
        await db.query(`DELETE FROM rate_limits WHERE window_start < $1::timestamptz - interval '1 hour'`, [now])
      }
      return Number(rows[0].count)
    },
  }
}

/** For tests: the same counting, in memory. */
export function memoryStore(): RateLimitStore & { counts: Map<string, number> } {
  const counts = new Map<string, number>()
  return {
    counts,
    async hit(key, windowStart) {
      const id = `${key.toString('hex')}@${windowStart.getTime()}`
      const count = (counts.get(id) ?? 0) + 1
      counts.set(id, count)
      return count
    },
  }
}

export type LimitResult = { ok: true } | { ok: false; retryAfterSeconds: number }

/** Counts one hit against each limit; refused if any is over, with the seconds until it resets. */
export async function checkLimits(
  store: RateLimitStore,
  hits: { limit: Limit; subject: string }[],
  now: Date = new Date(),
): Promise<LimitResult> {
  let retryAfterSeconds = 0
  for (const { limit, subject } of hits) {
    const start = Math.floor(now.getTime() / limit.windowMs) * limit.windowMs
    const key = createHash('sha256').update(`${limit.name}\n${subject}`).digest()
    const count = await store.hit(key, new Date(start), now)
    if (count > limit.max) {
      retryAfterSeconds = Math.max(retryAfterSeconds, Math.ceil((start + limit.windowMs - now.getTime()) / 1000))
    }
  }
  return retryAfterSeconds ? { ok: false, retryAfterSeconds } : { ok: true }
}

/**
 * The client's IP address, for rate-limit keys only. On Vercel the first `x-forwarded-for` entry is
 * the client (Vercel sets it); elsewhere it may be absent or set by the client, which only lets
 * someone spread their own requests over more keys. Never used to decide who someone is.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const ip = forwarded || headers.get('x-real-ip')?.trim() || ''
  return ip && ip.length <= 64 ? ip : 'unknown'
}

/** 429 with how long to wait. */
export function tooManyRequests(retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    { error: 'Too many requests. Try again later.', retryAfter: retryAfterSeconds },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds), 'Cache-Control': 'no-store' } },
  )
}

/** "Wait 3 minutes", for people. */
export function waitMessage(retryAfterSeconds: number): string {
  const minutes = Math.ceil(retryAfterSeconds / 60)
  return minutes <= 1 ? 'Wait a minute' : `Wait ${minutes} minutes`
}
