import { PGlite, type Transaction } from '@electric-sql/pglite'
import type { Db } from '@/lib/db/sql'

// Starting PGlite takes seconds, so tests share one engine and each "fresh database" is a new schema.
// Tests in a file run one at a time; each call switches the session to its own schema first.
let engine: Promise<PGlite> | undefined
let activeSchema = ''
let schemas = 0

function txDb(tx: Transaction): Db {
  return {
    query: async (text, params) => ({ rows: (await tx.query(text, params)).rows as never[] }),
    exec: async (sql) => {
      await tx.exec(sql)
    },
    transaction: () => Promise.reject(new Error('Nested transactions are not supported')),
  }
}

/** An empty Postgres database (a new schema in the shared PGlite) behind the app's `Db` interface. */
export async function freshDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  engine ??= PGlite.create()
  const pg = await engine
  const schema = `test_${++schemas}`
  await pg.exec(`CREATE SCHEMA ${schema}`)
  const switchSchema = async () => {
    if (activeSchema === schema) return
    await pg.exec(`SET search_path TO ${schema}`)
    activeSchema = schema
  }
  const db: Db = {
    query: async (text, params) => {
      await switchSchema()
      return { rows: (await pg.query(text, params)).rows as never[] }
    },
    exec: async (sql) => {
      await switchSchema()
      await pg.exec(sql)
    },
    transaction: async (fn) => {
      await switchSchema()
      return pg.transaction((tx) => fn(txDb(tx)))
    },
  }
  return {
    db,
    close: async () => {
      await pg.exec(`DROP SCHEMA ${schema} CASCADE`)
      if (activeSchema === schema) activeSchema = ''
    },
  }
}
