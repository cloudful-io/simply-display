import { randomBytes } from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { GET as listsGet } from '@/app/api/lists/route'
import { encryptSecret } from '@/lib/crypto'
import { createHouseholdWithOwner } from '@/lib/db/entry'
import { listTaskLists, replaceTaskLists, saveGoogleGrant, updateHouseholdSettings } from '@/lib/db/households'
import { migrate } from '@/lib/db/migrate'
import type { Db, HouseholdId } from '@/lib/db/sql'
import { parseFamilyMembers } from '@/lib/family'
import { CALENDAR_SCOPES, GoogleAccessError } from '@/lib/googleCalendar'
import { FEATURE_SCOPES } from '@/lib/googleScopes'
import { fetchTaskLists, fetchTasks, mapTasks, TASKS_SCOPES, type GoogleTask } from '@/lib/googleTasks'
import { householdListsView } from '@/lib/householdLists'
import { chosenTaskListIds, MAX_TASK_LISTS } from '@/lib/taskListChoice'
import { loadTaskListSettings, saveTaskListChoice } from '@/lib/taskListSettings'
import { freshDb } from './helpers/pglite'

const KEY = randomBytes(32).toString('base64')
const ENV = { ENCRYPTION_KEY: KEY, GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret' } as unknown as NodeJS.ProcessEnv
const family = parseFamilyMembers('Mia, Leo, Dad=Will')

/** Google's token endpoint and the Tasks API, enough for these tests. Records every request. */
function fakeGoogle() {
  const fake = {
    token: 'ok' as 'ok' | 'invalid_grant',
    lists: [] as { id: string; title: string }[],
    tasks: {} as Record<string, GoogleTask[] | number>,
    requests: [] as { method: string; url: URL }[],
    fetch: (async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      fake.requests.push({ method: init?.method ?? 'GET', url })
      if (url.hostname === 'oauth2.googleapis.com') {
        return fake.token === 'ok'
          ? Response.json({ access_token: 'access', expires_in: 3600 })
          : Response.json({ error: 'invalid_grant' }, { status: 400 })
      }
      if (url.pathname === '/tasks/v1/users/@me/lists') return Response.json({ items: fake.lists })
      const match = url.pathname.match(/^\/tasks\/v1\/lists\/([^/]+)\/tasks$/)
      if (match) {
        const tasks = fake.tasks[decodeURIComponent(match[1])] ?? []
        return typeof tasks === 'number' ? Response.json({}, { status: tasks }) : Response.json({ items: tasks })
      }
      return Response.json({}, { status: 404 })
    }) as unknown as typeof fetch,
  }
  return fake
}

describe('the Tasks scope', () => {
  it('is asked for only when connecting Google Tasks', () => {
    expect(TASKS_SCOPES).toEqual(['https://www.googleapis.com/auth/tasks'])
    expect(FEATURE_SCOPES.tasks).toEqual(TASKS_SCOPES)
    expect(FEATURE_SCOPES.calendar).not.toContain(TASKS_SCOPES[0])
    expect(FEATURE_SCOPES.photos).not.toContain(TASKS_SCOPES[0])
  })
})

describe('mapping Google tasks', () => {
  it('keeps open tasks with a title, in order, sub-tasks after their parent', () => {
    const tasks = mapTasks(
      [
        { id: 'b', title: 'Bread', position: '00000000000000000002' },
        { id: 'a', title: 'Apples', position: '00000000000000000001', due: '2026-12-16T00:00:00.000Z' },
        { id: 'a2', title: 'Green ones', parent: 'a', position: '00000000000000000001' },
        { id: 'a1', title: 'Red ones', parent: 'a', position: '00000000000000000000' },
        { id: 'done', title: 'Milk', status: 'completed', position: '00000000000000000000' },
        { id: 'blank', title: '  ', position: '00000000000000000003' },
        { id: 'orphan', title: 'Eggs', parent: 'done', position: '00000000000000000004' },
      ],
      family,
    )
    expect(tasks.map((t) => [t.id, t.parent, t.due])).toEqual([
      ['a', null, '2026-12-16'],
      ['a1', 'a', null],
      ['a2', 'a', null],
      ['b', null, null],
      ['orphan', null, null],
    ])
  })

  it('reads member tags from the title and notes', () => {
    const [task] = mapTasks([{ id: 't', title: 'Pick up @Mia', notes: 'Bring snacks\n@Will', position: '0' }], family)
    expect(task).toEqual({ id: 't', title: 'Pick up Mia', notes: 'Bring snacks', due: null, parent: null, members: [0, 2] })
  })
})

