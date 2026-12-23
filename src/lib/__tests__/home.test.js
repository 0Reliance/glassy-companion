/** Glassy Desktop at another address: who is asked, who is believed, and what goes along. */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import crypto from 'node:crypto'

const OLD = 'http://127.0.0.1:41625'
const NEW = 'http://127.0.0.1:43210'
const FINDER = 'http://127.0.0.1:39411/glassy'
const ID = 'a'.repeat(32)
const TOKEN = 'gbc_secret'

const area = () => {
  const store = {}
  return {
    store,
    get: vi.fn(async (keys) => structuredClone(Object.fromEntries([].concat(keys).map((k) => [k, store[k]])))),
    set: vi.fn(async (o) => { Object.assign(store, structuredClone(o)) }),
    remove: vi.fn(async (k) => { [].concat(k).forEach((x) => delete store[x]) }),
  }
}
const json = (status, body) => ({ ok: status < 400, status, json: async () => body })
/** What a Glassy answers for the connection it holds (server/services/browserConnections.js). */
const proof = (nonce, address, token = TOKEN) => {
  const key = crypto.createHash('sha256').update(token).digest('hex')
  return crypto.createHmac('sha256', key).update(`${nonce}|${address}`).digest('base64url')
}
const glassy = (address, { id = ID, token = TOKEN, says = address } = {}) => ({
  [`${address}/api/capabilities`]: () => json(200, { installId: id, capabilities: {} }),
  [`${address}/api/connect/browser/prove`]: (b) => json(200, { proof: proof(b.nonce, says, token) }),
  [`${address}/api/ext/me`]: () => json(200, { id: 7, email: 'a@example.com' }),
})

let local, session, net, sent, home
beforeEach(async () => {
  vi.resetModules()
  local = area(); session = area(); sent = []
  Object.assign(local.store, {
    glassy_base_url: OLD, glassy_token: TOKEN,
    glassy_home: { baseUrl: OLD, installId: ID, userId: 7, moves: [] },
    glassy_connection: { id: 'c1', baseUrl: OLD },
  })
  globalThis.chrome = { storage: { local, session }, tabs: { query: vi.fn(async () => []) } }
  net = {}
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    sent.push({ url, init })
    if (!net[url]) throw new TypeError('Failed to fetch')
    return net[url](init.body ? JSON.parse(init.body) : null, init)
  })
  home = await import('../home.js')
})
afterEach(() => { vi.restoreAllMocks(); delete globalThis.chrome })

const moved = () => { net = { ...glassy(NEW), [FINDER]: () => json(200, { app: 'glassy-desktop', address: NEW, id: ID }) } }
const tokenSentTo = () => sent.filter((s) => JSON.stringify(s.init).includes(TOKEN)).map((s) => s.url)

describe('reachHome', () => {
  it('uses the address it has while Glassy proves itself there, and doesn’t ask again for ten seconds', async () => {
    net = glassy(OLD)
    expect(await home.reachHome(OLD, TOKEN)).toBe(OLD)
    expect(await home.reachHome(OLD, TOKEN)).toBe(OLD)
    expect(sent).toHaveLength(1)
    await home.lostTouch()
    await home.reachHome(OLD, TOKEN)
    expect(sent).toHaveLength(2)
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 11_000)
    await home.reachHome(OLD, TOKEN)
    expect(sent).toHaveLength(3)
  })

  it('follows Glassy to its new address, keeps the sign-in, and notes where the saves were', async () => {
    moved()
    expect(await home.reachHome(OLD, TOKEN)).toBe(NEW)
    expect(local.store).toMatchObject({ glassy_base_url: NEW, glassy_token: TOKEN, glassy_connection: { id: 'c1', baseUrl: NEW } })
    expect(await home.movesTo(NEW)).toEqual([OLD])
    expect(tokenSentTo()).toEqual([])
  })

  it('follows it back again', async () => {
    moved()
    await home.reachHome(OLD, TOKEN)
    await home.lostTouch()
    net = { ...glassy(OLD), [FINDER]: () => json(200, { app: 'glassy-desktop', address: OLD, id: ID }) }
    expect(await home.reachHome(NEW, TOKEN)).toBe(OLD)
  })

  it('never uses another program that took the old address', async () => {
    net = { [`${OLD}/api/connect/browser/prove`]: () => json(200, { proof: 'anything' }), [`${OLD}/api/capabilities`]: () => json(200, { installId: ID, capabilities: {} }) }
    expect(await home.reachHome(OLD, TOKEN)).toBeNull()
  })

  it.each([
    ['another installation', () => ({ ...glassy(NEW, { id: 'b'.repeat(32) }), [FINDER]: () => json(200, { app: 'glassy-desktop', address: NEW, id: 'b'.repeat(32) }) })],
    ['a program that claims to be ours', () => ({ ...glassy(NEW, { token: 'gbc_guess' }), [FINDER]: () => json(200, { app: 'glassy-desktop', address: NEW, id: ID }) })],
    ['a program passing on the real one’s proof', () => ({ ...glassy(NEW, { says: 'http://127.0.0.1:44444' }), [FINDER]: () => json(200, { app: 'glassy-desktop', address: NEW, id: ID }) })],
    ['an address away from this computer', () => ({ ...glassy('http://192.168.1.9:43210'), [FINDER]: () => json(200, { app: 'glassy-desktop', address: 'http://192.168.1.9:43210', id: ID }) })],
  ])('does not follow %s', async (_name, answers) => {
    net = answers()
    expect(await home.reachHome(OLD, TOKEN)).toBeNull()
    expect(local.store.glassy_base_url).toBe(OLD)
  })

  it('does not follow for a password sign-in: only the person can say it is the same', async () => {
    delete local.store.glassy_connection
    moved()
    expect(await home.reachHome(OLD, 'a.b.c')).toBeNull()
    expect(local.store.glassy_base_url).toBe(OLD)
  })

  it('does not follow once the person has signed out', async () => {
    moved()
    const real = net[`${NEW}/api/connect/browser/prove`]
    net[`${NEW}/api/connect/browser/prove`] = (b) => { delete local.store.glassy_token; return real(b) }
    expect(await home.reachHome(OLD, TOKEN)).toBeNull()
    expect(local.store.glassy_base_url).toBe(OLD)
  })

  it('leaves every other Glassy alone', async () => {
    expect(await home.reachHome('https://app.glassy.fyi', TOKEN)).toBe('https://app.glassy.fyi')
    expect(await home.reachHome('http://127.0.0.1:3010', TOKEN)).toBe('http://127.0.0.1:3010')
    expect(sent).toHaveLength(0)
  })

  it('treats localhost and 127.0.0.1 as one place', async () => {
    const typed = 'http://localhost:41625'
    local.store.glassy_home.baseUrl = typed
    local.store.glassy_connection.baseUrl = typed
    net = glassy(typed, { says: OLD })
    expect(await home.reachHome(typed, TOKEN)).toBe(typed)
  })
})

