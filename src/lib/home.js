/**
 * home — Glassy Desktop may move to another address on this computer (its port, when another
 * program took it). This finds it, makes sure it is the same Glassy, and follows it.
 *
 * Glassy Desktop answers "which address?" on one of three fixed ports (glassy desktop/finder.js).
 * Any program on this computer could answer there, or be listening at Glassy's old address, so
 * an answer is only a hint. Before Capture sends a connection's token to an address it asks for
 * proof that only the Glassy which made that connection can give (HMAC over a random text and
 * the address itself). Someone signed in with a password has no connection to prove, so their
 * new address is offered in the popup instead of followed.
 *
 * Kept in local storage:
 *   glassy_home        { baseUrl, installId, userId, moves: [old addresses] }
 *   glassy_connection  { id, baseUrl }, dropped with the sign-in (auth.js clearAuth)
 */
import { API_PATHS, STORAGE_KEYS } from './constants.js'
import { checkGlassyAt, isThisComputer } from './connection.js'

export const FINDER_PORTS = [39411, 39412, 39413]
const FINDER_TIMEOUT_MS = 1_500
const PROOF_TIMEOUT_MS = 5_000
/** How long an answer counts: short, so a program that takes the port of a Glassy that just quit is asked too. Any request that gets no answer ends it sooner. */
const SURE_FOR_MS = 10_000
/** After a miss, how long before asking again, so a queue of saves doesn't ask once each. */
const MISSED_FOR_MS = 3_000
const SEEN_KEY = 'glassy_home_seen'

const { home: HOME, connection: CONNECTION, baseUrl: BASE_URL, token: TOKEN, serverContract: CONTRACT } = STORAGE_KEYS

/** localhost and 127.0.0.1 are one place; Glassy Desktop calls itself the second. */
const plain = (url) => String(url || '').replace(/\/+$/, '').replace(/^http:\/\/localhost(?=:|$)/i, 'http://127.0.0.1')

async function fetchJson(url, init, ms) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    const res = await fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'error', ...init, signal: controller.signal })
    return res.ok ? await res.json() : null
  } catch { return null } finally { clearTimeout(timer) }
}

/**
 * Glassy Desktop on this computer, if it is open: { baseUrl, installId, manifest } or null.
 * Sends nothing about the person.
 */
export async function findDesktop() {
  const answers = await Promise.all(FINDER_PORTS.map((port) => fetchJson(
    `http://127.0.0.1:${port}/glassy`, { headers: { 'X-Glassy-Finder': '1' } }, FINDER_TIMEOUT_MS)))
  for (const a of answers) {
    if (a?.app !== 'glassy-desktop' || !/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(a.address) || !/^[0-9a-f]{32}$/.test(a.id)) continue
    const at = await checkGlassyAt(a.address)
    if (at.ok && at.manifest?.installId === a.id) return { baseUrl: a.address, installId: a.id, manifest: at.manifest }
  }
  return null
}

