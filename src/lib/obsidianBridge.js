/**
 * Obsidian Bridge — the extension-side bridge that connects Glassy's server
 * to the user's local Obsidian instance. The server asks the extension to
 * proxy requests to Obsidian; the extension (running on the Windows host)
 * calls 127.0.0.1:27124 directly and returns the result.
 *
 * This solves the WSL2/Docker networking problem: the container can't reach
 * Windows localhost, but the browser extension can.
 *
 * How it runs (2.21.6):
 *   1. The service worker calls startBridge(), which opens one SSE connection to
 *      GET /api/ext/obsidian-bridge/subscribe (a one-time ticket, never the token).
 *   2. The server pushes {requestId, method, path, body, headers?} when it needs Obsidian.
 *   3. The worker calls Obsidian with obsidianFetch and POSTs the result back.
 *   4. The server resolves the pending request.
 *
 * MV3 lifecycle: Chrome can stop the worker when it's idle, which closes the connection.
 * A 30-second alarm wakes the worker and calls startBridge() again; startBridge() opens
 * a connection only when there is no live one, so a running bridge is left alone.
 *
 * Until 2.21.6 this file delegated to an offscreen document. The extension never asked
 * for the `offscreen` permission (decided 13 Nov 2026), so that document never ran and
 * every call fell back to the worker. The fallback opened a NEW connection on every
 * 30-second tick without closing the last one, and "Test connection" asked the missing
 * document and always reported a failure. The offscreen path is gone; the worker path
 * is the only one, and it keeps a single connection.
 */

import { reachHome } from './home.js'
import { getSettings } from './cache.js'
import { getBaseUrl, getToken } from './auth.js'
import { obsidianFetch } from './obsidianFetch.js'

const BRIDGE_SETTINGS_KEY = 'glassy_obsidian_bridge_settings'
const BRIDGE_STATUS_KEY = 'glassy_obsidian_bridge_status'

const DEFAULT_OBSIDIAN_URL = 'https://127.0.0.1:27124'
const SSE_RECONNECT_DELAY_MS = 5000
const MAX_RECONNECT_DELAY_MS = 30000
const BRIDGE_RECONNECT_ALARM = 'glassy_obsidian_bridge_reconnect'
// The alarm that wakes the worker to check the bridge is still connected.
const BRIDGE_ALARM_PERIOD_MIN = 0.5 // 30 seconds

// Module-level state. A worker that Chrome stopped starts again with all of this reset.
let swBridgeStarted = false
// The one live SSE connection (EventSource), or null.
let sseConnection = null
let reconnectTimer = null
let reconnectDelay = SSE_RECONNECT_DELAY_MS
let intentionallyDisconnected = false

/**
 * @typedef {Object} ObsidianBridgeSettings
 * @property {boolean} enabled - Whether the bridge is turned on
 * @property {string} url - Obsidian Local REST API URL (e.g. https://127.0.0.1:27124)
 * @property {string} token - Obsidian API bearer token
 */

/**
 * Get the Obsidian bridge settings from chrome.storage.local.
 * @returns {Promise<ObsidianBridgeSettings>}
 */
export async function getBridgeSettings() {
  const result = await chrome.storage.local.get(BRIDGE_SETTINGS_KEY)
  const stored = result[BRIDGE_SETTINGS_KEY] || {}
  return {
    enabled: false,
    url: DEFAULT_OBSIDIAN_URL,
    token: '',
    // Phase C: Capture Controls — gate the auto-push to the vault
    autoPushToVault: true,       // default ON to preserve existing behavior
    clipsPath: 'Glassy/Clips/',  // vault-relative folder for auto-pushed captures
    ...stored,
  }
}

/**
 * Compute the chrome.permissions origins needed for a given URL.
 * Returns an origin string like "http://localhost:3010/" or null if the URL
 * is not a localhost/loopback address (no permission needed for public hosts
 * already covered by host_permissions, or for URLs we can't parse).
 * @param {string} url
 * @returns {string|null}
 */
function originForLocalhostUrl(url) {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1') {
      return `${parsed.protocol}//${parsed.host}/`
    }
  } catch { /* invalid URL */ }
  return null
}

