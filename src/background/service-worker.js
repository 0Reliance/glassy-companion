/**
 * Glassy Capture — Service Worker (Manifest V3)
 */

import { getToken, verifyToken, clearAuth, setActiveAccountId, getActiveAccountId, getCachedUser, renewSessionIfDue, getApiContext, setBaseUrl } from '../lib/auth.js'
import { saveBookmark, saveNote, saveDocument, searchBookmarks, checkUrl, saveCapture, createHighlight, deleteBookmark } from '../lib/api.js'
import { glassyName, isThisComputer } from '../lib/connection.js'
import { movesDone, movesTo, reachHome } from '../lib/home.js'
import { CONNECT_ALARM, cancelConnect, currentConnection, getConnectState, resumeConnect, startConnect, turnOffConnection, whenConnected } from '../lib/connect.js'
import { enqueue, getQueue, applyFlushOutcomes, clearQueue, trimQueueTo, isDue, rehomeQueue } from '../lib/offlineQueue.js'
import { getSettings, invalidateAccountScopedCaches } from '../lib/cache.js'
import { planBackgroundSaveFailure, planQueueFailure } from './savePolicy.js'
import { assemblePremiumMarkdown } from '../lib/premiumMarkdown.js'
import { getHostname } from '../lib/urlUtils.js'
import {
  CTX_SAVE_PAGE,
  CTX_SAVE_LINK,
  CTX_SAVE_SELECTION,
  CTX_SAVE_HIGHLIGHT,
  CTX_QUICK_NOTE,
  ALARM_OFFLINE_SYNC,
  STORAGE_KEYS,
} from '../lib/constants.js'
import { buildCaptureItem } from '../lib/capturePipeline.js'
import { startBridge as startObsidianBridge, stopBridge as stopObsidianBridge } from '../lib/obsidianBridge.js'
import { pushCaptureToVault, isPushAvailable } from '../lib/obsidianPush.js'

/**
 * Queue a save, recording the Glassy and the account it was made for, so the flush sends
 * it there even if the person switches account or server before it goes.
 */
async function queueSave(type, payload) {
  let context = {}
  try {
    const { baseUrl, activeAccountId } = await getApiContext()
    context = { baseUrl: normalizeBaseUrl(baseUrl), accountId: activeAccountId || null }
  } catch { /* queue without a context: the flush then uses whatever is current */ }
  const item = await enqueue(type, payload, context)
  await ensureOfflineSyncAlarm().catch(() => {})
  return item
}

function normalizeBaseUrl(url) {
  return String(url || '').replace(/\/+$/, '')
}

// ── Storage Quota Monitoring alarm name ────────────────────────────────────
// Defined here (not at the bottom of the file) so the alarm listener can
// reference it without depending on hoisting or evaluation order.
const STORAGE_QUOTA_ALARM = 'glassy_storage_quota_check'
// Keeps a sign-in fresh so capture, the offline queue and the Obsidian bridge
// don't stop when the 7-day sign-in runs out. renewSessionIfDue() is a no-op
// until fewer than ~6 days remain, so most ticks do nothing.
const SESSION_RENEW_ALARM = 'glassy_session_renew'

async function ensureSessionRenewAlarm() {
  const existing = await chrome.alarms.get(SESSION_RENEW_ALARM)
  if (!existing) await chrome.alarms.create(SESSION_RENEW_ALARM, { delayInMinutes: 1, periodInMinutes: 360 })
}

function keepSessionFresh() {
  ensureSessionRenewAlarm().catch(() => {})
  renewSessionIfDue().catch(() => {})
}

// ── Content Script Injection Fallback ─────────────────────────────────────────

/**
 * Protocols where chrome.scripting.executeScript is forbidden. Attempting
 * injection on these throws and should be skipped entirely.
 */
const RESTRICTED_PROTOCOLS = new Set(['chrome:', 'chrome-extension:', 'about:', 'data:', 'javascript:', 'edge:', 'moz-extension:'])

/**
 * Resolve the content-script file paths to inject. These MUST come from the
 * runtime manifest, not a hardcoded source path: the Vite/CRX build rewrites
 * `src/content/extractor.js` into a hashed loader (e.g.
 * `assets/extractor.js-loader-<hash>.js`) whose name changes every build.
 * Reading the manifest keeps this correct in both dev and production.
 *
 * @returns {string[]}
 */
function getContentScriptFiles() {
  try {
    const manifest = chrome.runtime.getManifest()
    const js = manifest?.content_scripts?.[0]?.js
    if (Array.isArray(js) && js.length) return js
  } catch {}
  // Fallback to the source path (dev / unbuilt).
  return ['src/content/extractor.js']
}

/**
 * Ensure the content script is running in the given tab.
 *
 * In MV3, the static content_scripts declaration only injects on page load.
 * After an extension update (or if the tab predates installation) the content
 * script is gone — all sendMessage calls throw "Could not establish connection."
 *
 * This helper detects that situation and uses chrome.scripting.executeScript
 * to inject the content script on demand. It returns true when the content
 * script is (or is now) present, false when injection is not possible
 * (restricted page).
 *
 * The content script guards against double-registration, so a redundant
 * injection (lost race against the static loader) is harmless.
 *
 * @param {number} tabId
 * @param {string} [tabUrl]
 * @returns {Promise<boolean>}
 */
