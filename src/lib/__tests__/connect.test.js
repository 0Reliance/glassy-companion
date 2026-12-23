/** Connect with Allow: which way is used, what stops it, and that nothing is kept unless it finished. */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

const BASE = 'http://127.0.0.1:41625'
const CLOUD = 'https://app.glassy.fyi'
const REDIRECT = 'https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/'

const area = () => {
  const store = {}
  return {
    store,
    get: vi.fn(async (keys) => Object.fromEntries([].concat(keys).map((k) => [k, store[k]]))),
    set: vi.fn(async (o) => { Object.assign(store, o) }),
    remove: vi.fn(async (k) => { [].concat(k).forEach((x) => delete store[x]) }),
  }
}
const json = (status, body) => ({ ok: status < 400, status, json: async () => body })

let local, session, server, requests, connect
/** Answers by "METHOD /path"; a function gets the request. */
function setup({ base = BASE, browserConnect = { available: true, nearby: true }, routes = {} } = {}) {
  local.store.glassy_base_url = base
  server = { 'GET /api/capabilities': () => json(200, { capabilities: browserConnect ? { browserConnect } : {} }), ...routes }
}
const state = () => session.store.glassy_connect
const until = (phase) => vi.waitFor(() => expect(state()?.phase).toBe(phase), { timeout: 5000 })

beforeEach(async () => {
  vi.resetModules()
  local = area(); session = area(); requests = []
  globalThis.chrome = {
    storage: { local, session },
    alarms: { create: vi.fn(async () => {}), clear: vi.fn(async () => true) },
    identity: { getRedirectURL: () => REDIRECT, launchWebAuthFlow: vi.fn() },
  }
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const u = new URL(url)
    const key = `${init.method || 'GET'} ${u.pathname}`
    requests.push({ key, origin: u.origin, init })
    const answer = server[key] || server[key.replace(/\/[^/]+$/, '/*')]
    if (!answer) throw new TypeError('Failed to fetch')
    return answer(init.body ? JSON.parse(init.body) : null, init)
  })
  connect = await import('../connect.js')
})
afterEach(async () => { await connect.cancelConnect(); vi.restoreAllMocks() })

describe('a Glassy on this computer', () => {
  it('shows the code, waits for Allow and stores the connection', async () => {
    const answers = [json(200, { status: 'pending' }), json(200, { status: 'allowed', token: 'gbc_x', name: 'Chrome on Windows' })]
    setup({ routes: {
      'POST /api/connect/requests': (b) => { expect(b.kind).toBe('browser'); return json(201, { id: 'secret-id', code: 'KTMW', expiresIn: 600 }) },
      'GET /api/connect/requests/*': () => answers.shift(),
    } })
    const done = vi.fn(async () => {})
    connect.whenConnected(done)
    const shown = await connect.startConnect()
    expect(shown).toMatchObject({ phase: 'code', code: 'KTMW' })
    expect(JSON.stringify(shown)).not.toContain('secret-id')
    expect(local.store.glassy_token).toBeUndefined()
    await until('connected')
    expect(local.store.glassy_token).toBe('gbc_x')
    await vi.waitFor(() => expect(done).toHaveBeenCalledWith({ baseUrl: BASE, name: 'Chrome on Windows' }))
    expect(chrome.identity.launchWebAuthFlow).not.toHaveBeenCalled()
  })

  it('says so when the person chooses Don’t allow, and keeps nothing', async () => {
    setup({ routes: {
      'POST /api/connect/requests': () => json(201, { id: 'i', code: 'KTMW', expiresIn: 600 }),
      'GET /api/connect/requests/*': () => json(200, { status: 'denied' }),
    } })
    await connect.startConnect()
    await until('stopped')
    expect(state().message).toMatch(/Don’t allow/)
    expect(local.store.glassy_token).toBeUndefined()
  })

  it('hands the connection back when the person cancelled in the last moment', async () => {
    let answer
    const off = vi.fn(() => json(200, { ok: true }))
    setup({ routes: {
      'POST /api/connect/requests': () => json(201, { id: 'i', code: 'KTMW', expiresIn: 600 }),
      'GET /api/connect/requests/*': () => new Promise((r) => { answer = r }),
      'DELETE /api/connect/browser/current': off,
    } })
    await connect.startConnect()
    await vi.waitFor(() => expect(answer).toBeTruthy())
    await connect.cancelConnect()
    answer(json(200, { status: 'allowed', token: 'gbc_late', name: 'x' }))
    await vi.waitFor(() => expect(off).toHaveBeenCalled())
    expect(local.store.glassy_token).toBeUndefined()
  })

  it('closes the card in Glassy when the person cancels', async () => {
    const withdrawn = vi.fn(() => json(200, { ok: true }))
    setup({ routes: {
      'POST /api/connect/requests': () => json(201, { id: 'i', code: 'KTMW', expiresIn: 600 }),
      'GET /api/connect/requests/*': () => json(200, { status: 'pending' }),
      'DELETE /api/connect/requests/*': withdrawn,
    } })
    await connect.startConnect()
    await connect.cancelConnect()
    expect(withdrawn).toHaveBeenCalledTimes(1)
  })

  it('uses the window when this browser reaches it from outside', async () => {
    chrome.identity.launchWebAuthFlow.mockImplementation(() => new Promise(() => {}))
    setup({ routes: { 'POST /api/connect/requests': () => json(403, { error: 'x' }) } })
    expect((await connect.startConnect()).phase).toBe('window')
  })

  it('carries on after the browser stopped the worker', async () => {
    setup({ routes: { 'GET /api/connect/requests/*': () => json(200, { status: 'allowed', token: 'gbc_y', name: 'x' }) } })
    session.store.glassy_connect = { run: 'r', phase: 'code', baseUrl: BASE, id: 'i', code: 'KTMW', expiresAt: Date.now() + 60000 }
    await connect.resumeConnect()
    expect(local.store.glassy_token).toBe('gbc_y')
  })
})

