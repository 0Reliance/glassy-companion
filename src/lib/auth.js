/**
 * Auth helpers — JWT + active-account state in chrome.storage.local so the
 * session survives browser restarts (matches user expectation: "stay signed in").
 * The JWT's own `exp` claim is enforced by `getToken()` so a stale token is
 * still rejected, and `clearAuth()` wipes everything on explicit logout.
 *
 * User profile cache also lives in chrome.storage.local.
 */
import { isAllowedServerUrl, SERVER_URL_RULE } from './urlUtils.js'
import { glassyName, isThisComputer } from './connection.js'
import { lostTouch, newSignIn, reachHome, rememberHome } from './home.js'
import { STORAGE_KEYS, DEFAULT_BASE_URL, API_PATHS } from './constants.js'

// Cap interactive auth requests (login, verify) so an unreachable/hanging
// server can't leave the popup spinner spinning forever. apiFetch enforces
// its own 30s cap; these raw fetches previously had none.
const AUTH_REQUEST_TIMEOUT_MS = 15_000

/**
 * Decode JWT payload (base64url → JSON). Returns null if malformed.
 * @param {string} token
 */
function decodeJwtPayload(token) {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    // base64url → base64 → decode
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(base64))
  } catch {
    return null
  }
}

/**
 * Returns true if the JWT exp claim is in the past.
 * Treats tokens with no exp as valid.
 */
function isTokenExpired(token) {
  const payload = decodeJwtPayload(token)
  if (!payload?.exp) return false
  return Date.now() / 1000 >= payload.exp
}

/**
 * Seconds until the stored JWT expires, or null when there is no token or it
 * carries no exp. Never clears anything — safe from headless contexts.
 * @param {string|null} token
 */
export function tokenSecondsLeft(token, nowSeconds = Date.now() / 1000) {
  if (!token) return null
  const payload = decodeJwtPayload(token)
  if (!payload?.exp) return null
  return payload.exp - nowSeconds
}

/** Retrieve the stored JWT token, or null if not logged in or expired. */
export async function getToken() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.token)
  let token = result[STORAGE_KEYS.token] || null
  if (!token) {
    // Migration: legacy builds (≤ v2.2.x) stored the token in session storage,
    // which Chrome clears on browser restart. Promote it to local once so users
    // who upgrade aren't logged out, then drop the session copy.
    try {
      const legacy = await chrome.storage.session.get(STORAGE_KEYS.token)
      const legacyToken = legacy?.[STORAGE_KEYS.token]
      if (legacyToken) {
        await chrome.storage.local.set({ [STORAGE_KEYS.token]: legacyToken })
        await chrome.storage.session.remove(STORAGE_KEYS.token)
        token = legacyToken
      }
    } catch {
      // Session storage may be unavailable in some contexts (tests); ignore.
    }
  }
  if (token && isTokenExpired(token)) {
    await clearAuth()
    return null
  }
  return token
}

/** Persist the JWT token in local storage so it survives browser restarts. */
export async function setToken(token) {
  await chrome.storage.local.set({ [STORAGE_KEYS.token]: token })
}

/**
 * Peek at the stored JWT token WITHOUT clearing it on expiry.
 *
 * `getToken()` calls `clearAuth()` when the JWT is expired, which is correct
 * for interactive contexts (popup, save flows) — the user will be prompted to
 * log in again. But the offscreen document holds the Obsidian Bridge SSE
 * connection and has no UI to re-authenticate. If it calls `getToken()` and the
 * JWT expired, `clearAuth()` would nuke the token and the offscreen doc would
 * silently fail with "Not authenticated" — the user gets no feedback.
 *
 * This non-destructive variant returns the token (or null if expired) WITHOUT
 * clearing auth. Callers that detect expiry should report it via a message to
 * the service worker (which can show a notification) rather than clearing auth
 * silently from a headless context.
 *
 * @returns {Promise<string|null>} The stored JWT, or null if absent/expired.
 */
export async function peekToken() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.token)
  let token = result[STORAGE_KEYS.token] || null
  if (!token) {
    // Same legacy migration as getToken(), but non-destructive.
    try {
      const legacy = await chrome.storage.session.get(STORAGE_KEYS.token)
      const legacyToken = legacy?.[STORAGE_KEYS.token]
      if (legacyToken) {
        await chrome.storage.local.set({ [STORAGE_KEYS.token]: legacyToken })
        await chrome.storage.session.remove(STORAGE_KEYS.token)
        token = legacyToken
      }
    } catch { /* session storage unavailable */ }
  }
  if (token && isTokenExpired(token)) {
    return null // expired — do NOT clearAuth() from a headless context
  }
  return token
}

