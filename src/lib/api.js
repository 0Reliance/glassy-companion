/**
 * Glassy API client — authenticated fetch wrapper for extension API routes.
 * Reads the token from chrome.storage.local on each call (auth.js owns the key).
 */
import { getToken, getBaseUrl, getActiveAccountId, getApiContext, clearAuth } from './auth.js'
import { API_PATHS } from './constants.js'

/**
 * Core fetch wrapper. Handles auth headers, JSON encoding,
 * 401 → clear token, request timeouts, HTTPS enforcement, and 5xx retry.
 */
// Cap any single response body we'll JSON-parse. Protects the popup from a
// rogue/oversized API response ballooning extension memory.
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024

// One key per save (final pass 2026-11-18, A4). apiFetch retries a POST once on a
// network error or a 5xx, and the offline queue replays a save that timed out; if the
// first attempt had reached the server, the person got the same item twice. The key
// rides on the payload object itself, so the copy the queue stores carries the same
// key, and apiFetch moves it into the Idempotency-Key header (servers ≥ 2.65.29
// answer a repeat with the first answer; older servers ignore the header).
export const SAVE_KEY_FIELD = '_idempotencyKey'

function newSaveKey() {
  try {
    if (globalThis.crypto?.randomUUID) return `gc-${globalThis.crypto.randomUUID()}`
  } catch { /* fall through */ }
  return `gc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

/** Give a save payload its key once; later calls (a retry, the queue) keep it. */
export function stampSaveKey(payload) {
  if (payload && typeof payload === 'object' && !payload[SAVE_KEY_FIELD]) {
    payload[SAVE_KEY_FIELD] = newSaveKey()
  }
  return payload
}

function splitSaveKey(body) {
  if (!body || typeof body !== 'object' || !body[SAVE_KEY_FIELD]) return { body, key: null }
  const { [SAVE_KEY_FIELD]: key, ...rest } = body
  return { body: rest, key: String(key) }
}

async function apiFetch(path, options = {}, _retryCount = 0) {
  // authPolicy is OUR option, not a fetch option — destructured out so it never lands in
  // the request. 'interactive' (default) may end the session on a 401; 'background' may
  // not, because a headless lane has no UI to re-authenticate from.
  //
  // accountId is ours too: undefined sends the active account (the usual case); a string
  // or null sends that account instead. The offline queue uses it so a save made in one
  // account still lands there after the person switches to another.
  const { authPolicy = 'interactive', accountId: accountOverride, ...fetchOptions } = options

  // Sequence getToken() BEFORE getApiContext(): getToken() may call
  // clearAuth() on JWT expiry, which removes activeAccountId. Running them
  // in parallel could read a stale activeAccountId into the request headers.
  const token = await getToken()
  const context = await getApiContext()
  const baseUrl = context.baseUrl
  const activeAccountId = accountOverride !== undefined ? accountOverride : context.activeAccountId

  // Enforce HTTPS, or allow HTTP for local/Tailscale self-hosted instances.
  const _isHttps = /^https:\/\//i.test(baseUrl)
  const _isSafeHttp = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(baseUrl) ||
    /^http:\/\/(10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?\/?.*/i.test(baseUrl) ||
    /^http:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net(:\d+)?$/i.test(baseUrl)
  if (!_isHttps && !_isSafeHttp) {
    throw Object.assign(
      new ApiError(0, 'Server URL must use HTTPS, or be a local/Tailscale address (http://localhost, LAN IP, or *.ts.net).'),
      { code: 'INSECURE_SERVER_URL' },
    )
  }

  const url = `${baseUrl}${path}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30_000)

  const { body: wireBody, key: saveKey } = splitSaveKey(fetchOptions.body)

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(activeAccountId ? { 'X-Account-Id': activeAccountId } : {}),
    ...(saveKey ? { 'Idempotency-Key': saveKey } : {}),
    ...fetchOptions.headers,
  }

  let res
  try {
    res = await fetch(url, {
      ...fetchOptions,
      headers,
      body: wireBody ? JSON.stringify(wireBody) : undefined,
      signal: controller.signal,
    })
  } catch (networkErr) {
    clearTimeout(timer)
    if (networkErr.name === 'AbortError') {
      throw new ApiError(0, 'Request timed out.')
    }
    if (_retryCount < 1) {
      await new Promise(r => setTimeout(r, 1000))
      return apiFetch(path, options, _retryCount + 1)
    }
    throw new ApiError(0, networkErr.message || 'Network request failed')
  }
  clearTimeout(timer)

  if (res.status === 401) {
    // Auth destruction is a DECISION, not a transport side effect. A headless lane (the
    // notification badge, the offscreen bridge) has no UI to re-authenticate from, so it
    // reports the expiry and leaves the session alone; an interactive caller clears it and
    // the popup routes to login via lib/sessionWatch.js.
    //
    // This is the hazard peekToken() was added for in auth.js — previously patched for one
    // caller by introducing a second token reader. Fixing it at the transport removes the
    // reason for that pattern to keep spreading.
    if (authPolicy === 'interactive') await clearAuth()
    throw new ApiError(401, authPolicy === 'interactive'
      ? 'Session expired. Please log in again.'
      : 'SESSION_EXPIRED')
  }

  if (!res.ok) {
    // Retry on 5xx once
    if (res.status >= 500 && _retryCount < 1) {
      await new Promise(r => setTimeout(r, 1000 * (_retryCount + 1)))
      return apiFetch(path, options, _retryCount + 1)
    }
    // Retry on 429 once, honoring Retry-After header (seconds or HTTP-date).
    // Cap the wait so a hostile/buggy server can't pin the popup indefinitely.
    if (res.status === 429 && _retryCount < 1) {
      const retryAfter = res.headers.get('Retry-After')
      let waitMs = 2000
      if (retryAfter) {
        const asInt = parseInt(retryAfter, 10)
        if (!Number.isNaN(asInt)) {
          waitMs = Math.min(asInt * 1000, 10_000)
        } else {
          const asDate = Date.parse(retryAfter)
          if (!Number.isNaN(asDate)) {
            waitMs = Math.min(Math.max(asDate - Date.now(), 0), 10_000)
          }
        }
      }
      await new Promise(r => setTimeout(r, waitMs))
      return apiFetch(path, options, _retryCount + 1)
    }
    let errMsg = `Request failed (${res.status})`
    let errBody = null
    try {
      errBody = await res.json()
      errMsg = errBody.error || errBody.message || errMsg
    } catch {}
    throw new ApiError(res.status, errMsg, errBody)
  }

  // 204 No Content
  if (res.status === 204) return null
  // Size-guard the response before JSON-parsing. Prefer text() so we can
  // bound the byte length; fall back to json() for callers/mocks that only
  // implement json().
  const cl = parseInt(res.headers?.get?.('content-length') || '0', 10)
  if (cl && cl > MAX_RESPONSE_BYTES) {
    throw new ApiError(413, 'Response too large.')
  }
  if (typeof res.text === 'function') {
    let text
    try {
      text = await res.text()
    } catch {
      return null
    }
    // Size guard. Fast path: pure-ASCII char count equals byte count. For
    // multi-byte content, char count UNDERCOUNTS bytes — measure the real
    // UTF-8 size so the cap means what it says.
    const byteSize = /^[\u0000-\u007F]*$/.test(text)
      ? text.length
      : new TextEncoder().encode(text).byteLength
    if (byteSize > MAX_RESPONSE_BYTES) {
      throw new ApiError(413, 'Response too large.')
    }
    if (!text) return null
    try {
      return JSON.parse(text)
    } catch {
      return null
    }
  }
  try {
    return await res.json()
  } catch {
    return null
  }
}

