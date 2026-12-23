/**
 * connect — connect this browser to a Glassy by choosing Allow in Glassy, with no password
 * typed into Capture (glassy docs/decisions, server/routes/browserConnect.js).
 *
 * Runs in the background worker, because the popup closes as soon as the person clicks into
 * Glassy. Two ways, chosen by what the Glassy says it can do (`capabilities.browserConnect`):
 *
 *   'code'    a Glassy on this computer or network. It shows an Allow card in the window that
 *             is already open, with four letters the popup shows too. The worker asks every
 *             couple of seconds whether the person has answered.
 *   'window'  every other Glassy. The browser's own sign-in window opens Glassy, where the
 *             person is signed in already or signs in as usual (Google, two-step, any way they
 *             like). Glassy returns a one-time code that only this browser can use (PKCE).
 *
 * What the popup shows lives in session storage: it survives the worker being stopped, is
 * gone when the browser closes, and pages can't read it.
 */
import { API_PATHS, STORAGE_KEYS } from './constants.js'
import { getBaseUrl, setToken, clearAuth } from './auth.js'
import { newSignIn, reachHome } from './home.js'
import { checkGlassyAt, glassyName, isThisComputer } from './connection.js'

export const CONNECT_KEY = 'glassy_connect'
export const CONNECT_ALARM = 'glassy_connect'
export const BROWSER_TOKEN_PREFIX = 'gbc_'
const POLL_EVERY_MS = 2_000
const HEARTBEAT_MS = 15_000
const REQUEST_TIMEOUT_MS = 15_000

/** True when the stored sign-in is a browser connection, which Glassy lists and can turn off. */
export const isBrowserToken = (token) => typeof token === 'string' && token.startsWith(BROWSER_TOKEN_PREFIX)

// ── What this browser is called in Glassy's list ─────────────────────────────