async function ensureContentScript(tabId, tabUrl) {
  if (!tabId) return false

  // Check for restricted protocol — injection will always fail on these.
  if (tabUrl) {
    try {
      const proto = new URL(tabUrl).protocol
      if (RESTRICTED_PROTOCOLS.has(proto)) return false
    } catch { return false }
  }

  // Fast-path: lightweight liveness probe (does NOT serialize the DOM).
  try {
    const pong = await chrome.tabs.sendMessage(tabId, { type: 'PING' })
    if (pong?.ok) return true // already present
  } catch {
    // Content script absent — inject it below.
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: false },
      files: getContentScriptFiles(),
    })
    // Brief settle time for the script to register its message listener.
    await new Promise(r => setTimeout(r, 150))
    return true
  } catch {
    // Injection failed (PDF, WebStore page, sandboxed iframe, etc.)
    return false
  }
}

// ── Capture processing ───────────────────────────────────────────────────────
/** Build the capture, then save it (online) or queue it (offline or a recoverable failure). */
async function processCaptureInServiceWorker(payload, tab) {
  const token = await getToken()
  if (!token) return { ok: false, error: 'Not logged in' }

  const captureItem = await buildCaptureItem({
    item: payload,
    tabId: tab?.id,
    tabUrl: tab?.url,
  })

  // Save (online) or queue (offline)
  if (!navigator.onLine) {
    try {
      const queued = await queueSave('capture', captureItem)
      return { ok: true, queued: true, itemId: queued.id }
    } catch (err) {
      return { ok: false, error: err.message, code: err.code }
    }
  }

  try {
    const result = await saveCapture(captureItem)

    // Push to Obsidian if the bridge is enabled and the capture has content
    const pushAvailable = await isPushAvailable()
    if (pushAvailable && (captureItem.contentMarkdown || captureItem.excerpt)) {
      try {
        const pushResult = await pushCaptureToVault({
          title: captureItem.title,
          contentMarkdown: captureItem.contentMarkdown || captureItem.excerpt,
          tags: captureItem.visibleTags || [],
          sourceUrl: captureItem.sourceUrl,
          capturedAt: captureItem.capturedAt || new Date().toISOString(),
        })
        if (pushResult.ok) {
          console.log('[Obsidian Push] Capture pushed to vault:', pushResult.path)
        } else if (pushResult.error) {
          console.warn('[Obsidian Push] Failed:', pushResult.error)
        }
      } catch (pushErr) {
        // Push failure should never block the main save
        console.warn('[Obsidian Push] Error:', pushErr.message)
      }
    }

    return { ok: true, data: result, duplicate: !!result?.duplicate }
  } catch (err) {
    const plan = planBackgroundSaveFailure(err)
    if (plan.queue) {
      try {
        const queued = await queueSave('capture', captureItem)
        return { ok: true, queued: true, itemId: queued.id, reason: plan.kind }
      } catch (queueErr) {
        return { ok: false, error: queueErr.message, code: queueErr.code }
      }
    }
    return { ok: false, error: err.message, status: err.status, kind: plan.kind, body: err.body }
  }
}

// ── Install / startup ─────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenus()
  syncOfflineAlarm().catch(() => {})
  keepSessionFresh()
  // Start the Obsidian bridge if it's enabled — the service worker just woke up
  startObsidianBridge().catch(() => {})
})

chrome.runtime.onStartup.addListener(() => {
  registerContextMenus()
  syncOfflineAlarm().catch(() => {})
  keepSessionFresh()
  // Reconnect the Obsidian bridge on browser startup
  startObsidianBridge().catch(() => {})
})

syncOfflineAlarm().catch(() => {})
keepSessionFresh()
// Best-effort bridge connect on SW wake
startObsidianBridge().catch(() => {})

// The queue's 1-minute alarm exists only while something is queued. Until 2.21.8 it ran
// forever, waking the worker every minute (and with it session renewal and the bridge
// check) even with nothing to send.
async function ensureOfflineSyncAlarm() {
  const existingAlarm = await chrome.alarms.get(ALARM_OFFLINE_SYNC)
  if (!existingAlarm) {
    await chrome.alarms.create(ALARM_OFFLINE_SYNC, { periodInMinutes: 1 })
  }
}

/** Start the queue alarm if saves are waiting, stop it if none are. */
async function syncOfflineAlarm() {
  const queue = await getQueue()
  if (queue.length > 0) await ensureOfflineSyncAlarm()
  else await chrome.alarms.clear(ALARM_OFFLINE_SYNC)
}

function registerContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CTX_SAVE_PAGE,
      title: 'Save page to Glassy',
      contexts: ['page', 'frame'],
    })

    chrome.contextMenus.create({
      id: CTX_SAVE_LINK,
      title: 'Save link to Glassy',
      contexts: ['link'],
    })

    chrome.contextMenus.create({
      id: CTX_SAVE_SELECTION,
      title: 'Save selection to Glassy',
      contexts: ['selection'],
    })

    chrome.contextMenus.create({
      id: CTX_SAVE_HIGHLIGHT,
      title: 'Highlight selection in Glassy',
      contexts: ['selection'],
    })

    chrome.contextMenus.create({
      id: CTX_QUICK_NOTE,
      title: 'New Glassy Note',
      contexts: ['page', 'frame'],
    })

    // Side panel — Chrome only (API not available in Firefox).
    if (typeof chrome.sidePanel !== 'undefined') {
      chrome.contextMenus.create({
        id: 'glassy_open_sidepanel',
        title: 'Open Glassy Side Panel',
        contexts: ['page', 'frame'],
      })
    }
  })
}

