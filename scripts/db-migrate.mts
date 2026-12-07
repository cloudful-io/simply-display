// Applies pending database migrations to DATABASE_URL: `npm run db:migrate`.
// Reads .env.local when it exists; DATABASE_URL set in the shell wins.
import pg from 'pg'
import { migrate } from '../src/lib/db/migrate.ts'
import { clientDb } from '../src/lib/db/pg.ts'

const url = process.env.DATABASE_URL?.trim()
if (!url) {
  console.error('DATABASE_URL is not set. Set it in .env.local or the shell, then run this again.')
  process.exit(1)
}

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  const applied = await migrate(clientDb(client))
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.')
} finally {
  await client.end()
}