export class ApiError extends Error {
  constructor(status, message, body = null) {
    super(message)
    this.status = status
    this.body = body
  }
}

// ── Extension API ──────────────────────────────────────────────────────────────

/** GET /api/ext/me — fetch current user with entitlements and Keep stats. */
export function fetchMe() {
  return apiFetch(API_PATHS.me)
}

/** GET /api/ext/ping — health check (no auth required). */
export async function pingServer() {
  const baseUrl = await getBaseUrl()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10_000)
  try {
    const res = await fetch(`${baseUrl}${API_PATHS.ping}`, { signal: controller.signal })
    return res.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** GET /api/ext/collections — list user bookmark collections. */
export function fetchCollections() {
  return apiFetch(API_PATHS.collections)
}

/** GET /api/ext/check-url?url= — check if URL already saved. */
export function checkUrl(url) {
  return apiFetch(`${API_PATHS.checkUrl}?url=${encodeURIComponent(url)}`)
}

/**
 * POST /api/ext/bookmarks — save a bookmark.
 * The save functions take `opts.accountId` to send to a given account (see apiFetch).
 */
export function saveBookmark(payload, opts = {}) {
  return apiFetch(API_PATHS.bookmarks, { ...opts, method: 'POST', body: stampSaveKey(payload) })
}

/**
 * POST /api/ext/calendar/events — add an event to the person's own Glassy calendar
 * (its default local calendar). With calendar sync on, it shows on every Glassy they pair.
 * Body: { title, startAt, endAt?, description? } — ISO dates.
 */
export function createCalendarEvent(payload) {
  return apiFetch(API_PATHS.calendarEvents, { method: 'POST', body: payload })
}

/**
 * When "read it later" lands, in the person's own time zone: tomorrow at 9:00, or the
 * same day next week at 9:00. Half an hour long.
 */
export function reminderTimes(when, now = new Date()) {
  const start = new Date(now)
  start.setDate(start.getDate() + (when === 'week' ? 7 : 1))
  start.setHours(9, 0, 0, 0)
  const end = new Date(start.getTime() + 30 * 60 * 1000)
  return { startAt: start.toISOString(), endAt: end.toISOString() }
}

/**
 * POST /api/ext/notes — create a Glassy note from selected text.
 */
export function saveNote(payload, opts = {}) {
  return apiFetch(API_PATHS.notes, { ...opts, method: 'POST', body: stampSaveKey(payload) })
}

/**
 * GET /api/keep/bookmarks?q=... — quick search bookmarks from extension popup.
 */
export function searchBookmarks(q, limit = 10) {
  const params = new URLSearchParams({ q, limit: String(limit) })
  return apiFetch(`${API_PATHS.searchBookmarks}?${params}`)
}

/**
 * PATCH /api/ext/bookmarks/:id — update a bookmark.
 */
export function updateBookmark(id, updates) {
  return apiFetch(`${API_PATHS.bookmarks}/${encodeURIComponent(id)}`, { method: 'PATCH', body: updates })
}

/**
 * DELETE /api/ext/bookmarks/:id — delete a bookmark.
 */
export function deleteBookmark(id) {
  return apiFetch(`${API_PATHS.bookmarks}/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/**
 * GET /api/ext/bookmarks/:id/highlights — list highlights for a bookmark.
 */
export function fetchHighlights(id) {
  return apiFetch(`${API_PATHS.bookmarks}/${encodeURIComponent(id)}/highlights`)
}

/**
 * POST /api/ext/bookmarks/:id/highlights — create a highlight.
 */
export function createHighlight(id, payload) {
  return apiFetch(`${API_PATHS.bookmarks}/${encodeURIComponent(id)}/highlights`, { method: 'POST', body: stampSaveKey(payload) })
}

/**
 * DELETE /api/ext/highlights/:id — delete a highlight.
 */
export function deleteHighlight(id) {
  return apiFetch(`${API_PATHS.highlightsDelete.replace(':id', encodeURIComponent(id))}`, { method: 'DELETE' })
}

/**
 * GET /api/ext/tags — list all tags for autocomplete.
 */
export function fetchTags() {
  return apiFetch(API_PATHS.tags)
}

/**
 * POST /api/ext/collections — create a new collection.
 */
export function createCollection(name) {
  return apiFetch(API_PATHS.collections, {
    method: 'POST',
    body: { name },
  })
}

/**
 * POST /api/ext/documents — save a full page as a readable document.
 */
export function saveDocument(payload, opts = {}) {
  return apiFetch(API_PATHS.documents, { ...opts, method: 'POST', body: stampSaveKey(payload) })
}

// ── Next-Phase API ─────────────────────────────────────────────────────────────

/**
 * POST /api/captures — save a canonical capture item.
 * @param {import('./types.js').CaptureItem} payload
 */
export function saveCapture(payload, opts = {}) {
  return apiFetch(API_PATHS.captures, { ...opts, method: 'POST', body: stampSaveKey(payload) })
}

/**
 * POST /api/ext/capture-image — upload a screenshot from extension.
 * Accepts base64 dataUrl, returns { url, absoluteUrl, id, format, success }.
 *
 * The server returns a host-relative path (e.g. /uploads/captures/x.webp).
 * We resolve it against the *configured* base URL here so the embedded image
 * always points at the instance the user is actually authenticated against
 * (glassy.fyi, a self-hosted server, or a dev instance) — never a hardcoded host.
 *
 * @param {string} dataUrl - base64 data URL of the screenshot
 */
export async function uploadCaptureImage(dataUrl) {
  const result = await apiFetch(API_PATHS.captureImage, { method: 'POST', body: { dataUrl } })
  if (result?.url && !/^https?:\/\//i.test(result.url)) {
    const baseUrl = await getBaseUrl()
    const path = result.url.startsWith('/') ? result.url : `/${result.url}`
    result.absoluteUrl = `${baseUrl.replace(/\/+$/, '')}${path}`
  } else if (result?.url) {
    result.absoluteUrl = result.url
  }
  return result
}

/**
 * GET /api/capture-rules — fetch routing and preset rules.
 */
export function fetchCaptureRules() {
  return apiFetch(API_PATHS.captureRules)
}

/**
 * PATCH /api/items/:id — update item lifecycle (status, archive, pin).
 */
export function updateItemLifecycle(id, updates) {
  return apiFetch(`${API_PATHS.items}/${encodeURIComponent(id)}`, { method: 'PATCH', body: updates })
}

/**
 * POST /api/items/:id/promote — promote an item to a public candidate.
 */
export function promoteItem(id) {
  return apiFetch(`${API_PATHS.items}/${encodeURIComponent(id)}/promote`, { method: 'POST' })
}

// ── Knowledge Base (Second Brain) ──────────────────────────────────────────────

/**
 * POST /api/kb/query — Search the knowledge base using hybrid text + semantic search.
 * @param {string} query - Natural language search query
 * @param {Object} options - Search options
 * @param {string[]} options.sources - Source types to search (bookmarks, notes, vault, voice)
 * @param {number} options.limit - Max results (default 10)
 */
export function searchKnowledgeBase(query, options = {}) {
  return apiFetch(API_PATHS.kbSearch, {
    method: 'POST',
    body: {
      query,
      sources: options.sources,
      limit: options.limit || 10,
    },
  })
}

/**
 * GET /api/kb/status — Get corpus indexing status.
 */
export function getKbStatus() {
  return apiFetch(API_PATHS.kbStatus)
}

// ── Capability manifest transport (the server contract's only data source) ─────

/**
 * GET /api/capabilities — raw transport. Returns the WHOLE manifest or throws.
 *
 * Deliberately NOT apiFetch: the manifest is public and unauthenticated (the server
 * mounts it exactly like /api/instance), it must be readable pre-login so it can gate
 * the login screen, and a stale JWT must not clearAuth() as a side effect of reading
 * it. 10s hard timeout.
 *
 * No projection and no defaults here. Every decision about what a failed or partial
 * fetch MEANS lives in lib/serverContract.js, so exactly one place interprets the
 * manifest. The previous fetchCapabilities projected to 2 of ~9 keys and threw the
 * rest away — including `version`, which the server publishes specifically "so an
 * agent can tell two instances apart" — and swallowed every error into fail-closed
 * defaults, which is how a client ends up guessing at contracts instead of reading
 * them. That guess produced interpretStatus(), which demanded a `mounted` field from
 * /mcp/status that no glassy-dash commit has ever emitted.
 *
 * @returns {Promise<{version:string, instanceId:string, accessMode:string, deploymentLocality:string, capabilities:object}>}
 * @throws {ApiError} on no-baseUrl, non-ok, or malformed body
 */
export async function fetchManifest() {
  const baseUrl = await getBaseUrl()
  if (!baseUrl) throw new ApiError(0, 'No server URL configured.')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10_000)
  try {
    const res = await fetch(`${baseUrl}${API_PATHS.capabilities}`, { signal: controller.signal })
    if (!res.ok) throw new ApiError(res.status, `Capability manifest unavailable (${res.status}).`)
    const body = await res.json()
    if (!body || typeof body !== 'object' || !body.capabilities || typeof body.capabilities !== 'object') {
      throw new ApiError(0, 'Capability manifest malformed.')
    }
    return body
  } finally {
    clearTimeout(timer)
  }
}

/**
 * POST /api/mcp-keys — issue a NAMED per-agent MCP key (every self-host; Glassy's cloud
 * from the agents-on-cloud release, where the plan caps the count and a key past the cap
 * gets 403 AGENT_KEY_LIMIT with the plan's sentence in `message`; older cloud builds 403
 * FEATURE_NOT_AVAILABLE). The returned `key` is shown
 * ONCE and never stored by the extension. A named key makes this browser
 * extension a VERIFIED principal: authorship, memory scoping and the activity
 * feed key off the pinned identity instead of a self-declared handshake name.
 * @param {{agentName: string}} body — the agent name pinned to the key
 * @returns {Promise<{id, key, agentName}>}
 */
export function createNamedMcpKey({ agentName }) {
  return apiFetch(API_PATHS.mcpKeys, {
    method: 'POST',
    body: { agentName },
  })
}

/**
 * GET /api/notifications?unread=1 — the owner's awareness lane (gated by
 * capabilities.notifications.available at the call site: every self-host, and Glassy's
 * cloud from the agents-on-cloud release). The
 * badge must NEVER throw into the popup, so any failure resolves to zero.
 * @returns {Promise<{notifications: Array, unreadCount: number}>}
 */
export async function fetchUnreadNotifications() {
  try {
    // Background lane: the badge is advisory and must never end a session. Before
    // authPolicy, a 401 here called clearAuth() and the catch below hid it — a silent
    // logout caused by a feature documented as "never load-bearing".
    const res = await apiFetch(`${API_PATHS.notifications}?unread=1`, { authPolicy: 'background' })
    return {
      notifications: Array.isArray(res?.notifications) ? res.notifications : [],
      unreadCount: Number(res?.unreadCount) || 0,
    }
  } catch {
    return { notifications: [], unreadCount: 0 }
  }
}

/**
 * POST /api/ext/mcp-token — Exchange JWT for MCP connection info.
 * Returns { mcpUrl, mcpToken } for configuring external AI tools.
 */
export function getMcpToken() {
  return apiFetch(API_PATHS.kbMcpToken, { method: 'POST' })
}

// ── Obsidian Vault (Phase A: Vault Browser) ───────────────────────────────────
// All endpoints are server-side and route through the bridge when the user is
// on self-host/WSL2. The extension never talks to the Obsidian Local REST API
// directly for vault browsing — the server proxies via the bridge SSE.
// These return the JSON body from apiFetch (which already parsed it).

/**
 * GET /api/obsidian/vault[/:path] — List a vault directory.
 * @param {string} [path] - vault-relative path ('' for root)
 * @returns {Promise<{type:'directory', path:string, files:string[]}|{type:'file', path:string, content:string}>}
 *   files is an array of strings; folders end with '/'.
 */
export function listVault(path = '') {
  const p = path ? `/${encodeURIComponent(path)}` : ''
  return apiFetch(`${API_PATHS.obsidianVault}${p}`)
}

/**
 * GET /api/obsidian/vault-file/*path?meta=true — Read a file + metadata.
 * @param {string} filePath - vault-relative file path
 * @param {boolean} [withMeta] - include links/backlinks/tags/frontmatter
 * @returns {Promise<{path:string, content:string, meta:?{links:[],backlinks:[],tags:[],frontmatter:{}}}>}
 */
export function readVaultFile(filePath, withMeta = true) {
  const params = withMeta ? '?meta=true' : ''
  return apiFetch(`${API_PATHS.obsidianVaultFile}/${encodeURIComponent(filePath)}${params}`)
}

/**
 * GET /api/obsidian/render/*path — Rendered HTML for a vault file.
 * @param {string} filePath - vault-relative file path
 * @returns {Promise<{path:string, html:string, raw:string}>}
 */
export function renderVaultFile(filePath) {
  return apiFetch(`${API_PATHS.obsidianRender}/${encodeURIComponent(filePath)}`)
}

/**
 * POST /api/obsidian/open — Open a file in the Obsidian desktop app.
 * @param {string} filePath - vault-relative file path
 * @returns {Promise<{ok:boolean, message:string}>}
 */
export function openInObsidian(filePath) {
  return apiFetch(API_PATHS.obsidianOpen, { method: 'POST', body: { path: filePath } })
}

/**
 * GET /api/obsidian/status — Bridge + plugin connection status.
 * @returns {Promise<{connected:boolean, authenticated:boolean, status:string, pluginVersion:?string, pluginWarning:?*>}>}
 */
export function getObsidianStatus() {
  return apiFetch(API_PATHS.obsidianStatus)
}

// ── Phase B: Quick Note + Daily Note ─────────────────────────────────────────

/**
 * GET /api/obsidian/daily — Fetch today's daily note content.
 * @returns {Promise<{content:?string, date:string, exists?:boolean}>}
 *   content is null when no daily note exists yet (404 from the plugin).
 */
export function getDailyNote() {
  return apiFetch(API_PATHS.obsidianDaily)
}

/**
 * POST /api/obsidian/daily/append — Append text to today's daily note.
 * @param {string} content - markdown text to append
 * @returns {Promise<{ok:boolean, message:string}>}
 */
export function appendDailyNote(content) {
  return apiFetch(API_PATHS.obsidianDailyAppend, {
    method: 'POST',
    body: { content },
  })
}

/**
 * POST /api/obsidian/push — Push a Glassy note to the vault as a .md file.
 * @param {string} noteId - the Glassy note id returned by saveNote()
 * @returns {Promise<{ok:boolean, message:string, filename:string}>}
 */
export function pushNoteToVault(noteId) {
  return apiFetch(API_PATHS.obsidianPush, { method: 'POST', body: { noteId } })
}

// ── Phase C/D: Vault search + tags ────────────────────────────────────────────

/**
 * GET /api/obsidian/search?q= — Search vault contents.
 * @param {string} query - search query
 * @returns {Promise<Array<{filename:string, matches:Array, score:number}>>}
 *   Passes through the Obsidian Local REST API search/simple response.
 */
export function searchVault(query) {
  return apiFetch(`${API_PATHS.obsidianSearch}?q=${encodeURIComponent(query)}`)
}

/**
 * GET /api/obsidian/tags — List all tags in the vault.
 * @returns {Promise<Array<{tag:string, count:number}>|{tags:Array}>}
 *   Passes through the Obsidian Local REST API /tags response, which is a
 *   BARE ARRAY of {tag, count} objects (not {tags:[...]}). Tags use the
 *   `.tag` key (not `.name` like Glassy tags). Consumers should handle both
 *   shapes via Array.isArray(result) || result?.tags.
 */
export function getVaultTags() {
  return apiFetch(API_PATHS.obsidianTags)
}