// ── Context menu handler ──────────────────────────────────────────────────────

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  switch (info.menuItemId) {
    case CTX_SAVE_PAGE:
      await backgroundSave('quick', { url: tab.url }, tab)
      break

    case CTX_SAVE_LINK:
      if (info.linkUrl) {
        await backgroundSave('quick', { url: info.linkUrl, title: info.linkText || info.linkUrl }, tab)
      }
      break

    case CTX_SAVE_SELECTION: {
      const selectedText = info.selectionText?.trim()
      if (!selectedText) break

      let markdown = selectedText
      try {
        const res = await chrome.tabs.sendMessage(tab.id, { type: 'GET_SELECTION_MARKDOWN' })
        if (res?.markdown) markdown = res.markdown
      } catch {}

      await backgroundSave('selection', {
        contentMarkdown: markdown,
        title: `Note from ${getHostname(tab?.url)}`,
      }, tab)
      break
    }

    case CTX_SAVE_HIGHLIGHT: {
      if (!info.selectionText?.trim()) break
      await saveHighlightFromContext(tab)
      break
    }

    case CTX_QUICK_NOTE:
      await chrome.action.openPopup?.().catch(() => {})
      await chrome.storage.session.set({ glassy_open_view: 'note' })
      break

    case 'glassy_open_sidepanel':
      if (typeof chrome.sidePanel !== 'undefined') {
        try {
          await chrome.sidePanel.open({ windowId: tab.windowId })
          await chrome.storage.session.set({ glassy_sidepanel_open: true })
        } catch {
          await chrome.action.openPopup?.().catch(() => {})
        }
      }
      break
  }
})

// ── Keyboard command handler ──────────────────────────────────────────────────

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'quick-save') {
    await backgroundSave('quick', { url: tab.url }, tab)
  }
  if (command === 'quick-note') {
    await chrome.storage.session.set({ glassy_open_view: 'note' })
    await chrome.action.openPopup?.().catch(() => {})
  }
  if (command === 'toggle-side-panel') {
    // Toggle the side panel open. There is no programmatic "close" API for
    // side panels in Chrome, so we only open it — the user closes it via the
    // browser UI. We track open state to avoid redundant opens.
    const windowId = tab?.windowId
    if (!windowId) return
    try {
      const { glassy_sidepanel_open } = await chrome.storage.session.get('glassy_sidepanel_open')
      if (!glassy_sidepanel_open) {
        await chrome.sidePanel.setOptions({ enabled: true, path: 'src/sidepanel/index.html' })
        await chrome.sidePanel.open({ windowId })
        await chrome.storage.session.set({ glassy_sidepanel_open: true })
      }
    } catch {
      // sidePanel API may not be available (Firefox, older Chrome)
      await chrome.action.openPopup?.().catch(() => {})
    }
  }
})

// ── Background save ───────────────────────────────────────────────────────────

async function backgroundSave(mode, payload, tab) {
  const token = await getToken()
  if (!token) {
    showNotification('Not logged in', 'Open the Glassy Capture popup to log in.', 'error')
    return
  }

  const sourceUrl = payload.sourceUrl || payload.url || tab?.url

  const captureItem = {
    sourceUrl,
    title: payload.title || tab?.title || 'Untitled',
    captureMode: mode,
    status: 'inbox',
    capturedAt: new Date().toISOString(),
    ...payload
  }

  const result = await processCaptureInServiceWorker(captureItem, tab)

  if (!result?.ok) {
    const err = result
    const failurePlan = planBackgroundSaveFailure(err)
    if (failurePlan.queue) {
      try {
        await queueSave('capture', captureItem)
        const queuedReason = failurePlan.kind === 'auth'
          ? 'Sign in again to sync your queued saves.'
          : 'Save will retry automatically.'
        showNotification('Glassy — Queued', queuedReason, 'info')
      } catch (queueErr) {
        const message = queueErr?.code === 'QUEUE_FULL'
          ? 'Offline queue is full — reconnect to sync.'
          : 'Could not queue this item.'
        showNotification('Glassy — Queue Full', message, 'error')
      }
      return
    }

    switch (failurePlan.kind) {
      case 'duplicate':
        showNotification('Glassy — Already saved', captureItem.title, 'info')
        break
      case 'entitlement':
        showNotification('Glassy — Not saved', 'Your account can’t save bookmarks on this Glassy. Open Glassy to see why.', 'error')
        break
      case 'gone':
        showNotification('Glassy — Account unavailable', 'This account is no longer active.', 'error')
        break
      default:
        showNotification('Glassy — Save failed', err?.message || 'Try again from the popup.', 'error')
    }
    return
  }

  if (result?.duplicate) {
    showNotification('Glassy — Already saved', captureItem.title, 'info')
  } else if (result?.queued) {
    showNotification('Glassy — Queued', 'You\'re offline or the server is busy. Save will retry.', 'info')
  } else {
    const label = await getActiveAccountLabel()
    showNotification(
      label ? `Glassy — Saved to ${label} ✓` : 'Glassy — Saved ✓',
      captureItem.title,
      'success',
    )
    if (!result?.duplicate) await updateBadge(1)
  }
}

// ── Offline queue flush ───────────────────────────────────────────────────────

let _queueFlushing = false

// Highlight context-menu helper.
//
// Highlights are a child resource of a bookmark (POST
// /api/ext/bookmarks/:id/highlights). To save a highlight from a context-menu
// click we need to ensure the page exists as a capture first, then attach the
// selected text to it. We piggy-back on saveCapture which is idempotent for
// the same canonical URL — on duplicate it returns `{ duplicate, id }` so we
// can still attach the highlight without creating a second bookmark.
async function saveHighlightFromContext(tab) {
  if (!tab?.id) return

  const token = await getToken()
  if (!token) {
    showNotification('Not logged in', 'Open the Glassy Capture popup to log in.', 'error')
    return
  }

  let highlight = null
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'CAPTURE_HIGHLIGHT' })
    highlight = res?.highlight
  } catch {}
  if (!highlight?.text) return

  // Step 1: ensure a capture exists for this page.
  let captureId = null
  const captureItem = {
    sourceUrl: tab.url,
    title: tab.title || 'Untitled',
    captureMode: 'highlight',
    status: 'inbox',
    capturedAt: new Date().toISOString(),
    contentType: 'bookmark',
  }
  const result = await processCaptureInServiceWorker(captureItem, tab)
  if (result?.ok) {
    captureId = result.data?.id
  } else if (result?.status === 409 && result?.body?.id) {
    captureId = result.body.id
  }

  if (!captureId) {
    showNotification('Glassy — Highlight failed', result?.error || 'Could not save the page.', 'error')
    return
  }

  try {
    await createHighlight(captureId, {
      text: highlight.text, note: '', color: 'yellow'
    })
    showNotification('Glassy — Highlighted ✓', highlight.text.slice(0, 80), 'success')
  } catch (err) {
    showNotification('Glassy — Highlight failed', err?.message || 'Could not save highlight.', 'error')
  }
}

