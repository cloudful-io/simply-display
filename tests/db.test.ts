import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getDb } from '@/lib/db/client'
import {
  createHouseholdWithOwner,
  findDeviceByTokenHash,
  findOwnerByGoogleSub,
  NEW_HOUSEHOLD_NAME,
  signInOwner,
  type OwnerEntry,
} from '@/lib/db/entry'
import {
  addCalendar,
  addDevice,
  addPhoto,
  deleteHousehold,
  getGoogleGrant,
  getHousehold,
  getOwner,
  listCalendars,
  listDevices,
  listPhotos,
  listTaskLists,
  renameDevice,
  replaceTaskLists,
  revokeDevice,
  saveGoogleGrant,
  updateHouseholdSettings,
} from '@/lib/db/households'
import { migrate, MIGRATIONS_DIR } from '@/lib/db/migrate'
import type { Db, HouseholdId } from '@/lib/db/sql'
import { freshDb } from './helpers/pglite'

const bytes = (text: string) => Buffer.from(text)
const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv
const HOUSEHOLD_TABLES = ['households', 'owners', 'google_grants', 'devices', 'calendars', 'task_lists', 'photos'] as const

describe('getDb', () => {
  it('has no database without DATABASE_URL', async () => {
    await expect(getDb(env({}))).rejects.toThrow(/DATABASE_URL is not set/)
    await expect(getDb(env({ DATABASE_URL: '   ' }))).rejects.toThrow(/DATABASE_URL is not set/)
  })
})

