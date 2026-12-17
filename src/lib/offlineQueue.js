/**
 * Offline queue — stores failed/deferred saves in chrome.storage.local so they
 * can be retried when the browser comes back online.
 *
 * Queue items are plain objects:
 * {
 *   id: string,
 *   type: 'capture' | 'bookmark' | 'note' | 'page' | 'document',
 *   payload: object (carries its Idempotency-Key as `_idempotencyKey`, see api.js),
 *   queuedAt: number (ms timestamp),
 *   attempts: number,
 *   nextAttemptAt: number (ms timestamp; 0 = try on the next flush),
 *   baseUrl?: string (the Glassy it was saved for, from 2.21.7),
 *   accountId?: string|null (the account it was saved to, from 2.21.7),
 * }
 *
 * A save that fails for a reason that can pass (Glassy down, no network, busy) stays
 * queued until it sends. Each failure waits longer before the next try (1, 2, 4 … up
 * to 60 minutes), so a Glassy that is down for a day gets about one request an hour
 * per queued save instead of losing them. Until 2.21.7 a save was dropped after five
 * failed tries, which a Glassy down for five minutes was enough to cause.
 */
import { STORAGE_KEYS } from './constants.js'
import { stampSaveKey } from './api.js'

/**
 * Maximum offline queue size. Repeated 5xx with the browser offline could
 * grow this list unbounded and eventually trip chrome.storage.local quota.
 * Cap at 200 items; older items take precedence (we drop the new save and
 * surface an error so the user knows it didn't queue).
 */
export const MAX_QUEUE_SIZE = 200

export class QueueFullError extends Error {
  constructor() {
    super('Offline queue is full — please reconnect to sync pending saves.')
    this.name = 'QueueFullError'
    this.code = 'QUEUE_FULL'
  }
}

/** First wait after a failed try. Doubles with each failure. */
export const RETRY_BASE_MS = 60 * 1000
/** Longest wait between two tries of the same save. */
export const RETRY_MAX_MS = 60 * 60 * 1000

/** How long to wait after the `attempts`-th failed try (1-based). */
export function retryDelayMs(attempts) {
  const n = Math.max(1, Number(attempts) || 1)
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(n - 1, 20))
}

/**
 * Slack when deciding a save is due. The flush alarm fires every minute and a save
 * that failed waits 60s from the start of that flush, so without slack the next tick
 * can land a few milliseconds early and the save waits a whole extra minute.
 */
const DUE_SLACK_MS = 5_000

/** True when a queued save may be tried now. Items from before 2.21.7 have no nextAttemptAt. */
export function isDue(item, now = Date.now()) {
  return !(Number(item?.nextAttemptAt) > now + DUE_SLACK_MS)
}

// Every change to the queue reads it, awaits, and writes it back. Two of those running
// at once (a save queued while the flush is writing its results) could overwrite each
// other: the new save lost, or a sent save put back and sent twice. They now run one at
// a time. All writers live in the background worker (the popup sends saves there), so
// one chain covers them all.
let queueChain = Promise.resolve()
function exclusive(fn) {
  const run = queueChain.then(fn, fn)
  queueChain = run.catch(() => {})
  return run
}

/** Load the queue from chrome.storage.local. */
async function loadQueue() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.offlineQueue)
  return result[STORAGE_KEYS.offlineQueue] || []
}

/**
 * Persist the queue to chrome.storage.local.
 *
 * A large capture payload can push the serialized queue past the
 * chrome.storage.local quota. Chrome surfaces this either by rejecting the
 * promise or by setting chrome.runtime.lastError. We normalize both into a
 * QueueFullError so callers get the same "reconnect to sync" signal they
 * already handle for a length-capped queue, instead of an opaque failure.
 */
async function saveQueue(queue) {
  try {
    await chrome.storage.local.set({ [STORAGE_KEYS.offlineQueue]: queue })
  } catch (err) {
    const msg = err?.message || ''
    if (/quota/i.test(msg)) {
      throw new QueueFullError()
    }
    throw err
  }
  // Some Chrome versions report quota errors via lastError rather than a
  // rejected promise — surface those too.
  const lastError = globalThis.chrome?.runtime?.lastError
  if (lastError && /quota/i.test(lastError.message || '')) {
    throw new QueueFullError()
  }
}

