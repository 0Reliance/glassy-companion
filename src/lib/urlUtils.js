/**
 * Shared URL utilities for Glassy Capture.
 */

/** Extract hostname from URL safely. */
export function getHostname(url) {
  try {
    return new URL(url).hostname
  } catch {
    return 'this page'
  }
}

/** Compare two URLs ignoring hash fragments. */
export function sameDocumentUrl(left, right) {
  try {
    const l = new URL(left)
    const r = new URL(right)
    l.hash = ''
    r.hash = ''
    return l.href === r.href
  } catch {
    return left === right
  }
}

// Hosts/IP ranges the server rejects for SSRF protection (urlValidator.js).
// We mirror them here so the popup can warn the user *before* a save attempt
// instead of surfacing an opaque "Invalid URL" error from the server.
const BLOCKED_HOSTS = new Set([
  'localhost', '127.0.0.1', '0.0.0.0', '[::1]', '::1',
  'metadata.google.internal', 'metadata.internal',
])
const BLOCKED_IP_RANGES = [
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^127\./,
  /^0\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^198\.18\./,
]

/**
 * True when a URL cannot be saved to Glassy — non-http(s) schemes (chrome://,
 * about:, file:) and private/loopback hosts blocked by the server's SSRF guard.
 * @param {string} url
 */
export function isUnsavableUrl(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return true
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return true
  const host = parsed.hostname.toLowerCase()
  if (BLOCKED_HOSTS.has(host)) return true
  if (host.startsWith('::ffff:')) return true
  if (/^\d+$/.test(host)) return true // decimal IP notation
  return BLOCKED_IP_RANGES.some(re => re.test(host))
}

/**
 * The one check for a Glassy server address, used when it is set and before every
 * request: HTTPS to any host, or plain HTTP only to this computer, a private network
 * address (10.x, 172.16–31.x, 192.168.x) or Tailscale (*.ts.net).
 *
 * It reads the parsed host. The regexes it replaces (2.21.6 and before, copied in
 * auth.js and api.js) tested the raw text, and the private-network one had no end, so
 * `http://10.0.0.1.example.com` passed and the sign-in token could go in the clear to a
 * public host.
 *
 * @param {string} url
 * @returns {boolean}
 */
export function isAllowedServerUrl(url) {
  let u
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.username || u.password) return false
  if (u.protocol === 'https:') return true
  if (u.protocol !== 'http:') return false
  const host = u.hostname.toLowerCase()
  if (host === 'localhost' || host === '[::1]' || host === '::1') return true
  const ip = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])]
    if (ip.slice(1).some(n => Number(n) > 255)) return false
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
  }
  return /^([a-z0-9-]+\.)+ts\.net$/.test(host)
}

export const SERVER_URL_RULE = 'Server URL must use HTTPS, or be a local/Tailscale address (http://localhost, LAN IP, or *.ts.net).'