/**
 * Save Obsidian bridge settings to chrome.storage.local.
 * When enabling the bridge, requests the optional localhost host permissions
 * for BOTH the Obsidian URL (e.g. https://127.0.0.1:27124) AND the Glassy
 * server URL (e.g. http://localhost:3010 for a self-host appliance). Both are
 * needed: the worker opens SSE to the Glassy server and fetches from
 * Obsidian — if either lacks host permission, the bridge silently fails.
 *
 * This must be called from a user gesture (button click) per Chrome's
 * optional permissions API.
 *
 * @param {Partial<ObsidianBridgeSettings>} partial
 * @returns {Promise<{permissionGranted: boolean, missingOrigins: string[]}>}
 */
export async function saveBridgeSettings(partial) {
  const current = await getBridgeSettings()
  const updated = { ...current, ...partial }
  await chrome.storage.local.set({ [BRIDGE_SETTINGS_KEY]: updated })

  let permissionGranted = true
  const missingOrigins = []

  // Collect all localhost origins we need permission for:
  // 1. The Obsidian URL (the extension calls Obsidian directly)
  // 2. The Glassy server URL (the worker opens SSE to the server)
  const neededOrigins = new Set()
  if (updated.url) {
    const obsOrigin = originForLocalhostUrl(updated.url)
    if (obsOrigin) neededOrigins.add(obsOrigin)
  }
  const serverBaseUrl = await getBaseUrl()
  if (serverBaseUrl) {
    const serverOrigin = originForLocalhostUrl(serverBaseUrl)
    if (serverOrigin) neededOrigins.add(serverOrigin)
  }

  // If enabling or if new localhost origins appeared, request permissions.
  // Chrome's permissions.request() is additive — requesting already-granted
  // origins is a no-op (returns true immediately).
  const needsPermissionRequest =
    (partial.enabled && !current.enabled) || neededOrigins.size > 0

  if (needsPermissionRequest && neededOrigins.size > 0) {
    try {
      const origins = Array.from(neededOrigins)
      permissionGranted = await chrome.permissions.request({ origins })
      if (!permissionGranted) {
        missingOrigins.push(...origins)
        console.warn('[Obsidian Bridge] Optional permission request denied for origins:', origins)
      }
    } catch (err) {
      permissionGranted = false
      missingOrigins.push(...Array.from(neededOrigins))
      console.warn('[Obsidian Bridge] Optional permission request failed:', err.message)
    }
  }

  // If enable/disable changed, start or stop the bridge
  if (partial.enabled !== undefined) {
    if (partial.enabled) {
      await startBridge()
    } else {
      await stopBridge()
    }
  } else if (partial.url || partial.token) {
    // Settings changed while enabled — reconnect so the bridge picks up new values
    if (updated.enabled) {
      await reconnectBridge()
    }
  }

  return { permissionGranted, missingOrigins }
}

/**
 * Get the current bridge connection status.
 * @returns {Promise<{connected: boolean, error: string|null, lastConnected: string|null}>}
 */
export async function getBridgeStatus() {
  const result = await chrome.storage.local.get(BRIDGE_STATUS_KEY)
  return result[BRIDGE_STATUS_KEY] || { connected: false, error: null, lastConnected: null }
}

/**
 * Reconnect the bridge to the current server. Called when the Glassy server
 * URL changes (e.g. user switches from cloud to self-host) — the old SSE
 * connection points at the old server and must be re-established against
 * the new one.
 */
export async function reconnectBridge() {
  const settings = await getBridgeSettings()
  if (!settings.enabled) return // Bridge is off — nothing to reconnect
  await stopBridge()
  intentionallyDisconnected = false
  await startBridge()
}

/**
 * Update the bridge connection status in storage.
 * @param {Partial<{connected: boolean, error: string|null, lastConnected: string|null}>} partial
 */
async function updateBridgeStatus(partial) {
  const current = await getBridgeStatus()
  const updated = { ...current, ...partial }
  await chrome.storage.local.set({ [BRIDGE_STATUS_KEY]: updated })
}

/** True while the bridge's connection to Glassy is open or opening. */
export function isBridgeConnected() {
  // EventSource.readyState: 0 connecting, 1 open, 2 closed.
  return !!sseConnection && sseConnection.readyState !== 2
}

/**
 * "Test connection" in Settings: calls GET / on the Obsidian address from the extension,
 * and says whether the bridge to Glassy is connected, so the person can tell which leg
 * is broken.
 *
 * @param {string} url
 * @param {string} token
 * @returns {Promise<{ok: boolean, status: number, plugin: Object|null, error: string|null, bridgeConnected: boolean}>}
 */