// Connected with Allow. The popup has usually closed by now, so say so, and send what waited.
whenConnected(async ({ baseUrl }) => {
  const { user } = await verifyToken()
  showNotification('Glassy Capture is connected', `Saves from this browser go to ${glassyName(baseUrl)}${user?.email ? `, as ${user.email}` : ''}.`, 'success')
  await flushQueue({ skipWait: true }).catch(() => {})
})

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name === CONNECT_ALARM) {
    await resumeConnect()
    return
  }
  if (alarm.name === SESSION_RENEW_ALARM) {
    await renewSessionIfDue().catch(() => {})
    return
  }
  if (alarm.name === STORAGE_QUOTA_ALARM) {
    // S2.8: Storage quota monitoring (6h cadence)
    await checkStorageQuota()
    return
  }
  // Obsidian bridge, every 30s: reconnect if Chrome stopped the worker (and with it the
  // connection). startBridge() leaves a live connection alone.
  if (alarm.name === 'glassy_obsidian_bridge_reconnect') {
    await startObsidianBridge().catch(() => {})
    return
  }
  if (alarm.name !== ALARM_OFFLINE_SYNC) return
  await flushQueue()
})

/**
 * Send waiting saves. `skipWait` skips each save's wait: used when Glassy has just answered,
 * so "they'll send when it answers" is true at once instead of up to an hour later.
 */
async function flushQueue({ skipWait = false } = {}) {
  if (!navigator.onLine || _queueFlushing) return
  _queueFlushing = true

  try {
    let queue = await getQueue()
    if (queue.length === 0) {
      await chrome.alarms.clear(ALARM_OFFLINE_SYNC).catch(() => {})
      return
    }
    const token = await getToken()
    if (!token) return
    // Glassy Desktop may have moved since these were saved: find it before choosing which
    // saves are its own.
    await reachHome((await getApiContext()).baseUrl, token)
    if (await bringSavesHome()) queue = await getQueue()

    let currentBaseUrl = null
    try { currentBaseUrl = normalizeBaseUrl((await getApiContext()).baseUrl) } catch { /* keep null */ }
    const now = Date.now()

    const toRemove = new Set()
    const toIncrement = new Set()
    const dropped = [] // saves Glassy refused for good: told to the person, never silent
    // 'pause' (auth failure) halts the entire flush: remaining items stay
    // queued untouched and sync after the user re-authenticates. Nothing is dropped on pause.
    let flushPaused = false

    // A save that fails for a reason that can pass (Glassy down, network, busy) is never
    // dropped (until 2.21.7 it was, after five tries: about five minutes of downtime).
    // It waits longer after each failure (offlineQueue.retryDelayMs). The first such
    // failure also ends this pass: when one save can't reach Glassy the rest won't
    // either, so a Glassy that is down gets one request a tick, not one per queued save.
    // A Glassy on this computer is tried every tick: asking costs nothing, and the person
    // expects saves to land soon after they open it.
    const anyTime = skipWait || isThisComputer(currentBaseUrl)
    const pending = queue.filter(item => (anyTime || isDue(item, now)) && sameServer(item, currentBaseUrl))
    for (const item of pending) {
      const opts = 'accountId' in item ? { accountId: item.accountId } : {}
      try {
        if (item.type === 'capture') await saveCapture(item.payload, opts)
        else if (item.type === 'bookmark') await saveBookmark(item.payload, opts)
        else if (item.type === 'page' || item.type === 'document') await saveDocument(item.payload, opts)
        else await saveNote(item.payload, opts)
        toRemove.add(item.id)
      } catch (err) {
        const failurePlan = planQueueFailure(err)
        if (failurePlan.action === 'pause') {
          flushPaused = true
          break // keep this item AND all following items queued
        }
        if (failurePlan.action === 'retry') {
          // Only this save waits longer. The rest are untouched and get their turn on
          // the next ticks, so one save that keeps failing can't hold the others back.
          toIncrement.add(item.id)
          break
        }
        toRemove.add(item.id)
        if (failurePlan.kind !== 'duplicate') dropped.push({ item, kind: failurePlan.kind, err })
      }
    }
    if (flushPaused) {
      console.warn('[Glassy] Offline queue flush paused — re-authenticate to sync queued saves')
    }

    // Apply every removal/attempt-bump in a single read-modify-write instead of
    // one storage write per item (was O(n^2) across the queue). Items enqueued
    // concurrently during this flush window are preserved (see applyFlushOutcomes).
    // A rare SW kill mid-flush just replays this cycle next alarm. Each queued save
    // carries its own Idempotency-Key (lib/api.js stampSaveKey), so a server that has
    // already stored it (glassy ≥ 2.65.29) answers the re-send with the first answer
    // instead of storing it again. Older servers only dedupe bookmarks and captures
    // by URL; a re-sent note or document can still land twice there.
    await applyFlushOutcomes({ remove: toRemove, increment: toIncrement, now })
    if (toRemove.size > 0) await syncOfflineAlarm().catch(() => {})
    if (dropped.length) notifyDroppedSaves(dropped)
  } finally {
    _queueFlushing = false
  }
}