describe('the Google Tasks API client', () => {
  it('only reads: lists, then one page of open tasks', async () => {
    const fake = fakeGoogle()
    fake.lists = [{ id: 'L1', title: 'Shopping' }, { id: 'L2', title: '' }]
    fake.tasks = { L1: [{ id: 't', title: 'Milk' }] }
    expect(await fetchTaskLists('t', fake.fetch)).toEqual([
      { id: 'L1', name: 'Shopping' },
      { id: 'L2', name: 'Untitled list' },
    ])
    expect((await fetchTasks('t', 'L1', fake.fetch)).map((t) => t.title)).toEqual(['Milk'])
    const tasksRequest = fake.requests[1].url.searchParams
    expect(tasksRequest.get('showCompleted')).toBe('false')
    expect(tasksRequest.get('showHidden')).toBe('false')
    expect(tasksRequest.get('maxResults')).toBe('100')
    expect(fake.requests.every((r) => r.method === 'GET')).toBe(true)
  })

  it('treats a missing Tasks scope as needing to reconnect', async () => {
    const f = (async () =>
      Response.json({ error: { errors: [{ reason: 'insufficientPermissions' }], message: 'Insufficient Permission' } }, { status: 403 })) as unknown as typeof fetch
    await expect(fetchTaskLists('t', f)).rejects.toBeInstanceOf(GoogleAccessError)
  })
})

// ---------- A household's lists ----------

let db: Db
let close: () => Promise<void>
let households = 0
let signedIn: HouseholdId | null = null
let viewer: 'owner' | 'device' | null = null

vi.mock('@/lib/db/client', () => ({ getDb: () => Promise.resolve(db) }))
vi.mock('@/lib/household', () => ({
  currentHouseholdId: () => Promise.resolve(signedIn),
  currentViewer: () => Promise.resolve(viewer),
}))

beforeAll(async () => {
  ;({ db, close } = await freshDb())
  await migrate(db)
}, 60_000)
afterAll(() => close())
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const aHousehold = async () =>
  (await createHouseholdWithOwner(db, { name: `T${++households}`, googleSub: `gt-${households}`, email: 'o@example.com' })).householdId

async function connect(householdId: HouseholdId, scopes: readonly string[] = TASKS_SCOPES) {
  await saveGoogleGrant(db, householdId, { encryptedRefreshToken: encryptSecret('1//refresh', ENV), scopes: ['openid', ...scopes] })
}

describe("a household's lists", () => {
  it('says so when no lists are chosen', async () => {
    expect(await householdListsView(db, await aHousehold(), { family, fetchImpl: fakeGoogle().fetch }, ENV)).toEqual({
      lists: [],
      notice: 'no-lists',
    })
  })

  it('needs the Tasks scope, not just calendar access', async () => {
    const h = await aHousehold()
    await connect(h, CALENDAR_SCOPES)
    await replaceTaskLists(db, h, [{ googleTaskListId: 'L1', displayName: 'Shopping' }])
    await expect(householdListsView(db, h, { family, fetchImpl: fakeGoogle().fetch }, ENV)).rejects.toBeInstanceOf(GoogleAccessError)
  })

  it('shows the chosen lists in order, marking one that fails on its own', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceTaskLists(db, h, [
      { googleTaskListId: 'chores', displayName: 'Chores' },
      { googleTaskListId: 'shop', displayName: 'Shopping' },
    ])
    const fake = fakeGoogle()
    fake.tasks = { chores: 500, shop: [{ id: 'm', title: 'Milk @Leo', position: '0' }] }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const view = await householdListsView(db, h, { family, fetchImpl: fake.fetch }, ENV)
    expect(view).toEqual({
      lists: [
        { name: 'Chores', ok: false, tasks: [] },
        { name: 'Shopping', ok: true, tasks: [{ id: 'm', title: 'Milk Leo', notes: '', due: null, parent: null, members: [1] }] },
      ],
    })
  })
})

