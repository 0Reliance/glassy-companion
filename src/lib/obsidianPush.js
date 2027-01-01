/**
 * Obsidian Push — push captures from the browser extension directly to the
 * user's Obsidian vault via the Local REST API. The extension runs on the
 * user's host and can reach 127.0.0.1:27124 directly, so no server round-trip
 * is needed for this direction.
 *
 * Flow:
 *   1. User saves a capture via the extension popup (existing save flow)
 *   2. If Obsidian bridge is enabled AND user has "Push to Obsidian" checked
 *      → extension adds a new file through Obsidian's /vault/ endpoint directly
 *   3. Extension records the push metadata on the capture and sends it to
 *      Glassy server as part of the capture's `obsidian` field
 */

import { obsidianFetch } from './obsidianFetch.js'
import { getBridgeSettings } from './obsidianBridge.js'

/**
 * Push a capture (bookmark/note/highlight) to the Obsidian vault as a
 * markdown file. Never replaces a file that is there: a second page with the same title on the
 * same day is saved beside the first, as "Title-2027-01-01 (1).md".
 *
 * @param {Object} capture - The capture item to push
 * @param {string} capture.title - Note title
 * @param {string} capture.contentMarkdown - Markdown body
 * @param {string[]} [capture.tags] - Tags to add as frontmatter
 * @param {string} [capture.sourceUrl] - Source URL (for reference)
 * @param {string} [capture.capturedAt] - ISO timestamp of capture
 * @param {string} [targetPath] - Optional vault path (default: Glassy/Clips/)
 * @returns {Promise<{ok: boolean, path: string|null, error: string|null}>}
 */
export async function pushCaptureToVault(capture, targetPath = null) {
  const settings = await getBridgeSettings()
  if (!settings.enabled || !settings.url || !settings.token) {
    return { ok: false, path: null, error: 'Obsidian bridge not configured' }
  }
  // Phase C: use the user-configured clips path (default: Glassy/Clips/)
  // when the caller doesn't pass an explicit targetPath.
  const clipsFolder = targetPath || settings.clipsPath || 'Glassy/Clips/'

  // Build a safe filename from the title
  const safeName = sanitizeFilename(capture.title || 'untitled')
  const timestamp = new Date().toISOString().slice(0, 10)
  // Ensure clipsFolder ends with /
  const dir = clipsFolder.endsWith('/') ? clipsFolder : clipsFolder + '/'

  // Build the markdown content with YAML frontmatter
  const frontmatter = buildFrontmatter(capture)
  const markdown = `---\n${frontmatter}---\n\n# ${capture.title || 'Untitled'}\n\n${capture.contentMarkdown || capture.excerpt || ''}\n`

  try {
    return await createInVault(settings, `${dir}${safeName}-${timestamp}`, markdown)
  } catch (err) {
    return { ok: false, path: null, error: err.message }
  }
}

const MAX_NAMES = 100

/** The same capture, whenever it was saved. */
function sameCapture(a, b) {
  const timeless = (text) => String(text).replace(/^captured_at: .*$/m, '').trim()
  return timeless(a) === timeless(b)
}

/**
 * Put a new file in the vault under the first free name.
 *
 * The file is made with POST, not PUT. In every version of Local REST API, PUT replaces a file
 * and POST adds to the end of one, and only version 5.5 (October 2026) on honours
 * If-None-Match. So if a file turns up between the check and the write, nothing in it is lost.
 * Glassy's server does the same (server/utils/obsidianNewFile.js).
 */
async function createInVault(settings, path, markdown) {
  const base = settings.url.replace(/\/$/, '')
  for (let n = 0; n < MAX_NAMES; n++) {
    const vaultPath = n ? `${path} (${n}).md` : `${path}.md`
    const url = `${base}/vault/${vaultPath.split('/').map(encodeURIComponent).join('/')}`
    const current = await obsidianFetch(url, {
      token: settings.token,
      headers: { Accept: 'text/markdown' },
      timeoutMs: 15000,
    })
    if (current.ok) {
      // The same page saved twice needs no second file.
      if (sameCapture(current.body, markdown)) return { ok: true, path: vaultPath, error: null }
      continue
    }
    // Only a plain "not found" means the name is free. Anything else, and nothing is written.
    if (current.status !== 404) return failed(current)
    const made = await obsidianFetch(url, {
      token: settings.token,
      method: 'POST',
      body: markdown,
      headers: { 'Content-Type': 'text/markdown', 'If-None-Match': '*' },
      timeoutMs: 15000,
    })
    if (made.ok) return { ok: true, path: vaultPath, error: null }
    if (made.status !== 412) return failed(made)
  }
  return { ok: false, path: null, error: `Every name from "${path}.md" to "${path} (${MAX_NAMES - 1}).md" is taken` }
}

function failed({ status, body }) {
  return { ok: false, path: null, error: `HTTP ${status}: ${String(body).substring(0, 200)}` }
}

/**
 * Build YAML frontmatter from capture metadata.
 * @param {Object} capture
 * @returns {string}
 */
function buildFrontmatter(capture) {
  const fields = {
    source: 'glassy-companion',
    captured_at: capture.capturedAt || new Date().toISOString(),
  }
  // Values are quoted (JSON strings are valid YAML), so a page address or a tag with
  // ": " or "#" in it can't break the note's properties.
  if (capture.sourceUrl) fields.source_url = JSON.stringify(String(capture.sourceUrl))
  if (capture.tags && capture.tags.length > 0) {
    fields.tags = `[${capture.tags.map(t => JSON.stringify(String(t))).join(', ')}]`
  }

  let yaml = ''
  for (const [key, value] of Object.entries(fields)) {
    yaml += `${key}: ${value}\n`
  }
  return yaml
}

/**
 * Sanitize a string into a valid filename for Obsidian.
 * @param {string} name
 * @returns {string}
 */
function sanitizeFilename(name) {
  return String(name)
    .replace(/[<>:"/\\|?*#%^[\]]/g, '') // Remove invalid filename chars, and # % ^ [ ] that break the vault path or Obsidian links
    .replace(/\s+/g, '-')         // Spaces to hyphens
    .replace(/-+/g, '-')           // Collapse multiple hyphens
    .replace(/^-|-$/g, '')         // Trim leading/trailing hyphens
    .substring(0, 80)             // Limit length
    || 'untitled'
}

/**
 * Check if push-to-Obsidian is available (bridge enabled + configured).
 * @returns {Promise<boolean>}
 */
export async function isPushAvailable() {
  const settings = await getBridgeSettings()
  // Phase C: respect the autoPushToVault toggle — the user may have the bridge
  // enabled (for browsing/daily-notes) but not want captures auto-pushed.
  return settings.enabled && !!settings.url && !!settings.token && settings.autoPushToVault !== false
}