/**
 * A queued save goes only to the Glassy it was made for. Saves queued for another
 * server stay queued (they send when the person signs back in there). Saves from before
 * 2.21.7 carry no server and go to the current one, as they always did.
 */
function sameServer(item, currentBaseUrl) {
  if (!item?.baseUrl || !currentBaseUrl) return true
  return normalizeBaseUrl(item.baseUrl) === currentBaseUrl
}

/** Saves made while Glassy Desktop was at another address belong to its address now. */
async function bringSavesHome() {
  const { baseUrl } = await getApiContext()
  const from = await movesTo(baseUrl)
  if (!from.length) return false
  await rehomeQueue(from, baseUrl)
  await movesDone()
  return true
}

/** Tell the person about queued saves their Glassy refused for good. */
function notifyDroppedSaves(dropped) {
  const first = dropped[0]
  const what = dropped.length === 1
    ? `“${first.item.payload?.title || first.item.payload?.sourceUrl || first.item.payload?.url || 'A save'}”`
    : `${dropped.length} saves`
  const sameReason = dropped.every(d => d.kind === first.kind)
  let why
  switch (sameReason ? first.kind : 'mixed') {
    case 'entitlement': why = 'your account can’t save this on this Glassy.'; break
    case 'gone': why = 'that account is no longer active.'; break
    case 'mixed': why = 'your Glassy refused them.'; break
    default: why = `your Glassy refused it${first.err?.status ? ` (error ${first.err.status})` : ''}.`
  }
  showNotification('Glassy — Queued save not kept', `${what} waited offline and wasn’t saved: ${why}`, 'error')
}

// ── Message handler ──────────────────────────────────────────────────────────

// What a page's content script may ask for. Everything else (saving, searching the
// library, deleting, signing out) only answers the extension's own popup and side panel,
// so a page whose renderer is compromised can't use the content script to reach it.
const CONTENT_SCRIPT_MESSAGES = new Set(['CAPTURE_REGION', 'CAPTURE_SCREENSHOT_INTERNAL', 'CONTENT_SCRIPT_ERROR'])

function isTrustedSender(message, sender) {
  if (!sender || sender.id !== chrome.runtime.id) return false
  // The extension's own pages (popup, side panel, or one opened in a tab) have an
  // extension address; a content script has the page's.
  const ownPage = typeof sender.url === 'string' && !!globalThis.location?.origin && sender.url.startsWith(`${globalThis.location.origin}/`)
  if (sender.tab && !ownPage) return CONTENT_SCRIPT_MESSAGES.has(message?.type)
  return true
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!isTrustedSender(message, sender)) {
    sendResponse({ ok: false, error: 'Not allowed' })
    return false
  }
  handleMessage(message).then(sendResponse).catch(err => {
    sendResponse({ ok: false, error: err.message })
  })
  return true
})