export async function testObsidianConnection(url, token) {
  const bridgeConnected = isBridgeConnected()
  try {
    const result = await obsidianFetch(`${url.replace(/\/$/, '')}/`, {
      token,
      method: 'GET',
      timeoutMs: 8000,
    })
    if (result.ok) {
      let plugin = null
      try {
        const info = JSON.parse(result.body)
        plugin = {
          version: parsePluginVersion(info),
          service: info.service || 'Obsidian Local REST API',
          authenticated: info.authenticated !== false,
        }
      } catch { /* no-op */ }
      return { ok: true, status: result.status, plugin, error: null, bridgeConnected }
    }
    return { ok: false, status: result.status, plugin: null, error: `HTTP ${result.status}`, bridgeConnected }
  } catch (fetchErr) {
    return { ok: false, status: 0, plugin: null, error: fetchErr.message, bridgeConnected }
  }
}

/**
 * Start the Obsidian bridge: open the SSE connection to the Glassy server, unless one
 * is already live. Called when the bridge is turned on, when the worker starts, and on
 * the 30-second alarm, so it must be safe to call again and again.
 */
export async function startBridge() {
  const settings = await getBridgeSettings()
  if (!settings.enabled || !settings.url || !settings.token) {
    return // Not configured
  }

  intentionallyDisconnected = false
  swBridgeStarted = true

  // The alarm wakes the worker every 30s to reconnect if Chrome stopped it.
  // (setInterval dies with the worker; chrome.alarms doesn't.)
  try {
    const existing = await chrome.alarms.get(BRIDGE_RECONNECT_ALARM)
    if (!existing) await chrome.alarms.create(BRIDGE_RECONNECT_ALARM, { periodInMinutes: BRIDGE_ALARM_PERIOD_MIN })
  } catch { /* no-op */ }

  await connectSSEInServiceWorker()
}

/**
 * Stop the Obsidian bridge: close the connection and cancel reconnects. Called when the
 * bridge is turned off or the person signs out.
 */
export async function stopBridge() {
  intentionallyDisconnected = true
  swBridgeStarted = false
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  // Clear the reconnect alarm
  try { await chrome.alarms.clear(BRIDGE_RECONNECT_ALARM) } catch { /* no-op */ }
  closeConnection()
  await updateBridgeStatus({ connected: false, error: null })
}

/** True once startBridge() has run in this worker and stopBridge() hasn't. */
export function isBridgeStarted() {
  return swBridgeStarted
}

function closeConnection() {
  if (sseConnection) {
    try { sseConnection.close() } catch { /* no-op */ }
    sseConnection = null
  }
}

/**
 * Open the SSE connection to the Glassy server and listen for proxy requests, unless a
 * live one exists. On disconnect, reconnect with backoff.
 */