describe('migrations', { timeout: 60_000 }, () => {
  it('run on a fresh database, then do nothing the second time', async () => {
    const { db, close } = await freshDb()
    try {
      expect(await migrate(db)).toEqual(['0001_households', '0002_device_token_rotation', '0003_rate_limits', '0004_drop_ical', '0005_task_lists'])
      expect(await migrate(db)).toEqual([])
      const { rows } = await db.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY table_name",
      )
      expect(rows.map((r) => r.table_name)).toEqual([
        'calendars',
        'devices',
        'google_grants',
        'households',
        'owners',
        'pairing_codes',
        'photos',
        'rate_limits',
        'schema_migrations',
        'task_lists',
      ])
    } finally {
      await close()
    }
  })

  it('drop iCal calendars and keep Google ones', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'migrations-'))
    const { db, close } = await freshDb()
    try {
      await cp(MIGRATIONS_DIR, dir, { recursive: true })
      await rm(join(dir, '0004_drop_ical.sql'))
      await rm(join(dir, '0005_task_lists.sql'))
      await migrate(db, dir)
      const { householdId } = await createHouseholdWithOwner(db, { name: 'iCal', googleSub: 'sub-ical', email: 'ical@example.com' })
      await db.query(
        "INSERT INTO calendars (household_id, source, google_calendar_id, display_name, position) VALUES ($1, 'google', 'g@group', 'Google', 0)",
        [householdId],
      )
      await db.query(
        "INSERT INTO calendars (household_id, source, encrypted_ical_url, display_name, position) VALUES ($1, 'ical', $2, 'iCal', 1)",
        [householdId, bytes('ical')],
      )
      expect(await migrate(db)).toEqual(['0004_drop_ical', '0005_task_lists'])
      expect((await listCalendars(db, householdId)).map((c) => c.displayName)).toEqual(['Google'])
      await expect(
        db.query("INSERT INTO calendars (household_id, source, display_name, position) VALUES ($1, 'ical', 'Again', 2)", [householdId]),
      ).rejects.toThrow()
      // What the app before this migration writes still works.
      await db.query(
        "INSERT INTO calendars (household_id, source, google_calendar_id, display_name, position) VALUES ($1, 'google', 'h@group', 'Old app', 2)",
        [householdId],
      )
    } finally {
      await close()
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('refuse a migration that changed after it was applied', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'migrations-'))
    const { db, close } = await freshDb()
    try {
      await cp(MIGRATIONS_DIR, dir, { recursive: true })
      await migrate(db, dir)
      await writeFile(join(dir, '0001_households.sql'), '-- edited\n', { flag: 'a' })
      await expect(migrate(db, dir)).rejects.toThrow(/0001_households changed/)
    } finally {
      await close()
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('roll back a migration that fails, so it runs again next time', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'migrations-'))
    const { db, close } = await freshDb()
    try {
      await writeFile(join(dir, '0001_good.sql'), 'CREATE TABLE a (id int);')
      await writeFile(join(dir, '0002_bad.sql'), 'CREATE TABLE b (id int); SELECT * FROM missing;')
      await expect(migrate(db, dir)).rejects.toThrow()
      const { rows } = await db.query("SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'b'")
      expect(rows).toHaveLength(0)
      await writeFile(join(dir, '0002_bad.sql'), 'CREATE TABLE b (id int);')
      expect(await migrate(db, dir)).toEqual(['0002_bad'])
    } finally {
      await close()
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('household data', { timeout: 60_000 }, () => {
  let db: Db
  let close: () => Promise<void>
  let a: OwnerEntry
  let b: OwnerEntry
  let aDevice: string
  let bDevice: string

  /** Gives each household one of everything, tagged with its letter. */
  async function fill(id: HouseholdId, tag: string): Promise<string> {
    await saveGoogleGrant(db, id, { encryptedRefreshToken: bytes(`grant-${tag}`), scopes: [`scope-${tag}`] })
    await addCalendar(db, id, { googleCalendarId: `cal-${tag}@group`, displayName: `Google ${tag}`, position: 0 })
    await replaceTaskLists(db, id, [{ googleTaskListId: `list-${tag}`, displayName: `Shopping ${tag}` }])
    await addPhoto(db, id, { pickerMediaId: `media-${tag}`, storageKey: `${tag}/photo.jpg`, width: 1600, height: 1200, position: 0 })
    await updateHouseholdSettings(db, id, { members: [`Member ${tag}`] })
    return (await addDevice(db, id, { name: `Tablet ${tag}`, tokenHash: bytes(`token-${tag}`) })).id
  }

  async function countFor(table: (typeof HOUSEHOLD_TABLES)[number], id: HouseholdId): Promise<number> {
    const where =
      table === 'households'
        ? 'id = $1'
        : table === 'google_grants'
          ? 'owner_id IN (SELECT id FROM owners WHERE household_id = $1)'
          : 'household_id = $1'
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, [id])
    return rows[0].n
  }

  beforeAll(async () => {
    ;({ db, close } = await freshDb())
    await migrate(db)
    a = await createHouseholdWithOwner(db, { name: 'Household A', googleSub: 'sub-a', email: 'a@example.com' })
    b = await createHouseholdWithOwner(db, { name: 'Household B', googleSub: 'sub-b', email: 'b@example.com' })
    aDevice = await fill(a.householdId, 'A')
    bDevice = await fill(b.householdId, 'B')
  }, 60_000)

  afterAll(async () => {
    await close()
  })

  it('finds a household from its owner or a device token', async () => {
    expect(await findOwnerByGoogleSub(db, 'sub-a')).toEqual(a)
    expect(await findOwnerByGoogleSub(db, 'sub-missing')).toBeNull()
    expect(await findDeviceByTokenHash(db, bytes('token-B'))).toEqual({ householdId: b.householdId, deviceId: bDevice, name: 'Tablet B' })
    expect(await findDeviceByTokenHash(db, bytes('token-missing'))).toBeNull()
  })

  it("returns only the asking household's rows", async () => {
    for (const [entry, tag] of [
      [a, 'A'],
      [b, 'B'],
    ] as const) {
      const id = entry.householdId
      expect((await getHousehold(db, id))?.settings).toEqual({ members: [`Member ${tag}`] })
      expect((await getOwner(db, id))?.googleSub).toBe(`sub-${tag.toLowerCase()}`)
      const grant = await getGoogleGrant(db, id)
      expect(grant?.encryptedRefreshToken.toString()).toBe(`grant-${tag}`)
      expect(grant?.scopes).toEqual([`scope-${tag}`])
      expect((await listDevices(db, id)).map((d) => d.name)).toEqual([`Tablet ${tag}`])
      expect((await listCalendars(db, id)).map((c) => c.displayName)).toEqual([`Google ${tag}`])
      expect((await listPhotos(db, id)).map((p) => p.storageKey)).toEqual([`${tag}/photo.jpg`])
      expect((await listTaskLists(db, id)).map((l) => l.displayName)).toEqual([`Shopping ${tag}`])
    }
  })

  it('replaces task lists in the chosen order, for one household only', async () => {
    const id = a.householdId
    await replaceTaskLists(db, id, [
      { googleTaskListId: 'list-2', displayName: 'Chores' },
      { googleTaskListId: 'list-1', displayName: 'Shopping' },
    ])
    expect((await listTaskLists(db, id)).map((l) => [l.googleTaskListId, l.displayName, l.position])).toEqual([
      ['list-2', 'Chores', 0],
      ['list-1', 'Shopping', 1],
    ])
    expect((await listTaskLists(db, b.householdId)).map((l) => l.displayName)).toEqual(['Shopping B'])
    await expect(
      replaceTaskLists(db, id, [
        { googleTaskListId: 'same', displayName: 'One' },
        { googleTaskListId: 'same', displayName: 'Two' },
      ]),
    ).rejects.toThrow()
    // A failed replace leaves the previous choice.
    expect((await listTaskLists(db, id)).map((l) => l.displayName)).toEqual(['Chores', 'Shopping'])
    await replaceTaskLists(db, id, [{ googleTaskListId: 'list-A', displayName: 'Shopping A' }])
  })

  it("can't change another household's devices", async () => {
    expect(await renameDevice(db, a.householdId, bDevice, 'Taken over')).toBe(false)
    expect(await revokeDevice(db, a.householdId, bDevice)).toBe(false)
    expect(await renameDevice(db, a.householdId, 'not-a-uuid', 'x')).toBe(false)
    const [device] = await listDevices(db, b.householdId)
    expect(device).toMatchObject({ name: 'Tablet B', revokedAt: null })

    expect(await renameDevice(db, a.householdId, aDevice, 'Kitchen')).toBe(true)
    expect((await listDevices(db, a.householdId))[0].name).toBe('Kitchen')
  })

  it('stops finding a revoked device', async () => {
    const extra = await addDevice(db, b.householdId, { name: 'Spare', tokenHash: bytes('token-spare') })
    expect(await findDeviceByTokenHash(db, bytes('token-spare'))).not.toBeNull()
    expect(await revokeDevice(db, b.householdId, extra.id)).toBe(true)
    expect(await findDeviceByTokenHash(db, bytes('token-spare'))).toBeNull()
  })

  it('allows only one owner per household', async () => {
    await expect(
      db.query('INSERT INTO owners (household_id, google_sub, email) VALUES ($1, $2, $3)', [a.householdId, 'sub-second', 'x@example.com']),
    ).rejects.toThrow(/unique/i)
  })

  it("deletes everything a household owns with it, and nothing of another's", async () => {
    expect(await deleteHousehold(db, a.householdId)).toBe(true)
    for (const table of HOUSEHOLD_TABLES) {
      expect(await countFor(table, a.householdId), table).toBe(0)
      expect(await countFor(table, b.householdId), table).toBeGreaterThan(0)
    }
    // A's grant can't be counted through its (deleted) owner, so count every grant: only B's is left.
    expect((await db.query<{ n: number }>('SELECT count(*)::int AS n FROM google_grants')).rows[0].n).toBe(1)
    expect(await findOwnerByGoogleSub(db, 'sub-a')).toBeNull()
    expect(await deleteHousehold(db, a.householdId)).toBe(false)
  })
})