/** Clear auth state — token, cached user, and active account selection. */
export async function clearAuth() {
  await chrome.storage.local.remove(STORAGE_KEYS.token)
  await chrome.storage.local.remove(STORAGE_KEYS.activeAccountId)
  await chrome.storage.local.remove(STORAGE_KEYS.user)
  await chrome.storage.local.remove(STORAGE_KEYS.connection)
  // Belt-and-braces: also drop any legacy session-scoped copies from older builds.
  try {
    await chrome.storage.session.remove(STORAGE_KEYS.token)
    await chrome.storage.session.remove(STORAGE_KEYS.activeAccountId)
  } catch {
    // Session storage may be unavailable in some contexts; ignore.
  }
}

/** Retrieve cached user profile, or null. */
export async function getCachedUser() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.user)
  return result[STORAGE_KEYS.user] || null
}

/** Cache user profile locally so popup doesn't need to re-fetch /me on every open. */
export async function setCachedUser(user) {
  await chrome.storage.local.set({ [STORAGE_KEYS.user]: user })
}

/** Retrieve the active account ID, or null (uses primary account via server fallback). */
// Stored in local storage alongside the JWT so the account selection survives
// browser restarts — matches the persisted login lifetime.
export async function getActiveAccountId() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.activeAccountId)
  return result[STORAGE_KEYS.activeAccountId] || null
}

/** Set the active account ID for multi-account support. */
export async function setActiveAccountId(accountId) {
  if (accountId) {
    await chrome.storage.local.set({ [STORAGE_KEYS.activeAccountId]: accountId })
  } else {
    await chrome.storage.local.remove(STORAGE_KEYS.activeAccountId)
  }
}

/** Get configured base URL (allows users to point at self-hosted instances). */
export async function getBaseUrl() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.baseUrl)
  return result[STORAGE_KEYS.baseUrl] || DEFAULT_BASE_URL
}

/** Batch-read baseUrl + activeAccountId in a single storage call. */
export async function getApiContext() {
  const result = await chrome.storage.local.get([
    STORAGE_KEYS.baseUrl,
    STORAGE_KEYS.activeAccountId,
  ])
  return {
    baseUrl: result[STORAGE_KEYS.baseUrl] || DEFAULT_BASE_URL,
    activeAccountId: result[STORAGE_KEYS.activeAccountId] || null,
  }
}

/** Set a custom base URL (for self-hosted Glassy instances). */
export async function setBaseUrl(url) {
  const clean = url.replace(/\/+$/, '')
  // Accept HTTPS for any host, or HTTP for self-hosted local networks:
  // localhost, 127.0.0.1, [::1], private LAN (10/172.16/192.168), Tailscale (*.ts.net)
  if (!isAllowedServerUrl(clean)) {
    throw new Error(SERVER_URL_RULE)
  }
  // A sign-in belongs to one Glassy. Drop it BEFORE the address changes, so no request can
  // carry it to the new one. Saves still waiting stay queued for the Glassy they were made for.
  if (clean !== (await getBaseUrl())) await clearAuth()
  await chrome.storage.local.set({ [STORAGE_KEYS.baseUrl]: clean })
  // The contract cache carries the baseUrl inside its entry, so a stale manifest cannot be
  // READ after a switch; drop it anyway. By key, not through serverContract.js: this runs in
  // the background worker, where Chrome refuses dynamic import(), and a static one is circular.
  await chrome.storage.local.remove(STORAGE_KEYS.serverContract)
}

/** What to say when the Glassy we are signing in to doesn't answer. */
async function noAnswerMessage() {
  const url = await getBaseUrl()
  return isThisComputer(url)
    ? 'Glassy on this computer isn’t answering. Open it, then sign in again.'
    : `${glassyName(url)} isn’t answering. Check your connection and the address below.`
}

async function postAuth(path, body, fallbackError) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT_MS)
  try {
    const baseUrl = await getBaseUrl()
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, status: res.status, error: data?.error || fallbackError }
    return { ok: true, data }
  } catch {
    return { ok: false, error: await noAnswerMessage() }
  } finally {
    clearTimeout(timer)
  }
}

/** Store a finished sign-in. Never stores one without a token. */
async function finishLogin(data) {
  if (!data?.token || typeof data.token !== 'string') {
    return { ok: false, error: 'This address didn’t answer like Glassy. Check the address below.' }
  }
  await newSignIn(await getBaseUrl()).catch(() => {})
  await setToken(data.token)
  await setCachedUser(data.user)
  return { ok: true, user: data.user, token: data.token }
}

/**
 * Login with email + password.
 * Returns { ok: true, user, token }, { ok: false, needsCode: true, mfaToken } for an account
 * with two-step sign-in, or { ok: false, error }.
 */