describe('the lists route', () => {
  function withGoogle(fake: ReturnType<typeof fakeGoogle>) {
    vi.stubEnv('DATABASE_URL', 'postgres://unused/db')
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v as string)
    vi.stubGlobal('fetch', fake.fetch)
  }

  it('returns the lists to a paired tablet, with member tags from the household settings', async () => {
    const h = await aHousehold()
    await connect(h)
    await updateHouseholdSettings(db, h, { members: [{ name: 'Mia', nicknames: [] }] })
    await replaceTaskLists(db, h, [{ googleTaskListId: 'r', displayName: 'Route' }])
    const fake = fakeGoogle()
    fake.tasks = { r: [{ id: 'x', title: 'Swim kit', notes: '@Mia', position: '0' }] }
    withGoogle(fake)
    signedIn = h
    viewer = 'device'
    const res = await listsGet()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lists: [{ name: 'Route', ok: true, tasks: [{ id: 'x', title: 'Swim kit', notes: '', due: null, parent: null, members: [0] }] }] })
  })

  it('refuses a request with no household', async () => {
    signedIn = null
    expect((await listsGet()).status).toBe(401)
  })

  it('tells only the owner to reconnect Google; a tablet just keeps what it has', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceTaskLists(db, h, [{ googleTaskListId: 'x', displayName: 'X' }])
    const fake = fakeGoogle()
    fake.token = 'invalid_grant'
    withGoogle(fake)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    signedIn = h
    viewer = 'device'
    const tablet = await listsGet()
    expect(tablet.status).toBe(502)
    expect(await tablet.json()).toEqual({ error: 'Could not load lists.' })
    viewer = 'owner'
    const owner = await listsGet()
    expect(owner.status).toBe(502)
    expect(await owner.json()).toMatchObject({ reconnect: true })
  })

  it('fails only when every list fails', async () => {
    const h = await aHousehold()
    await connect(h)
    await replaceTaskLists(db, h, [{ googleTaskListId: 'down', displayName: 'Down' }])
    const fake = fakeGoogle()
    fake.tasks = { down: 500 }
    withGoogle(fake)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    signedIn = h
    expect((await listsGet()).status).toBe(502)
  })
})

describe('choosing task lists in settings', () => {
  it('shows what is needed to connect', async () => {
    const h = await aHousehold()
    const fake = fakeGoogle()
    expect(await loadTaskListSettings(db, h, { ...ENV, ENCRYPTION_KEY: '' }, fake.fetch)).toEqual({ status: 'misconfigured' })
    expect(await loadTaskListSettings(db, h, ENV, fake.fetch)).toEqual({ status: 'not-connected' })
    // Calendar access alone isn't enough.
    await connect(h, CALENDAR_SCOPES)
    expect(await loadTaskListSettings(db, h, ENV, fake.fetch)).toEqual({ status: 'not-connected' })
    await replaceTaskLists(db, h, [{ googleTaskListId: 'a', displayName: 'A' }])
    expect(await loadTaskListSettings(db, h, ENV, fake.fetch)).toEqual({ status: 'reconnect', chosen: ['A'] })
  })

  it("lists the owner's lists with the chosen ones first, and notes ones that are gone", async () => {
    const h = await aHousehold()
    await connect(h, [...CALENDAR_SCOPES, ...TASKS_SCOPES])
    await replaceTaskLists(db, h, [
      { googleTaskListId: 'shop', displayName: 'Shopping' },
      { googleTaskListId: 'old', displayName: 'Old' },
    ])
    const fake = fakeGoogle()
    fake.lists = [
      { id: 'mine', title: 'My Tasks' },
      { id: 'shop', title: 'Shopping' },
    ]
    expect(await loadTaskListSettings(db, h, ENV, fake.fetch)).toEqual({
      status: 'connected',
      choices: [
        { id: 'shop', name: 'Shopping' },
        { id: 'mine', name: 'My Tasks' },
      ],
      chosen: ['shop'],
      missing: ['Old'],
    })
  })

  it("saves the choice in order, with Google's names, and refuses anything else", async () => {
    const h = await aHousehold()
    await connect(h)
    const fake = fakeGoogle()
    fake.lists = [
      { id: 'mine', title: 'My Tasks' },
      { id: 'shop', title: 'Shopping' },
    ]
    const form = new FormData()
    for (const id of ['shop', 'mine', 'shop', '']) form.append('tasklist', id)
    const ids = chosenTaskListIds(form)
    expect(ids).toEqual(['shop', 'mine'])
    expect(await saveTaskListChoice(db, h, ids, ENV, fake.fetch)).toEqual({ ok: true, count: 2 })
    expect((await listTaskLists(db, h)).map((l) => [l.googleTaskListId, l.displayName, l.position])).toEqual([
      ['shop', 'Shopping', 0],
      ['mine', 'My Tasks', 1],
    ])
    expect(await saveTaskListChoice(db, h, ['someone-else'], ENV, fake.fetch)).toMatchObject({ ok: false })
    const tooMany = Array.from({ length: MAX_TASK_LISTS + 1 }, (_, i) => `l${i}`)
    expect(await saveTaskListChoice(db, h, tooMany, ENV, fake.fetch)).toMatchObject({ ok: false })
    expect(await saveTaskListChoice(db, await aHousehold(), ['shop'], ENV, fake.fetch)).toMatchObject({ ok: false, reconnect: true })
  })
})
