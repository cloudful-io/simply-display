// Re-encrypts stored Google tokens, iCal addresses and photo copies with ENCRYPTION_KEY:
// `npm run rotate-key`. Set the old key as ENCRYPTION_KEY_PREVIOUS first (see src/lib/keyRotation.ts).
// Reads .env.local when it exists; variables set in the shell win. Prints counts, never secrets.
import pg from 'pg'
import { ENCRYPTION_KEY_PROBLEM, encryptionKey, PREVIOUS_KEY_PROBLEM, previousEncryptionKey } from '../src/lib/crypto.ts'
import { rotateEncryption, type RotationCount } from '../src/lib/keyRotation.ts'
import { clientDb } from '../src/lib/db/pg.ts'
import { photoStoreConfigured, rawBlobStore } from '../src/lib/photoStore.ts'

const fail = (message: string): never => {
  console.error(message)
  process.exit(1)
}

const url = process.env.DATABASE_URL?.trim()
if (!url) fail('DATABASE_URL is not set. Set it in .env.local or the shell, then run this again.')
if (!encryptionKey()) fail(ENCRYPTION_KEY_PROBLEM)
if (process.env.ENCRYPTION_KEY_PREVIOUS?.trim() && !previousEncryptionKey()) fail(PREVIOUS_KEY_PROBLEM)
if (!previousEncryptionKey()) console.warn('ENCRYPTION_KEY_PREVIOUS is not set: only checking that everything opens with ENCRYPTION_KEY.')
if (!photoStoreConfigured()) console.warn('BLOB_READ_WRITE_TOKEN is not set: photo copies are skipped.')

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  const report = await rotateEncryption(clientDb(client), photoStoreConfigured() ? rawBlobStore(process.env) : null)
  const line = (label: string, count: RotationCount | null) => {
    if (!count) return console.log(`${label}: skipped`)
    console.log(`${label}: ${count.rotated} re-encrypted, ${count.current} already on the new key, ${count.failed.length} failed`)
    for (const failure of count.failed) console.log(`  failed: ${failure}`)
  }
  line('Google tokens', report.googleTokens)
  line('iCal addresses', report.icalAddresses)
  line('Photos', report.photos)
  const failed = [report.googleTokens, report.icalAddresses, report.photos].some((c) => c && c.failed.length)
  if (failed) {
    console.error('Some values were not rotated. Keep ENCRYPTION_KEY_PREVIOUS set, fix the cause, and run this again.')
    process.exitCode = 1
  } else if (report.photos) {
    console.log('Done. ENCRYPTION_KEY_PREVIOUS can now be removed.')
  } else {
    console.log('Done, except photo copies: run again with BLOB_READ_WRITE_TOKEN before removing ENCRYPTION_KEY_PREVIOUS.')
  }
} finally {
  await client.end()
}