export async function login(email, password) {
  if (!email || !/.+@.+\..+/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' }
  }
  const res = await postAuth(API_PATHS.login, { email, password }, 'Glassy didn’t accept that sign-in. Check your email and password.')
  if (!res.ok) return { ok: false, error: res.error }
  if (res.data?.requires2FA && typeof res.data.mfaToken === 'string') {
    return { ok: false, needsCode: true, mfaToken: res.data.mfaToken }
  }
  return finishLogin(res.data)
}

/** Second step of login() for an account with two-step sign-in. */
export async function loginWithCode(mfaToken, code) {
  const res = await postAuth(API_PATHS.loginCode, { mfaToken, code: String(code || '').trim() },
    'That code didn’t match. Use the current code from your authenticator app, or a recovery code.')
  if (!res.ok) return { ok: false, error: res.error }
  return finishLogin(res.data)
}

/**
 * Verify the stored token is still valid by calling /api/ext/me.
 * Returns { ok: true, user }, { ok: false, reason: 'signed-out' }, or
 * { ok: false, reason: 'no-answer', user } when Glassy can't be reached: the person is
 * still signed in, so the caller must not send them to the sign-in form.
 */
export async function verifyToken() {
  const token = await getToken()
  if (!token) return { ok: false, reason: 'signed-out' }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT_MS)
  try {
    const baseUrl = await reachHome(await getBaseUrl(), token)
    if (!baseUrl) return { ok: false, reason: 'no-answer', user: await getCachedUser() }
    const activeAccountId = await getActiveAccountId()
    const headers = { Authorization: `Bearer ${token}` }
    if (activeAccountId) headers['X-Account-Id'] = activeAccountId
    const res = await fetch(`${baseUrl}${API_PATHS.me}`, { headers, signal: controller.signal })
    if (!res.ok) {
      // Only a REAL authentication failure (401) may end the session.
      // Transient server errors (5xx during a deploy/outage) must NOT wipe
      // the stored token — otherwise a brief backend blip logs every user
      // out of the extension (and drops their active-account context).
      if (res.status === 401) {
        await clearAuth()
        return { ok: false, reason: 'signed-out' }
      }
      return { ok: false, reason: 'no-answer', user: await getCachedUser() }
    }
    const user = await res.json()
    await setCachedUser(user)
    // Persist the active account ID so subsequent API calls include X-Account-Id
    if (user.activeAccountId && !activeAccountId) {
      await setActiveAccountId(user.activeAccountId)
    }
    await rememberHome(baseUrl, user.id).catch(() => {})
    return { ok: true, user }
  } catch {
    await lostTouch()
    return { ok: false, reason: 'no-answer', user: await getCachedUser().catch(() => null) }
  } finally {
    clearTimeout(timer)
  }
}

// ── Session renewal ──────────────────────────────────────────────────────────
// A sign-in lasts 7 days. Before this, capture, the offline queue and the
// Obsidian bridge all stopped once a week until the person opened the popup and
// signed in again. The server (glassy ≥ 2.65.29) swaps a still-valid sign-in for
// a fresh one at POST /api/auth/renew, up to 90 days after the password was
// typed and only while the password is unchanged.
export const RENEW_WHEN_SECONDS_LEFT = 6 * 24 * 3600

let _renewInFlight = null

/**
 * Renew the stored sign-in when it has less than ~6 days left. Never signs the
 * person out: a refusal (401), an older server (404) or a network error leaves
 * the current token alone, and the token simply runs out as it did before.
 * @returns {Promise<'renewed'|'not-due'|'signed-out'|'unsupported'|'refused'|'failed'|'changed'>}
 */
export function renewSessionIfDue() {
  if (_renewInFlight) return _renewInFlight
  _renewInFlight = (async () => {
    const token = await peekToken()
    if (!token) return 'signed-out'
    const left = tokenSecondsLeft(token)
    if (left === null || left > RENEW_WHEN_SECONDS_LEFT) return 'not-due'

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT_MS)
    try {
      const { baseUrl: chosen, activeAccountId } = await getApiContext()
      const baseUrl = await reachHome(chosen, token)
      if (!baseUrl) return 'failed'
      const res = await fetch(`${baseUrl}${API_PATHS.renewSession}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(activeAccountId ? { 'X-Account-Id': activeAccountId } : {}),
        },
        body: '{}',
        signal: controller.signal,
      })
      if (res.status === 404) return 'unsupported'
      if (!res.ok) return 'refused'
      const data = await res.json().catch(() => null)
      if (!data?.token || typeof data.token !== 'string') return 'failed'
      // The person may have signed out or into another account while we waited.
      const current = await peekToken()
      if (current !== token) return 'changed'
      await setToken(data.token)
      return 'renewed'
    } catch {
      return 'failed'
    } finally {
      clearTimeout(timer)
    }
  })().finally(() => { _renewInFlight = null })
  return _renewInFlight
}