/** Only names the server knows; it writes "A browser" for anything else. */
export function describeThisBrowser(nav = globalThis.navigator) {
  const ua = String(nav?.userAgent || '')
  const brands = (nav?.userAgentData?.brands || []).map((b) => String(b.brand))
  let browser = null
  if (nav?.brave || brands.includes('Brave')) browser = 'Brave'
  else if (/\bEdg\//.test(ua)) browser = 'Edge'
  else if (/\bOPR\//.test(ua) || brands.includes('Opera')) browser = 'Opera'
  else if (/\bVivaldi\//.test(ua) || brands.includes('Vivaldi')) browser = 'Vivaldi'
  else if (/\bFirefox\//.test(ua)) browser = 'Firefox'
  else if (/\bChrom(e|ium)\//.test(ua)) browser = 'Chrome'
  let system = null
  if (/\bCrOS\b/.test(ua)) system = 'ChromeOS'
  else if (/Android/.test(ua)) system = 'Android'
  else if (/Windows/.test(ua)) system = 'Windows'
  else if (/Macintosh|Mac OS X/.test(ua)) system = 'Mac'
  else if (/Linux|X11/.test(ua)) system = 'Linux'
  return { browser, system }
}

/** How a Glassy can be connected to: 'code', 'window' or 'password' (an older Glassy). */
export function connectWay(manifest) {
  const can = manifest?.capabilities?.browserConnect
  if (can?.available !== true) return 'password'
  return can.nearby === true ? 'code' : 'window'
}

// ── State ────────────────────────────────────────────────────────────────────

const readState = async () => (await chrome.storage.session.get(CONNECT_KEY))?.[CONNECT_KEY] || null
const writeState = (state) => chrome.storage.session.set({ [CONNECT_KEY]: state })
const stillCurrent = async (run) => (await readState())?.run === run

/** The part of the state the popup shows. The secrets stay in the worker's copy. */
export function publicState(state) {
  if (!state) return { phase: 'idle' }
  const { phase, code, baseUrl, expiresAt, message } = state
  return { phase, code, baseUrl, expiresAt, message }
}

async function stop(run, message) {
  if (!await stillCurrent(run)) return
  await writeState({ phase: 'stopped', message })
  await chrome.alarms.clear(CONNECT_ALARM).catch(() => {})
}

// ── Requests ─────────────────────────────────────────────────────────────────

/** { status, data }; status 0 when nothing answered. */
async function ask(url, { method = 'GET', body } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method,
      credentials: 'omit',
      cache: 'no-store',
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    })
    return { status: res.status, data: await res.json().catch(() => null) }
  } catch {
    return { status: 0, data: null }
  } finally {
    clearTimeout(timer)
  }
}

/** Close the Allow card of a request nobody waits for any more, so only one code is on show. */
function withdraw(state) {
  if (state?.phase === 'code') ask(`${state.baseUrl}${API_PATHS.connectRequests}/${encodeURIComponent(state.id)}`, { method: 'DELETE' })
}

const notAnswering = (baseUrl) => (isThisComputer(baseUrl)
  ? 'Glassy on this computer isn’t answering. Open it, then choose Connect again.'
  : `${glassyName(baseUrl)} isn’t answering. Check your connection, then choose Connect again.`)

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const randomText = () => b64url(crypto.getRandomValues(new Uint8Array(32)))

// ── The flow ─────────────────────────────────────────────────────────────────

// The request this worker is working on. A worker that was stopped forgets it.
let liveRun = null

let onConnected = async () => {}
/** What the worker does once connected (send waiting saves, tell the person). */
export function whenConnected(fn) { onConnected = fn }

/**
 * Start connecting to the Glassy that is chosen now. Returns what to show at once; what
 * follows reaches the popup through session storage.
 */
export async function startConnect() {
  const baseUrl = await getBaseUrl()
  const run = randomText()
  withdraw(await readState())
  liveRun = run
  await writeState({ run, phase: 'starting', baseUrl })
  const found = await checkGlassyAt(baseUrl)
  if (!found.ok) {
    await stop(run, notAnswering(baseUrl))
    return publicState(await readState())
  }
  const way = connectWay(found.manifest)
  if (way === 'password') {
    await stop(run, 'This Glassy is an older version. Sign in with your email and password.')
    return publicState(await readState())
  }
  if (way === 'code') {
    const res = await ask(`${baseUrl}${API_PATHS.connectRequests}`, { method: 'POST', body: { kind: 'browser', ...describeThisBrowser() } })
    if (!await stillCurrent(run)) return publicState(await readState())
    if (res.status === 201 && res.data?.id && res.data?.code) {
      await writeState({
        run, phase: 'code', baseUrl, id: res.data.id, code: res.data.code,
        expiresAt: Date.now() + (Number(res.data.expiresIn) || 600) * 1000,
      })
      await chrome.alarms.create(CONNECT_ALARM, { periodInMinutes: 0.5 }).catch(() => {})
      resumeConnect()
      return publicState(await readState())
    }
    // 403: this browser reaches it from outside, so there may be no open window to show the
    // card in. The sign-in window works from anywhere.
    if (res.status !== 403) {
      await stop(run, res.status === 429
        ? 'Glassy is already waiting for answers to other requests. Answer those in Glassy, then choose Connect again.'
        : notAnswering(baseUrl))
      return publicState(await readState())
    }
  }
  if (!chrome.identity?.launchWebAuthFlow) {
    await stop(run, 'This browser can’t open Glassy’s sign-in window. Use your email and password instead.')
    return publicState(await readState())
  }
  await writeState({ run, phase: 'window', baseUrl })
  openWindow(run, baseUrl)
  return publicState(await readState())
}

async function openWindow(run, baseUrl) {
  // Browsers stop an idle worker, and with it the wait for the window. Any storage call counts
  // as activity.
  const heartbeat = setInterval(() => { readState().catch(() => {}) }, HEARTBEAT_MS)
  try {
    const verifier = randomText()
    const state = randomText()
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
    const redirectUri = chrome.identity.getRedirectURL()
    const { browser, system } = describeThisBrowser()
    const q = new URLSearchParams({ return: redirectUri, challenge, state })
    if (browser) q.set('browser', browser)
    if (system) q.set('system', system)

    let back
    try {
      back = await chrome.identity.launchWebAuthFlow({ url: `${baseUrl}/#/connect/browser?${q}`, interactive: true })
    } catch (err) {
      const unreachable = /could not be loaded|network/i.test(String(err?.message || ''))
      await stop(run, unreachable ? notAnswering(baseUrl) : 'The Glassy window was closed before you chose Allow, so nothing was connected.')
      return
    }
    // Cancelled, or another Glassy chosen, while the window was open: the code is left unused.
    if (!await stillCurrent(run)) return
    const answer = new URL(back)
    if (!back.startsWith(redirectUri) || answer.searchParams.get('state') !== state) {
      await stop(run, 'The answer didn’t match this request, so nothing was connected. Choose Connect to start again.')
      return
    }
    if (answer.searchParams.get('error')) {
      await stop(run, DENIED)
      return
    }
    const res = await ask(`${baseUrl}${API_PATHS.connectToken}`, {
      method: 'POST',
      body: { code: answer.searchParams.get('code'), codeVerifier: verifier, redirectUri },
    })
    if (res.status === 200 && isBrowserToken(res.data?.token)) await finish(run, baseUrl, res.data)
    else await stop(run, res.status === 0 ? notAnswering(baseUrl) : EXPIRED)
  } catch (err) {
    console.warn('[Glassy] connect:', err?.message)
    await stop(run, INTERRUPTED)
  } finally {
    clearInterval(heartbeat)
  }
}

const DENIED = 'You chose Don’t allow, so nothing was connected.'
const INTERRUPTED = 'Something interrupted the connection, so nothing was connected. Choose Connect to start again.'
const EXPIRED = 'The request ran out of time, so nothing was connected. Choose Connect to start again.'

let polling = false

/** Keep asking whether the person has answered. Safe to call at any time; one loop runs. */
export async function resumeConnect() {
  if (polling) return
  polling = true
  try {
    for (;;) {
      const state = await readState()
      if (state?.phase !== 'code') {
        await chrome.alarms.clear(CONNECT_ALARM).catch(() => {})
        return
      }
      if (Date.now() > state.expiresAt) { await stop(state.run, EXPIRED); return }
      const res = await ask(`${state.baseUrl}${API_PATHS.connectRequests}/${encodeURIComponent(state.id)}`)
      const status = res.status === 200 ? res.data?.status : null
      if (status === 'allowed' && isBrowserToken(res.data?.token)) { await finish(state.run, state.baseUrl, res.data); return }
      if (status === 'denied') { await stop(state.run, DENIED); return }
      if (status === 'expired') { await stop(state.run, EXPIRED); return }
      // 'pending', or no answer this time: Glassy may be restarting. Ask again.
      await new Promise((resolve) => setTimeout(resolve, POLL_EVERY_MS))
    }
  } finally {
    polling = false
  }
}

async function finish(run, baseUrl, { token, id, name }) {
  // Cancelled or moved to another Glassy in the last moment: hand the connection back.
  if (!await stillCurrent(run) || (await getBaseUrl()) !== baseUrl) {
    await turnOffConnection(baseUrl, token)
    return
  }
  await chrome.alarms.clear(CONNECT_ALARM).catch(() => {})
  await clearAuth()
  await newSignIn(baseUrl).catch(() => {})
  await setToken(token)
  if (id) await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { id, baseUrl } })
  await writeState({ phase: 'connected', name })
  await onConnected({ baseUrl, name })
}

