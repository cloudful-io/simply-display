/**
 * The small database interface the helpers use. Production wraps a `pg` pool (see `pg.ts`); tests
 * wrap PGlite, a real Postgres engine that runs in-process.
 */
export interface Db {
  /** One parameterised statement. */
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>
  /** Several statements with no parameters, as in a migration file. */
  exec(sql: string): Promise<void>
  /** Runs `fn` in a transaction on one connection; it's rolled back if `fn` throws. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>
}

/**
 * A household's id, as found by one of the entry helpers in `entry.ts` (from an owner's Google
 * account or a device token). Household-scoped helpers take only this type, so an id typed in from a
 * request can't be passed without first being resolved.
 */
export type HouseholdId = string & { readonly __brand: 'HouseholdId' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Ids that come from outside (a device id in a form, say) are checked before they reach SQL. */
export function isUuid(value: string): boolean {
  return UUID.test(value)
}