async function handleMessage(message) {
  switch (message.type) {
    case 'SAVE_CAPTURE': {
      const item = message.payload
      if (!item.contentMarkdown && item.captureMode !== 'selection') {
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
          if (tab?.id) {
            await ensureContentScript(tab.id, tab.url)
            const res = await chrome.tabs.sendMessage(tab.id, { type: 'GET_STRUCTURED_CONTENT' })
             // Only use the extracted content if it is substantive. An empty
             // string from the quality gate (SPA / low-content page) means we
             // should route this as a plain bookmark rather than save a junk note.
             if (res?.markdown && res.markdown.trim().length > 50) {
               item.contentMarkdown = res.markdown
             }
          }
        } catch {}
      }
      item.contentMarkdown = assemblePremiumMarkdown(item)
      return saveCaptureFromPopup(item)
    }

    case 'SAVE_BOOKMARK':
      return saveBookmarkFromPopup(message.payload)

    case 'SAVE_ALL_TABS':
      return saveAllTabsFromPopup()

    case 'SEARCH_BOOKMARKS':
      return searchBookmarksFromPopup(message.query)

    case 'SAVE_NOTE':
      return saveNoteFromPopup(message.payload)

    case 'GET_ACTIVE_TAB_META':
      return getActiveTabMeta()

    case 'CHECK_AUTH':
      return checkAuth()

    case 'CONNECT_START':
      return { ok: true, state: await startConnect() }

    case 'CONNECT_STATUS':
      return { ok: true, state: await getConnectState() }

    case 'CONNECT_CANCEL':
      await cancelConnect()
      return { ok: true }

    case 'LOGOUT': {
      const connection = await currentConnection().catch(() => null)
      if (connection) turnOffConnection(connection.baseUrl, connection.token)
      await cancelConnect().catch(() => {})
      await clearAuth()
      await clearQueue()
      // What the signed-in person left on this browser goes too: the account's
      // collections and tags, unsent drafts, a screenshot or clip waiting for the popup.
      // The server address, settings and the Obsidian connection stay: they belong to
      // this browser, not to the account.
      await invalidateAccountScopedCaches().catch(() => {})
      await chrome.storage.local.remove([
        'glassy_note_draft', 'glassy_bookmark_draft', 'glassy_pending_screenshot',
        'glassy_pending_element', 'glassy_tag_frequencies', STORAGE_KEYS.home,
      ]).catch(() => {})
      await syncOfflineAlarm().catch(() => {})
      await chrome.storage.session.remove('glassy_badge_count')
      await chrome.action.setBadgeText({ text: '' })
      // Drop saved-URL checkmark cache so a re-login on a different account
      // doesn't show the previous user's saved-state on tab badges.
      savedUrlCache.clear()
      // Stop the Obsidian bridge SSE — it was authenticated with the now-cleared
      // JWT and would fail silently on reconnect. The user can re-enable it
      // after logging back in.
      await stopObsidianBridge().catch(() => {})
      return { ok: true }
    }

    case 'SWITCH_SERVER': {
      // Ends the sign-in at the old address (auth.js setBaseUrl) and drops what belonged to
      // that account. Unlike LOGOUT, waiting saves and drafts stay.
      const before = normalizeBaseUrl((await getApiContext()).baseUrl)
      const connection = await currentConnection().catch(() => null)
      await cancelConnect().catch(() => {})
      await setBaseUrl(message.url)
      if (before === normalizeBaseUrl(message.url)) return { ok: true, changed: false }
      if (connection) turnOffConnection(connection.baseUrl, connection.token)
      await invalidateAccountScopedCaches().catch(() => {})
      await chrome.storage.local.remove('glassy_tag_frequencies').catch(() => {})
      await chrome.storage.session.remove('glassy_badge_count')
      await chrome.action.setBadgeText({ text: '' })
      savedUrlCache.clear()
      await stopObsidianBridge().catch(() => {})
      return { ok: true, changed: true }
    }

    case 'SET_ACTIVE_ACCOUNT': {
      const accountId = message.accountId || null
      await setActiveAccountId(accountId)
      // Collections, tags, and saved-URL state are all account-scoped — drop
      // them so the next read reflects the newly selected account.
      await invalidateAccountScopedCaches().catch(() => {})
      savedUrlCache.clear()
      return { ok: true, accountId }
    }

    case 'GET_QUEUE_LENGTH': {
      await bringSavesHome().catch(() => {})
      const q = await getQueue()
      const here = normalizeBaseUrl((await getApiContext()).baseUrl)
      const elsewhere = q.filter(item => !sameServer(item, here))
      return {
        ok: true,
        count: q.length,
        elsewhere: elsewhere.length,
        elsewhereUrl: elsewhere[0]?.baseUrl || null,
      }
    }

    case 'CAPTURE_HIGHLIGHT': {
       const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
       if (!tab?.id) return { ok: false, error: 'No active tab' }
       return chrome.tabs.sendMessage(tab.id, { type: 'CAPTURE_HIGHLIGHT' })
    }

    // Relay: popup → service worker → content script → activate element picker.
    case 'ACTIVATE_ELEMENT_PICKER': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id) return { ok: false, error: 'No active tab' }
      return chrome.tabs.sendMessage(tab.id, { type: 'ACTIVATE_ELEMENT_PICKER' })
    }

    // Relay: popup → service worker → content script → deactivate picker.
    case 'DEACTIVATE_ELEMENT_PICKER': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id) return { ok: false }
      return chrome.tabs.sendMessage(tab.id, { type: 'DEACTIVATE_ELEMENT_PICKER' })
    }

    // Screenshot: service worker captures the visible tab.
    case 'CAPTURE_SCREENSHOT_INTERNAL': {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        if (!tab?.id) throw new Error('No active tab')
        const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' })
        return { dataUrl }
      } catch (err) {
        return { error: err.message }
      }
    }

    // Region screenshot: content script sends the viewport rect → the worker captures and crops.
    case 'CAPTURE_REGION': {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        if (!tab?.id) throw new Error('No active tab')
        const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' })

        // captureVisibleTab returns an image scaled by the page's devicePixelRatio,
        // so the CSS-pixel rect from the content script is scaled to match.
        let croppedDataUrl = null
        if (!croppedDataUrl && message.rect) {
          try {
            croppedDataUrl = await cropInWorker(dataUrl, message.rect, message.dpr || 1)
          } catch {
            // Could not crop — fall back to the uncropped viewport image.
          }
        }

        const result = {
          dataUrl: croppedDataUrl || dataUrl,
          url: tab.url,
          title: tab.title || 'Region Screenshot',
          capturedAt: new Date().toISOString(),
          mode: croppedDataUrl ? 'region' : 'viewport',
          rect: message.rect,
        }
        await chrome.storage.local.set({ glassy_pending_screenshot: result })
        return { ok: true, cropped: !!croppedDataUrl }
      } catch (err) {
        return { ok: false, error: err.message }
      }
    }

    // Relay: popup → service worker → content script → activate region picker.
    case 'ACTIVATE_REGION_PICKER': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id) return { ok: false, error: 'No active tab' }
      return chrome.tabs.sendMessage(tab.id, { type: 'ACTIVATE_REGION_PICKER' })
    }

    // Relay: popup → service worker → content script → deactivate region picker.
    case 'DEACTIVATE_REGION_PICKER': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id) return { ok: false }
      return chrome.tabs.sendMessage(tab.id, { type: 'DEACTIVATE_REGION_PICKER' })
    }

    case 'CHECK_DUPLICATE_URL': {
      try {
        const result = await checkUrl(message.url)
        // Server returns { exists: true/false, id?: string }
        return { ok: true, saved: !!result?.exists, id: result?.id }
      } catch {
        return { ok: false, saved: false }
      }
    }

    case 'DELETE_CAPTURE': {
      if (!message.id) return { ok: false, error: 'Missing capture ID' }
      try {
        await deleteBookmark(message.id)
        return { ok: true }
      } catch (err) {
        return { ok: false, error: err.message }
      }
    }

    // Telemetry sink: content scripts relay handler failures here so they are
    // observable instead of vanishing silently in the page context.
    case 'CONTENT_SCRIPT_ERROR': {
      const p = message.payload || {}
      console.warn(
        `[Glassy] content-script error (${p.context || 'unknown'}) on ${p.url || 'unknown'}: ${p.message || 'no detail'}`
      )
      return { ok: true }
    }

    default:
      return { ok: false, error: 'Unknown message type' }
  }
}

