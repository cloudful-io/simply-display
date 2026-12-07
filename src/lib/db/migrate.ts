import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Db } from './sql'

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url))

const FILE = /^\d{4}_[a-z0-9_]+\.sql$/
// Any fixed number: concurrent runs wait for each other instead of applying a migration twice.
const LOCK_KEY = 2_062_180_001

/**
 * Applies the SQL files in `dir` that haven't run yet, in name order, each in its own transaction,
 * and returns the names it applied. Running it again applies nothing. A file that changed after it
 * was applied is an error: add a new migration instead of editing an old one.
 */
export async function migrate(db: Db, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name       text PRIMARY KEY,
    checksum   text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`)
  const files = (await readdir(dir)).filter((f) => FILE.test(f)).sort()
  const applied: string[] = []
  for (const file of files) {
    const name = file.replace(/\.sql$/, '')
    const sql = await readFile(join(dir, file), 'utf8')
    const checksum = createHash('sha256').update(sql).digest('hex')
    const ran = await db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY])
      const { rows } = await tx.query<{ checksum: string }>('SELECT checksum FROM schema_migrations WHERE name = $1', [name])
      if (rows.length > 0) {
        if (rows[0].checksum !== checksum) throw new Error(`Migration ${name} changed after it was applied`)
        return false
      }
      await tx.exec(sql)
      await tx.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum])
      return true
    })
    if (ran) applied.push(name)
  }
  return applied
}