const enc = new TextEncoder()
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Does the Glassy at this address hold the connection this token belongs to? Sends neither. */
async function proves(baseUrl, id, token) {
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const answer = await fetchJson(`${baseUrl}${API_PATHS.connectProve}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, nonce }),
  }, PROOF_TIMEOUT_MS)
  if (typeof answer?.proof !== 'string') return false
  // The server keeps only the token's SHA-256, as hex, and uses that text as the key.
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)))
  const hex = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('')
  const key = await crypto.subtle.importKey('raw', enc.encode(hex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return answer.proof === b64url(await crypto.subtle.sign('HMAC', key, enc.encode(`${nonce}|${plain(baseUrl)}`)))
}

// Session storage may be missing in some contexts; then every request simply asks again.
async function seen() { try { return (await chrome.storage.session.get(SEEN_KEY))?.[SEEN_KEY] || null } catch { return null } }
async function setSeen(v) { try { await chrome.storage.session.set({ [SEEN_KEY]: v }) } catch { /* see above */ } }

/** A request got no answer: ask who is at the address before the next one. */
export async function lostTouch() { try { await chrome.storage.session.remove(SEEN_KEY) } catch { /* see above */ } }

let asking = null

/**
 * The address to send a signed-in request to: the one it was given, or the new one when Glassy
 * Desktop has moved. Null when something else is there, or nothing: treat it as no answer.
 * Everything that isn't a known Glassy Desktop on this computer passes straight through.
 */
export async function reachHome(baseUrl, token) {
  if (!token || !isThisComputer(baseUrl)) return baseUrl
  const { [HOME]: home, [CONNECTION]: connection } = await chrome.storage.local.get([HOME, CONNECTION])
  if (!home?.installId || home.baseUrl !== baseUrl) return baseUrl
  const last = await seen()
  if (last?.baseUrl === baseUrl) {
    const age = Date.now() - last.at
    if (last.ok && age < SURE_FOR_MS) return baseUrl
    if (!last.ok && age < MISSED_FOR_MS) return null
  }
  asking ||= look(home, connection?.baseUrl === baseUrl ? connection : null, token).finally(() => { asking = null })
  return asking
}

async function look(home, connection, token) {
  const { baseUrl } = home
  const same = connection
    ? await proves(baseUrl, connection.id, token)
    : (await checkGlassyAt(baseUrl)).manifest?.installId === home.installId
  if (same) { await setSeen({ baseUrl, ok: true, at: Date.now() }); return baseUrl }
  const moved = connection ? await follow(home, connection, token) : null
  if (!moved) await setSeen({ baseUrl, ok: false, at: Date.now() })
  return moved
}

async function follow(home, connection, token) {
  const found = await findDesktop()
  if (!found || found.installId !== home.installId || found.baseUrl === plain(home.baseUrl)) return null
  if (!await proves(found.baseUrl, connection.id, token)) return null
  // The person may have signed out or chosen another Glassy meanwhile.
  const now = await chrome.storage.local.get([TOKEN, BASE_URL])
  if (now[TOKEN] !== token || now[BASE_URL] !== home.baseUrl) return null
  await chrome.storage.local.set({
    [BASE_URL]: found.baseUrl,
    [CONNECTION]: { ...connection, baseUrl: found.baseUrl },
    [HOME]: { ...home, baseUrl: found.baseUrl, moves: [...(home.moves || []), home.baseUrl] },
  })
  await chrome.storage.local.remove(CONTRACT)
  await setSeen({ baseUrl: found.baseUrl, ok: true, at: Date.now() })
  return found.baseUrl
}

/**
 * Glassy answered this person at this address: remember which installation it is. When it is
 * the same installation and person as before at another address, saves waiting there move here.
 */
export async function rememberHome(baseUrl, userId) {
  if (!isThisComputer(baseUrl) || userId === undefined || userId === null) return
  const { [HOME]: home } = await chrome.storage.local.get(HOME)
  if (home?.baseUrl === baseUrl && home.userId === userId) return
  const installId = (await checkGlassyAt(baseUrl)).manifest?.installId
  if (!installId) return
  const same = home?.installId === installId && home.userId === userId && home.baseUrl !== baseUrl
  await chrome.storage.local.set({ [HOME]: { baseUrl, installId, userId, moves: same ? [...(home.moves || []), home.baseUrl] : [] } })
}

/** A new sign-in at this address. Forget a different installation that was here before. */
export async function newSignIn(baseUrl) {
  await lostTouch()
  const { [HOME]: home } = await chrome.storage.local.get(HOME)
  if (home?.baseUrl !== baseUrl) return
  if ((await checkGlassyAt(baseUrl)).manifest?.installId !== home.installId) await chrome.storage.local.remove(HOME)
}

/** Old addresses whose waiting saves belong to `baseUrl` now. */
export async function movesTo(baseUrl) {
  const { [HOME]: home } = await chrome.storage.local.get(HOME)
  return home?.baseUrl === baseUrl ? home.moves || [] : []
}
export async function movesDone() {
  const { [HOME]: home } = await chrome.storage.local.get(HOME)
  if (home?.moves?.length) await chrome.storage.local.set({ [HOME]: { ...home, moves: [] } })
}

/**
 * A Glassy the person could use without typing an address: Glassy Desktop on this computer, or
 * the one open in the current tab. { baseUrl, where: 'desktop'|'tab' } or null.
 */
export async function findGlassy(current) {
  const [desktop, tab] = await Promise.all([findDesktop(), glassyInTab(current)])
  if (desktop && desktop.baseUrl !== plain(current)) return { baseUrl: desktop.baseUrl, where: 'desktop' }
  return tab && tab !== desktop?.baseUrl ? { baseUrl: tab, where: 'tab' } : null
}

async function glassyInTab(current) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    // Only Glassy's own pages are asked (someone's shared note is titled "Name — GLASSY"); no other
    // site hears from Capture.
    if (!/^glassy\b/i.test(tab?.title || '') || !/^https?:/.test(tab.url || '')) return null
    const { origin, hostname } = new URL(tab.url)
    if (plain(origin) === plain(current) || WEBSITES.test(hostname)) return null
    const at = await checkGlassyAt(origin)
    return at.ok && at.manifest ? plain(origin) : null
  } catch { return null }
}
const WEBSITES = /^(www|docs|learn)\.glassy\.fyi$|^glassy\.fyi$/i