/**
 * Add an item to the offline queue. Returns the new queue item.
 *
 * `context` records where the save was meant to go, so a later flush sends it to the
 * same Glassy and the same account even if the person has switched since.
 *
 * @param {string} type
 * @param {object} payload
 * @param {{baseUrl?: string, accountId?: string|null}} [context]
 */
export function enqueue(...args) {
  return exclusive(() => enqueueNow(...args))
}

async function enqueueNow(type, payload, context = {}) {
  const queue = await loadQueue()
  if (queue.length >= MAX_QUEUE_SIZE) {
    throw new QueueFullError()
  }
  const item = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    type,
    // A save queued before any attempt (offline) gets its key here, so every flush of
    // this item sends the same Idempotency-Key.
    payload: stampSaveKey(payload),
    queuedAt: Date.now(),
    attempts: 0,
    nextAttemptAt: 0,
  }
  if (context && typeof context.baseUrl === 'string') item.baseUrl = context.baseUrl
  if (context && context.accountId !== undefined) item.accountId = context.accountId || null
  queue.push(item)
  await saveQueue(queue)
  return item
}

/** Get all queued items. */
export async function getQueue() {
  return loadQueue()
}

/** Remove a specific item by id (after successful sync). */
export function dequeue(...args) {
  return exclusive(() => dequeueNow(...args))
}

async function dequeueNow(id) {
  const queue = await loadQueue()
  await saveQueue(queue.filter(item => item.id !== id))
}

/** Record a failed try for an item: bump its count and set when to try it next. */
export function incrementAttempts(...args) {
  return exclusive(() => incrementAttemptsNow(...args))
}

async function incrementAttemptsNow(id, now = Date.now()) {
  const queue = await loadQueue()
  const updated = queue.map(item => (item.id === id ? withFailedTry(item, now) : item))
  await saveQueue(updated)
}

function withFailedTry(item, now) {
  const attempts = (Number(item.attempts) || 0) + 1
  return { ...item, attempts, nextAttemptAt: now + retryDelayMs(attempts) }
}

/**
 * Apply a batch of flush outcomes in a SINGLE read-modify-write.
 *
 * A queue flush processes every item, and calling dequeue()/incrementAttempts()
 * per item meant one full storage read + write per item — O(n) writes of an
 * O(n) array, i.e. O(n^2) work across the queue. This applies all removals and
 * attempt-bumps in one pass.
 *
 * Concurrency-safe: it re-reads the queue at apply time, so any item enqueued
 * during the flush window (it won't be in `remove`/`increment`) passes through
 * untouched rather than being clobbered.
 *
 * `increment` records a failed try: the item's count goes up and it waits
 * retryDelayMs(count) before its next try. Nothing here drops a save for failing.
 *
 * @param {{ remove?: Iterable<string>, increment?: Iterable<string>, now?: number }} outcomes
 */
export function applyFlushOutcomes(...args) {
  return exclusive(() => applyFlushOutcomesNow(...args))
}

async function applyFlushOutcomesNow({ remove, increment, now = Date.now() } = {}) {
  const removeSet = new Set(remove || [])
  const incrementSet = new Set(increment || [])
  if (removeSet.size === 0 && incrementSet.size === 0) return
  const queue = await loadQueue()
  const next = []
  for (const item of queue) {
    if (removeSet.has(item.id)) continue // removal wins over increment
    if (incrementSet.has(item.id)) next.push(withFailedTry(item, now))
    else next.push(item)
  }
  await saveQueue(next)
}

/**
 * Trim the queue to the `max` most recent items in a SINGLE read-modify-write.
 *
 * Replaces the old clearQueue()+re-enqueue loop (one storage write per item,
 * items re-created with fresh ids/attempts, and a mid-loop quota error could
 * lose the remainder). Returns the number of items now in the queue.
 *
 * @param {number} max — maximum items to keep (most recent retained)
 * @returns {Promise<number>}
 */
export function trimQueueTo(...args) {
  return exclusive(() => trimQueueToNow(...args))
}

async function trimQueueToNow(max) {
  const queue = await loadQueue()
  if (queue.length <= max) return queue.length
  await saveQueue(queue.slice(-max))
  return max
}

/** Clear the entire queue (e.g., on logout). */
export function clearQueue(...args) {
  return exclusive(() => clearQueueNow(...args))
}

async function clearQueueNow() {
  await chrome.storage.local.remove(STORAGE_KEYS.offlineQueue)
}

/** Returns the count of pending items. */
export async function getQueueLength() {
  const queue = await loadQueue()
  return queue.length
}