describe('any other Glassy', () => {
  const web = { base: CLOUD, browserConnect: { available: true, nearby: false } }

  it('opens the window with a challenge and swaps the code with its verifier', async () => {
    let challenge
    chrome.identity.launchWebAuthFlow.mockImplementation(async ({ url }) => {
      const q = new URLSearchParams(url.split('?')[1])
      expect(url.startsWith(`${CLOUD}/#/connect/browser?`)).toBe(true)
      expect(q.get('return')).toBe(REDIRECT)
      challenge = q.get('challenge')
      return `${REDIRECT}?code=one-time&state=${q.get('state')}`
    })
    let sent
    setup({ ...web, routes: { 'POST /api/connect/browser/token': (b) => { sent = b; return json(200, { token: 'gbc_z', name: 'Chrome' }) } } })
    await connect.startConnect()
    await until('connected')
    expect(sent.code).toBe('one-time')
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sent.codeVerifier)))
    expect(Buffer.from(digest).toString('base64url')).toBe(challenge)
    expect(local.store.glassy_token).toBe('gbc_z')
  })

  it('refuses an answer that belongs to another request', async () => {
    chrome.identity.launchWebAuthFlow.mockResolvedValue(`${REDIRECT}?code=stolen&state=other`)
    setup(web)
    await connect.startConnect()
    await until('stopped')
    expect(requests.some((r) => r.key.includes('/token'))).toBe(false)
  })

  it('says so when the window is closed', async () => {
    chrome.identity.launchWebAuthFlow.mockRejectedValue(new Error('The user did not approve access.'))
    setup(web)
    await connect.startConnect()
    await until('stopped')
    expect(state().message).toMatch(/closed before you chose Allow/)
  })

  it('does not wait forever for a window whose worker is gone', async () => {
    session.store.glassy_connect = { run: 'gone', phase: 'window', baseUrl: CLOUD }
    expect((await connect.getConnectState()).phase).toBe('stopped')
  })
})

describe('older Glassys and signing out', () => {
  it('connectWay fails closed to the email form', () => {
    expect(connect.connectWay(null)).toBe('password')
    expect(connect.connectWay({ capabilities: {} })).toBe('password')
    expect(connect.connectWay({ capabilities: { browserConnect: { available: 'yes' } } })).toBe('password')
  })

  it('turns off only a browser connection, never a password sign-in', async () => {
    const off = vi.fn(() => json(200, {}))
    setup({ routes: { 'DELETE /api/connect/browser/current': off } })
    await connect.turnOffConnection(BASE, 'a.jwt.token')
    expect(off).not.toHaveBeenCalled()
    await connect.turnOffConnection(BASE, 'gbc_a')
    expect(off).toHaveBeenCalledTimes(1)
  })
})

describe('describeThisBrowser', () => {
  const ua = (userAgent, extra = {}) => connect.describeThisBrowser({ userAgent, ...extra })
  it.each([
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36', 'Chrome', 'Windows'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0', 'Edge', 'Windows'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:153.0) Gecko/20100101 Firefox/153.0', 'Firefox', 'Mac'],
    ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36', 'Chrome', 'ChromeOS'],
  ])('%s', (agent, browser, system) => expect(ua(agent)).toEqual({ browser, system }))
  it('knows Brave, which looks like Chrome', () => expect(ua('Chrome/1 Windows', { brave: {} }).browser).toBe('Brave'))
})
