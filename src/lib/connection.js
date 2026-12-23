/**
 * connection — is there a Glassy at this address, and what do we call it?
 *
 * Until 2.21.8 any well-formed address was accepted, so a typing mistake (or a Glassy that
 * was closed) only showed up later as "Network error" on the sign-in form. An address is
 * now checked before it is used, and each way it can go wrong has its own answer.
 */
import { DEFAULT_BASE_URL, API_PATHS } from './constants.js'
import { isAllowedServerUrl } from './urlUtils.js'

export const CLEAR_BASE_URL = 'https://clear.glassy.fyi'
const CHECK_TIMEOUT_MS = 8_000

/** True for an address on this computer (Glassy Desktop, or a Glassy you run here). */
export function isThisComputer(url) {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host === 'localhost' || host === '[::1]' || /^127\./.test(host)
  } catch { return false }
}

/** What to call the Glassy at this address in a sentence. */
export function glassyName(url) {
  if (url === DEFAULT_BASE_URL) return 'Glassy'
  if (url === CLEAR_BASE_URL) return 'Clear'
  if (isThisComputer(url)) return 'Glassy on this computer'
  try { return `Glassy at ${new URL(url).host}` } catch { return 'Glassy' }
}

/**
 * Turn what a person typed or pasted into an address: a missing scheme is filled in, a
 * pasted page link keeps only its origin, and the website is sent to the app it is for.
 * Returns null when it can't be read as an address.
 */
export function readServerInput(text) {
  const raw = String(text || '').trim()
  if (!raw) return null
  let u
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch { return null }
  if (!u.hostname || u.username || u.password) return null
  // No scheme typed and the host may use plain http (this computer, home network): use it.
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    const http = `http://${u.host}`
    if (isAllowedServerUrl(http) && !/\.ts\.net$/i.test(u.hostname)) return http
  }
  if (/^(www\.)?glassy\.fyi$/i.test(u.hostname)) return DEFAULT_BASE_URL
  return u.origin === 'null' ? null : u.origin
}

async function getJson(url, signal) {
  const res = await fetch(url, { signal, credentials: 'omit', cache: 'no-store' })
  if (!res.ok) return null
  return res.json().catch(() => null)
}

/**
 * Ask an address whether it is a Glassy. Sends no sign-in.
 * @returns {Promise<{ok: true, manifest: object|null} | {ok: false, reason: 'not-allowed'|'no-answer'|'not-glassy'}>}
 */
export async function checkGlassyAt(baseUrl) {
  if (!isAllowedServerUrl(baseUrl)) return { ok: false, reason: 'not-allowed' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS)
  try {
    const manifest = await getJson(`${baseUrl}${API_PATHS.capabilities}`, controller.signal)
    if (manifest?.capabilities && typeof manifest.capabilities === 'object') return { ok: true, manifest }
    // A Glassy from before the capabilities page still answers its health check.
    const health = await getJson(`${baseUrl}${API_PATHS.health}`, controller.signal)
    if (health?.status === 'ok') return { ok: true, manifest: null }
    return { ok: false, reason: 'not-glassy' }
  } catch {
    return { ok: false, reason: 'no-answer' }
  } finally {
    clearTimeout(timer)
  }
}

/** The sentence a person sees when an address can't be used. */
export function addressProblem(reason, baseUrl) {
  switch (reason) {
    case 'unreadable':
      return 'That doesn’t look like an address. In Glassy, open Apps, then copy the address shown there.'
    case 'not-allowed':
      return 'This address needs to start with https://. Plain http:// works only on this computer or your own network.'
    case 'not-glassy':
      return 'Something answers at this address, but it isn’t Glassy. In Glassy, open Apps, then copy the address shown there.'
    default:
      return isThisComputer(baseUrl)
        ? 'No Glassy is answering at this address. Open Glassy on this computer, then check the address it shows under Apps.'
        : 'No Glassy is answering at this address. Check the address, and that Glassy is running.'
  }
}

/** The browser permission pattern for an address on this computer, or null. */
export function localPermissionOrigin(baseUrl) {
  try {
    const u = new URL(baseUrl)
    if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return null
    return `${u.protocol}//${u.hostname}/*`
  } catch { return null }
}

/** True when the browser hasn't given Capture access to this computer yet. */
export async function needsLocalPermission(baseUrl) {
  const origin = localPermissionOrigin(baseUrl)
  if (!origin || !globalThis.chrome?.permissions?.contains) return false
  try { return !(await chrome.permissions.contains({ origins: [origin] })) } catch { return false }
}

/** Ask the browser for access to this computer. Call it from a click. */
export async function requestLocalPermission(baseUrl) {
  const origin = localPermissionOrigin(baseUrl)
  if (!origin) return false
  try { return await chrome.permissions.request({ origins: [origin] }) } catch { return false }
}
