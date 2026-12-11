import { poolDb } from './pg'
import type { Db } from './sql'

let shared: Promise<Db> | undefined

/** The app's database: a shared pool, created on first use. */
export function getDb(env: NodeJS.ProcessEnv = process.env): Promise<Db> {
  if (!env.DATABASE_URL?.trim()) return Promise.reject(new Error('No database: DATABASE_URL is not set'))
  shared ??= import('pg')
    .then(({ default: pg }) => poolDb(new pg.Pool({ connectionString: env.DATABASE_URL!.trim(), max: 5 })))
    .catch((error: unknown) => {
      shared = undefined
      throw error
    })
  return shared
}