async function connectSSEInServiceWorker() {
  if (isBridgeConnected()) return
  const token = await getToken()
  const baseUrl = await reachHome(await getBaseUrl(), token)

  if (!token) {
    await updateBridgeStatus({ connected: false, error: 'Not authenticated with Glassy' })
    return
  }

  if (!baseUrl) {
    await updateBridgeStatus({ connected: false, error: 'Couldn’t start the Obsidian bridge: your Glassy didn’t answer. Trying again shortly.' })
    scheduleReconnect()
    return
  }

  const sseUrl = `${baseUrl.replace(/\/$/, '')}/api/ext/obsidian-bridge/subscribe`
  // A one-time SSE ticket keeps the sign-in token out of the URL. There is no ?token=
  // fallback (2.21.3): Glassy 2.65.28 refuses it, and a URL lands in every proxy log.
  let url = sseUrl
  let ticket = null
  try {
    const ticketResponse = await fetch(`${baseUrl.replace(/\/$/, '')}/api/ext/obsidian-bridge/ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (ticketResponse.ok) ticket = (await ticketResponse.json())?.ticket || null
  } catch { /* handled below */ }
  if (!ticket) {
    await updateBridgeStatus({ connected: false, error: 'Couldn’t start the Obsidian bridge: your Glassy didn’t answer. Trying again shortly.' })
    scheduleReconnect()
    return
  }
  url += `?ticket=${encodeURIComponent(ticket)}`
  // Advertise the extension version for bridge transport gating (v2 = raw
  // bodies + headers; the server enables it for companion ≥ 2.18.0).
  url += `&extv=${encodeURIComponent(getExtensionVersion())}`
  // Another call may have connected while this one waited for its ticket.
  if (isBridgeConnected()) return
  // eslint-disable-next-line no-undef
  const conn = new EventSource(url)
  sseConnection = conn

  conn.onopen = () => {
    reconnectDelay = SSE_RECONNECT_DELAY_MS
    updateBridgeStatus({ connected: true, error: null })
  }

  conn.onerror = () => {
    try { conn.close() } catch { /* no-op */ }
    if (sseConnection === conn) sseConnection = null
    updateBridgeStatus({ connected: false, error: 'SSE disconnected, reconnecting…' })
    scheduleReconnect()
  }

  conn.addEventListener('obsidian-request', (event) => {
    handleProxyRequestInServiceWorker(event.data, obsidianFetch, baseUrl, token)
  })

  conn.addEventListener('ping', () => {
    // Keep-alive ping from server; no action needed
  })
}

/**
 * Schedule a reconnect with exponential backoff (capped at MAX_RECONNECT_DELAY_MS).
 */
function scheduleReconnect() {
  if (intentionallyDisconnected) return
  if (reconnectTimer) clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    connectSSEInServiceWorker().catch(() => {})
  }, reconnectDelay)
  reconnectDelay = Math.min(reconnectDelay * 1.5, MAX_RECONNECT_DELAY_MS)
}

/**
 * Handle a proxy request from the server.
 * Transport v2 aware: forwards `headers` and raw bodies through
 * obsidianFetch, and relays upstream response headers (ETag) back to the
 * server with the result.
 * @param {string} rawData - JSON string: {requestId, method, path, body, headers?}
 * @param {Function} obsidianFetch
 * @param {string} baseUrl
 * @param {string} token
 */
async function handleProxyRequestInServiceWorker(rawData, obsidianFetch, baseUrl, token) {
  const settings = await getBridgeSettings()
  if (!settings.url || !settings.token) return

  let request
  try {
    request = JSON.parse(rawData)
  } catch {
    return // Malformed request
  }

  const { requestId, method, path, body, headers } = request
  if (!requestId || !path) return

  // The server names a path on the person's Obsidian, never another host. A path that
  // doesn't start with "/" (".evil.example/x" on an address without a port) or that
  // resolves to another origin is refused, so the Obsidian key can't be sent elsewhere.
  const fullUrl = obsidianUrlForPath(settings.url, path)
  let result
  if (!fullUrl) {
    result = { requestId, status: 400, body: '', ok: false, error: 'Refused: the path is not on the Obsidian address' }
  } else try {
    const obsidianResult = await obsidianFetch(fullUrl, {
      token: settings.token,
      method: method || 'GET',
      body: body ?? null,
      headers: headers || {},
      timeoutMs: 30000,
    })
    result = {
      requestId,
      status: obsidianResult.status,
      body: obsidianResult.body,
      ok: obsidianResult.ok,
      error: null,
      headers: obsidianResult.headers || {},
    }
  } catch (err) {
    result = { requestId, status: 0, body: '', ok: false, error: err.message }
  }

  try {
    const resultUrl = `${baseUrl.replace(/\/$/, '')}/api/ext/obsidian-bridge/result/${requestId}`
    await fetch(resultUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(result),
    })
  } catch (err) {
    console.error('[Obsidian Bridge] Failed to post result:', err.message)
  }
}

/**
 * Join the Obsidian address and a server-sent path, or return null if the result would
 * leave that address.
 * @param {string} base
 * @param {string} path
 * @returns {string|null}
 */
export function obsidianUrlForPath(base, path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return null
  try {
    const origin = new URL(base).origin
    const full = new URL(`${base.replace(/\/$/, '')}${path}`)
    return full.origin === origin ? full.toString() : null
  } catch {
    return null
  }
}

/**
 * Parse the Obsidian plugin version from the GET / response.
 * @param {Object} info
 * @returns {string|null}
 */
function parsePluginVersion(info) {
  if (!info) return null
  return info.version || info.apiVersion || null
}

/**
 * Get the extension version from the manifest.
 * @returns {string}
 */
export function getExtensionVersion() {
  try {
    return chrome.runtime.getManifest().version || 'unknown'
  } catch {
    return 'unknown'
  }
}

export {
  BRIDGE_SETTINGS_KEY,
  BRIDGE_STATUS_KEY,
  DEFAULT_OBSIDIAN_URL,
}