describe('rememberHome', () => {
  it('moves waiting saves only for the same installation and person', async () => {
    net = glassy(NEW)
    await home.rememberHome(NEW, 8)
    expect(await home.movesTo(NEW)).toEqual([])
    local.store.glassy_home = { baseUrl: OLD, installId: ID, userId: 7, moves: [] }
    await home.rememberHome(NEW, 7)
    expect(await home.movesTo(NEW)).toEqual([OLD])
  })

  it('a new sign-in forgets a different installation at the same address', async () => {
    net = glassy(OLD, { id: 'b'.repeat(32) })
    await home.newSignIn(OLD)
    expect(local.store.glassy_home).toBeUndefined()
  })
})

describe('verifyToken and the queue', () => {
  it('a moved Glassy looks like nothing happened', async () => {
    moved()
    const { verifyToken } = await import('../auth.js')
    const { enqueue, getQueue, rehomeQueue } = await import('../offlineQueue.js')
    for (const n of [1, 2, 3]) await enqueue('note', { n }, { baseUrl: OLD, accountId: 'x' })
    await enqueue('note', { n: 4 }, { baseUrl: 'https://app.glassy.fyi' })
    expect(await verifyToken()).toMatchObject({ ok: true })
    expect(tokenSentTo()).toEqual([`${NEW}/api/ext/me`])
    await rehomeQueue(await home.movesTo(NEW), NEW)
    expect((await getQueue()).map((i) => i.baseUrl)).toEqual([NEW, NEW, NEW, 'https://app.glassy.fyi'])
  })

  it('a stranger at the old address never signs the person out', async () => {
    net = { [`${OLD}/api/ext/me`]: () => json(401, {}), [`${OLD}/api/connect/browser/prove`]: () => json(404, {}) }
    const { verifyToken } = await import('../auth.js')
    expect(await verifyToken()).toMatchObject({ ok: false, reason: 'no-answer' })
    expect(local.store.glassy_token).toBe(TOKEN)
    expect(tokenSentTo()).toEqual([])
  })
})

describe('findGlassy', () => {
  it('finds Desktop, unless it is the one in use', async () => {
    moved()
    expect(await home.findGlassy('https://app.glassy.fyi')).toEqual({ baseUrl: NEW, where: 'desktop' })
    expect(await home.findGlassy(NEW)).toBeNull()
  })
  it('asks the open tab only when the page calls itself Glassy', async () => {
    net = glassy('https://my.example')
    chrome.tabs.query.mockResolvedValue([{ title: 'Field notes — GLASSY', url: 'https://my.example/x' }])
    expect(await home.findGlassy('https://app.glassy.fyi')).toBeNull()
    expect(sent.some((s) => s.url.startsWith('https://my.example'))).toBe(false)
    chrome.tabs.query.mockResolvedValue([{ title: 'Glassy — The second brain for you and your agents', url: 'https://my.example/#/today' }])
    expect(await home.findGlassy('https://app.glassy.fyi')).toEqual({ baseUrl: 'https://my.example', where: 'tab' })
  })
})