describe('owner sign-in', { timeout: 60_000 }, () => {
  let db: Db
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await freshDb())
    await migrate(db)
  }, 60_000)

  afterAll(async () => {
    await close()
  })

  it('creates a household on the first sign-in and finds it after', async () => {
    const first = await signInOwner(db, { googleSub: 'sub-new', email: 'new@example.com' })
    expect((await getHousehold(db, first.householdId))?.name).toBe(NEW_HOUSEHOLD_NAME)
    expect(await signInOwner(db, { googleSub: 'sub-new', email: 'new@example.com' })).toEqual(first)
    const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM households')
    expect(rows[0].n).toBe(1)
  })

  it("keeps the owner's email in step with Google", async () => {
    const before = await signInOwner(db, { googleSub: 'sub-moved', email: 'old@example.com' })
    const after = await signInOwner(db, { googleSub: 'sub-moved', email: 'new-address@example.com' })
    expect(after).toEqual({ ...before, email: 'new-address@example.com' })
    expect((await getOwner(db, before.householdId))?.email).toBe('new-address@example.com')
  })

  it('settles two first sign-ins at once on one household', async () => {
    // The other sign-in wins between our lookup and our insert: our lookup sees nothing, our insert collides.
    const winner = await createHouseholdWithOwner(db, { name: 'Winner', googleSub: 'sub-race', email: 'race@example.com' })
    let lookups = 0
    const racing: Db = {
      ...db,
      query: (text, params) =>
        text.startsWith('SELECT household_id, id, email FROM owners') && lookups++ === 0
          ? Promise.resolve({ rows: [] })
          : db.query(text, params),
    }
    expect(await signInOwner(racing, { googleSub: 'sub-race', email: 'race@example.com' })).toEqual(winner)
  })
})