export async function getConnectState() {
  const state = await readState()
  if (state?.phase === 'code') resumeConnect()
  // The wait for the window ends with the worker, so nothing would ever answer this one.
  if ((state?.phase === 'window' || state?.phase === 'starting') && state.run !== liveRun) {
    await stop(state.run, INTERRUPTED)
    return publicState(await readState())
  }
  return publicState(state)
}

/** Stop waiting, or put away the last message. */
export async function cancelConnect() {
  withdraw(await readState())
  await chrome.storage.session.remove(CONNECT_KEY)
  await chrome.alarms.clear(CONNECT_ALARM).catch(() => {})
}

// ── Ending a connection ──────────────────────────────────────────────────────

/** Take this browser off Glassy's list. Best effort: signing out here never waits on it. */
export async function turnOffConnection(baseUrl, token) {
  if (!isBrowserToken(token)) return
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 4_000)
  try {
    await fetch(`${baseUrl}${API_PATHS.connectCurrent}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
  } catch { /* it ends by itself after 90 days without use, or with Turn off in Glassy */ } finally {
    clearTimeout(timer)
  }
}

/** The connection this browser holds now, to turn off before the sign-in is dropped. */
export async function currentConnection() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.token)
  const token = stored?.[STORAGE_KEYS.token]
  if (!isBrowserToken(token)) return null
  const baseUrl = await reachHome(await getBaseUrl(), token)
  return baseUrl ? { baseUrl, token } : null
}
