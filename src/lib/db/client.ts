import { appMode } from '../mode'
import { poolDb } from './pg'
import type { Db } from './sql'

let shared: Promise<Db> | undefined

/**
 * The app's database, in household mode only. The `pg` driver is loaded on first use, so in
 * single-household mode (no DATABASE_URL) nothing connects to or loads a database.
 */
export function getDb(env: NodeJS.ProcessEnv = process.env): Promise<Db> {
  if (appMode(env) !== 'household') {
    return Promise.reject(new Error('No database: DATABASE_URL is not set, so the app is in single-household mode'))
  }
  shared ??= import('pg')
    .then(({ default: pg }) => poolDb(new pg.Pool({ connectionString: env.DATABASE_URL!.trim(), max: 5 })))
    .catch((error: unknown) => {
      shared = undefined
      throw error
    })
  return shared
}
