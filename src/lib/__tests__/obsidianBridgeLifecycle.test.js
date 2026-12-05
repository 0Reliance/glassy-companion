/**
 * The Obsidian bridge runs in the worker, with one connection (2.21.6).
 *
 * Before: the bridge delegated to an offscreen document that never ran (no `offscreen`
 * permission), so every call fell back to the worker, and the 30-second alarm opened a new
 * connection each tick without closing the last; "Test connection" asked the missing
 * document and always reported a failure.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../auth.js', () => ({
  getBaseUrl: vi.fn(async () => 'http://localhost:3010'),
  getToken: vi.fn(async () => 'jwt-test'),
}))
vi.mock('../cache.js', () => ({ getSettings: vi.fn(async () => ({})) }))
const obsidianFetch = vi.fn()
vi.mock('../obsidianFetch.js', () => ({ obsidianFetch: (...a) => obsidianFetch(...a) }))

const opened = []
class FakeEventSource {
  constructor(url) { this.url = url; this.readyState = 0; this.listeners = {}; opened.push(this) }
  addEventListener(name, fn) { this.listeners[name] = fn }
  close() { this.readyState = 2 }
}

const store = {}
globalThis.EventSource = FakeEventSource
globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ticket: 't-1' }) }))
globalThis.chrome = {
  storage: { local: {
    get: vi.fn(async (k) => ({ [k]: store[k] })),
    set: vi.fn(async (o) => Object.assign(store, o)),
  } },
  alarms: { get: vi.fn(async () => null), create: vi.fn(async () => {}), clear: vi.fn(async () => true) },
  runtime: { sendMessage: vi.fn(async () => ({ ok: false, error: 'Unknown message type' })), getManifest: () => ({ version: '2.21.6' }) },
}

const bridge = await import('../obsidianBridge.js')

beforeEach(async () => {
  await bridge.stopBridge()
  opened.length = 0
  vi.clearAllMocks()
  store[bridge.BRIDGE_SETTINGS_KEY] = { enabled: true, url: 'https://127.0.0.1:27124', token: 'obs-token' }
})

describe('the bridge keeps one connection', () => {
  it('starting again while connected opens nothing new (the 30-second alarm)', async () => {
    await bridge.startBridge()
    await bridge.startBridge()
    await bridge.startBridge()
    expect(opened).toHaveLength(1)
    expect(opened[0].url).toContain('ticket=t-1')
    expect(opened[0].url).not.toContain('token=')
    expect(bridge.isBridgeConnected()).toBe(true)
  })

  it('reconnects after the connection drops', async () => {
    await bridge.startBridge()
    opened[0].readyState = 2 // closed by the browser
    await bridge.startBridge()
    expect(opened).toHaveLength(2)
  })

  it('stopping closes the connection', async () => {
    await bridge.startBridge()
    await bridge.stopBridge()
    expect(opened[0].readyState).toBe(2)
    expect(bridge.isBridgeConnected()).toBe(false)
  })

  it('does nothing when the bridge is off', async () => {
    store[bridge.BRIDGE_SETTINGS_KEY] = { enabled: false }
    await bridge.startBridge()
    expect(opened).toHaveLength(0)
  })

  it('never messages an offscreen document', async () => {
    await bridge.startBridge()
    await bridge.stopBridge()
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled()
  })
})

describe('Test connection', () => {
  it('calls Obsidian from the extension and reports the bridge state', async () => {
    obsidianFetch.mockResolvedValueOnce({ ok: true, status: 200, body: JSON.stringify({ versions: {}, version: '4.1.3', service: 'Obsidian Local REST API', authenticated: true }) })
    await bridge.startBridge()
    const res = await bridge.testObsidianConnection('https://127.0.0.1:27124/', 'obs-token')
    expect(res).toMatchObject({ ok: true, status: 200, bridgeConnected: true })
    expect(obsidianFetch).toHaveBeenCalledWith('https://127.0.0.1:27124/', expect.objectContaining({ token: 'obs-token', method: 'GET' }))
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled()
  })

  it('says which leg failed when Obsidian doesn’t answer', async () => {
    obsidianFetch.mockRejectedValueOnce(new Error('connect ECONNREFUSED'))
    const res = await bridge.testObsidianConnection('https://127.0.0.1:27124', 'obs-token')
    expect(res).toMatchObject({ ok: false, status: 0, error: 'connect ECONNREFUSED', bridgeConnected: false })
  })
})