/**
 * Popup-originated saves with offline-queue parity.
 *
 * Previously only background saves (context menu / keyboard shortcut) were
 * queued when the failure policy said the save was recoverable; a popup save
 * during a network drop or 5xx simply errored and the capture was lost. Now
 * every popup save path queues through the same planBackgroundSaveFailure
 * policy, and the popup shows a "Queued for sync" state (see SaveToast).
 */
async function popupSaveWithQueue(saveFn, payload, queueType) {
  try {
    const result = await saveFn(payload)
    if (!result?.duplicate) await updateBadge(1)
    return { ok: true, data: result }
  } catch (err) {
    const plan = planBackgroundSaveFailure(err)
    if (plan.queue) {
      try {
        await queueSave(queueType, payload)
        return { ok: true, queued: true, reason: plan.kind }
      } catch (queueErr) {
        return { ok: false, error: queueErr.message, code: queueErr.code }
      }
    }
    return { ok: false, error: err.message, status: err.status, kind: plan.kind, body: err.body }
  }
}

async function saveCaptureFromPopup(payload) {
  return popupSaveWithQueue(saveCapture, payload, 'capture')
}

async function saveBookmarkFromPopup(payload) {
  return popupSaveWithQueue(saveBookmark, payload, 'bookmark')
}

async function saveAllTabsFromPopup() {
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true })
    const httpTabs = tabs.filter(t => t.url && /^https?:\/\//i.test(t.url))
    let saved = 0, skipped = 0, rateLimited = false
    for (const tab of httpTabs) {
      try {
        const result = await saveBookmark({ url: tab.url, title: tab.title || tab.url })
        if (result?.duplicate) skipped++
        else saved++
      } catch (err) {
        // The ext API allows 60 requests/minute/user. Stop the batch at the
        // limit instead of burning through the remaining tabs as silent skips.
        if (err?.status === 429) { rateLimited = true; break }
        skipped++
      }
    }
    if (saved > 0) await updateBadge(saved)
    return { ok: true, saved, skipped, total: httpTabs.length, rateLimited }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}

async function saveNoteFromPopup(payload) {
  return popupSaveWithQueue(saveNote, payload, 'note')
}


async function searchBookmarksFromPopup(q) {
  try {
    // limit 12 matches the popup SearchView, which renders up to 12 results
    // (the default limit of 10 left two slots permanently empty).
    const result = await searchBookmarks(String(q || '').slice(0, 200), 12)
    return { ok: true, bookmarks: result?.bookmarks || [] }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}

async function getActiveTabMeta() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab) return { ok: false, error: 'No active tab' }
    let meta = {
      url: tab.url,
      title: tab.title || '',
      favicon_url: tab.favIconUrl || '',
      description: '',
      og_image: '',
      domain: '',
    }
    try { meta.domain = new URL(tab.url).hostname } catch {}
    if (tab.id) {
      try {
        await ensureContentScript(tab.id, tab.url)
        const response = await chrome.tabs.sendMessage(tab.id, { type: 'GET_PAGE_META' })
        if (response?.meta) meta = { ...meta, ...response.meta }
        if (response?.selectedText) meta.selectedText = response.selectedText
      } catch {}
    }
    return { ok: true, meta }
  } catch (err) { return { ok: false, error: err.message } }
}

async function checkAuth() {
  const result = await verifyToken()
  // Glassy not answering is not the same as being signed out: the person stays signed in and
  // their saves wait (`reachable: false`).
  const reachable = result.reason !== 'no-answer'
  if (result.ok) flushQueue({ skipWait: true }).catch(() => {})
  return { authenticated: result.ok || !reachable, reachable, user: result.user || null }
}

/**
 * Resolve a human-readable label for the currently selected account, so save
 * notifications can show *where* an item landed (e.g. "Saved to Poziverse ✓").
 * Returns null when there's only one account or the label can't be resolved,
 * in which case callers omit the account suffix.
 */
async function getActiveAccountLabel() {
  try {
    const [activeId, user] = await Promise.all([getActiveAccountId(), getCachedUser()])
    const accounts = Array.isArray(user?.accounts) ? user.accounts : []
    if (accounts.length <= 1) return null
    const id = activeId || user?.activeAccountId
    const match = accounts.find(a => a.id === id) || accounts.find(a => a.is_primary)
    return match?.label || null
  } catch {
    return null
  }
}

async function updateBadge(increment = 0) {
  const settings = await getSettings()
  if (!settings.badgeCount) return
  const current = await chrome.storage.session.get('glassy_badge_count')
  const count = (current.glassy_badge_count || 0) + increment
  await chrome.storage.session.set({ glassy_badge_count: count })
  await chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' })
  await chrome.action.setBadgeBackgroundColor({ color: '#6366f1' })
}

function showNotification(title, message, type = 'success') {
  const iconMap = { success: '/assets/icon-48.png', error: '/assets/icon-48.png', info: '/assets/icon-48.png' }
  // Settings → "Desktop notifications" turns off the good news. A save that did not work
  // is always shown: it would otherwise be lost without a word.
  if (type !== 'error') {
    getSettings().then(s => { if (s?.showNotifications !== false) createNotification(title, message, type, iconMap) }).catch(() => createNotification(title, message, type, iconMap))
    return
  }
  createNotification(title, message, type, iconMap)
}

function createNotification(title, message, type, iconMap) {
  chrome.notifications.create({
    type: 'basic',
    iconUrl: iconMap[type] || iconMap.info,
    title, message,
    priority: type === 'error' ? 2 : 0,
  })
}

/**
 * Crop a captureVisibleTab data URL to a CSS-pixel rect, inside the worker.
 * The data URL is decoded by hand:
 * the extension's connect-src does not allow fetch() of a data: URL.
 */
