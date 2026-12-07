import type { Client, Pool, PoolClient } from 'pg'
import type { Db } from './sql'

/** One connection (a `Client`, or a client checked out of a pool). */
function connectionDb(conn: Client | PoolClient): Db {
  const db: Db = {
    query: async (text, params) => ({ rows: (await conn.query(text, params)).rows }),
    exec: async (sql) => {
      await conn.query(sql)
    },
    transaction: async (fn) => {
      await conn.query('BEGIN')
      try {
        const result = await fn(db)
        await conn.query('COMMIT')
        return result
      } catch (error) {
        await conn.query('ROLLBACK')
        throw error
      }
    },
  }
  return db
}

export function clientDb(client: Client): Db {
  return connectionDb(client)
}

/** A pool: single statements use any connection; a transaction holds one until it ends. */
export function poolDb(pool: Pool): Db {
  return {
    query: async (text, params) => ({ rows: (await pool.query(text, params)).rows }),
    exec: async (sql) => {
      await pool.query(sql)
    },
    transaction: async (fn) => {
      const conn = await pool.connect()
      try {
        return await connectionDb(conn).transaction(fn)
      } finally {
        conn.release()
      }
    },
  }
}