async function cropInWorker(dataUrl, rect, dpr = 1) {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  const scale = dpr || 1
  // Work from the two edges so a rect that starts off-image is trimmed, not shifted.
  const left = Math.max(0, Math.round(rect.x * scale))
  const top = Math.max(0, Math.round(rect.y * scale))
  const right = Math.min(bitmap.width, Math.round((rect.x + rect.width) * scale))
  const bottom = Math.min(bitmap.height, Math.round((rect.y + rect.height) * scale))
  const sx = left
  const sy = top
  const sw = right - left
  const sh = bottom - top
  if (!(sw > 0 && sh > 0)) {
    bitmap.close()
    throw new Error('Region is outside the captured image')
  }
  const canvas = new OffscreenCanvas(sw, sh)
  canvas.getContext('2d').drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh)
  bitmap.close()
  const out = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
  let bin = ''
  for (let i = 0; i < out.length; i += 0x8000) bin += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000))
  return 'data:image/png;base64,' + btoa(bin)
}

const savedUrlCache = new Map()
async function checkSavedPageBadge(tabId, url) {
  if (!url || !/^https?:\/\//i.test(url)) {
    await chrome.action.setBadgeText({ text: '', tabId })
    return
  }
  // The saved-page mark is a choice (Settings), off by default. Without it the
  // extension sends no page address until the person opens it or saves.
  const settings = await getSettings()
  if (!settings.savedPageMark) {
    await chrome.action.setBadgeText({ text: '', tabId }).catch(() => {})
    return
  }
  const token = await getToken()
  if (!token) return
  if (savedUrlCache.has(url)) {
    const saved = savedUrlCache.get(url)
    await chrome.action.setBadgeText({ text: saved ? '✓' : '', tabId })
    if (saved) await chrome.action.setBadgeBackgroundColor({ color: '#22c55e', tabId })
    return
  }
  try {
    const result = await checkUrl(url)
    const saved = result?.exists === true
    savedUrlCache.set(url, saved)
    if (savedUrlCache.size > 500) {
      const first = savedUrlCache.keys().next().value
      savedUrlCache.delete(first)
    }
    await chrome.action.setBadgeText({ text: saved ? '✓' : '', tabId })
    if (saved) await chrome.action.setBadgeBackgroundColor({ color: '#22c55e', tabId })
  } catch {}
}

const _badgeCheckTimers = new Map()
function debouncedCheckBadge(tabId, url) {
  if (_badgeCheckTimers.has(tabId)) clearTimeout(_badgeCheckTimers.get(tabId))
  _badgeCheckTimers.set(tabId, setTimeout(() => {
    _badgeCheckTimers.delete(tabId)
    checkSavedPageBadge(tabId, url)
  }, 250))
}

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId)
    if (tab?.url) debouncedCheckBadge(activeInfo.tabId, tab.url)
  } catch {}
})

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.url) {
    debouncedCheckBadge(tabId, changeInfo.url)
  }
})

// ── Storage Quota Monitoring ─────────────────────────────────────────────────
// Chrome MV3 enforces a ~10MB limit on chrome.storage.local.
// This alarm checks quota every 6 hours and warns when approaching the limit.
// (STORAGE_QUOTA_ALARM is declared near the top of this file, with the other
// alarm names, so the listener can reference it without hoisting concerns.)

const STORAGE_QUOTA_WARN_THRESHOLD = 0.8 // Warn at 80% usage
const STORAGE_QUOTA_CRITICAL_THRESHOLD = 0.95 // Critical at 95%

async function checkStorageQuota() {
  try {
    const bytesInUse = await chrome.storage.local.getBytesInUse()
    const quotaBytes = chrome.storage.local.QUOTA_BYTES || 10485760 // 10MB default
    const usageRatio = bytesInUse / quotaBytes

    if (usageRatio >= STORAGE_QUOTA_CRITICAL_THRESHOLD) {
      console.warn('[Glassy] Storage critical:', Math.round(usageRatio * 100) + '% used')
      // Auto-trim offline queue to free space — single read-modify-write,
      // preserving item ids/attempts (the old clearQueue()+re-enqueue loop
      // recreated every item and could lose entries on a mid-loop quota error).
      try {
        const queue = await getQueue()
        if (queue.length > 50) {
          await trimQueueTo(50)
          console.log('[Glassy] Trimmed offline queue from', queue.length, 'to 50 items')
          // Never silent: these saves are gone, so say how many.
          const n = queue.length - 50
          showNotification('Glassy — Queued saves not kept',
            `The browser's storage for the extension is nearly full, so the ${n} oldest saves waiting to send were removed. Open your Glassy to check what arrived.`, 'error')
        }
      } catch (queueErr) {
        console.warn('[Glassy] Queue trim failed:', queueErr.message)
      }
    } else if (usageRatio >= STORAGE_QUOTA_WARN_THRESHOLD) {
      console.warn('[Glassy] Storage warning:', Math.round(usageRatio * 100) + '% used')
    }
  } catch (err) {
    // getBytesInUse may not be available in all browsers (Firefox)
    console.warn('[Glassy] Storage quota check failed:', err.message)
  }
}

// Register the quota check alarm once. Creating an alarm that exists restarts its
// clock, and the worker wakes every minute for the queue, so until 2.21.7 this 6-hour
// check was pushed back on every wake and never ran.
;(async () => {
  try {
    if (!(await chrome.alarms.get(STORAGE_QUOTA_ALARM))) {
      await chrome.alarms.create(STORAGE_QUOTA_ALARM, { periodInMinutes: 360 }) // 6 hours
    }
  } catch { /* Firefox may not support alarms.create with periodInMinutes */ }
})()
