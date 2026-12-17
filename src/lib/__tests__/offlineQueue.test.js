import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyFlushOutcomes,
  clearQueue,
  enqueue,
  getQueue,
  isDue,
  MAX_QUEUE_SIZE,
  retryDelayMs,
  RETRY_MAX_MS,
  QueueFullError,
  trimQueueTo,
} from '../offlineQueue.js'

function createStorageArea() {
  const store = new Map()

  return {
    async get(key) {
      if (Array.isArray(key)) {
        return Object.fromEntries(key.map(entry => [entry, store.get(entry)]))
      }
      return { [key]: store.get(key) }
    },
    async set(values) {
      for (const [key, value] of Object.entries(values)) {
        store.set(key, value)
      }
    },
    async remove(key) {
      store.delete(key)
    },
    clear() {
      store.clear()
    },
  }
}

describe('offlineQueue', () => {
  const local = createStorageArea()

  beforeEach(async () => {
    local.clear()
    vi.stubGlobal('chrome', {
      storage: { local },
    })
    await clearQueue()
  })

  it('enqueues and reads items back', async () => {
    const item = await enqueue('bookmark', { url: 'https://example.com' })
    const queue = await getQueue()

    expect(queue).toHaveLength(1)
    expect(queue[0]).toMatchObject({
      id: item.id,
      type: 'bookmark',
      payload: { url: 'https://example.com' },
      attempts: 0,
    })
  })

  it('increments attempts without changing other fields', async () => {
    const item = await enqueue('note', { content: 'hello' })
    await applyFlushOutcomes({ increment: [item.id] })

    const [queuedItem] = await getQueue()
    expect(queuedItem.attempts).toBe(1)
    expect(queuedItem.payload).toEqual({ content: 'hello', _idempotencyKey: expect.stringMatching(/^gc-/) })
  })

  it('dequeues specific items only', async () => {
    const first = await enqueue('bookmark', { url: 'https://one.test' })
    await enqueue('bookmark', { url: 'https://two.test' })

    await applyFlushOutcomes({ remove: [first.id] })

    const queue = await getQueue()
    expect(queue).toHaveLength(1)
    expect(queue[0].payload.url).toBe('https://two.test')
  })

  it('clears the entire queue', async () => {
    await enqueue('bookmark', { url: 'https://example.com' })
    await clearQueue()

    await expect(getQueue()).resolves.toEqual([])
  })

  it('throws QueueFullError when queue reaches MAX_QUEUE_SIZE', async () => {
    // Pre-seed storage with MAX_QUEUE_SIZE items to avoid 200 awaited enqueues
    const seeded = Array.from({ length: MAX_QUEUE_SIZE }, (_, i) => ({
      id: `seed-${i}`,
      type: 'bookmark',
      payload: { url: `https://seed-${i}.test` },
      queuedAt: i,
      attempts: 0,
    }))
    await local.set({ glassy_offline_queue: seeded })

    await expect(enqueue('bookmark', { url: 'https://overflow.test' }))
      .rejects.toBeInstanceOf(QueueFullError)

    const queue = await getQueue()
    expect(queue).toHaveLength(MAX_QUEUE_SIZE)
    expect(queue.find(it => it.payload.url === 'https://overflow.test')).toBeUndefined()
  })

  describe('applyFlushOutcomes', () => {
    it('removes and increments in a single batch', async () => {
      const a = await enqueue('bookmark', { url: 'https://a.test' })
      const b = await enqueue('bookmark', { url: 'https://b.test' })
      const c = await enqueue('bookmark', { url: 'https://c.test' })

      await applyFlushOutcomes({ remove: [a.id, c.id], increment: [b.id] })

      const queue = await getQueue()
      expect(queue).toHaveLength(1)
      expect(queue[0].id).toBe(b.id)
      expect(queue[0].attempts).toBe(1)
    })

    it('lets removal win when an id is in both sets', async () => {
      const a = await enqueue('note', { content: 'x' })
      await applyFlushOutcomes({ remove: [a.id], increment: [a.id] })
      await expect(getQueue()).resolves.toEqual([])
    })

    it('preserves items enqueued during the flush window', async () => {
      const a = await enqueue('bookmark', { url: 'https://a.test' })
      // Simulate a concurrent enqueue that happened after the flush snapshot.
      const concurrent = await enqueue('bookmark', { url: 'https://late.test' })

      await applyFlushOutcomes({ remove: [a.id] })

      const queue = await getQueue()
      expect(queue).toHaveLength(1)
      expect(queue[0].id).toBe(concurrent.id)
    })

    it('is a no-op when given empty sets', async () => {
      await enqueue('bookmark', { url: 'https://keep.test' })
      await applyFlushOutcomes({ remove: [], increment: [] })
      await expect(getQueue()).resolves.toHaveLength(1)
    })
  })

  describe('trimQueueTo', () => {
    it('keeps the N most recent items and preserves their ids/attempts', async () => {
      for (let i = 0; i < 5; i++) await enqueue('bookmark', { url: `https://t${i}.test` })
      const before = await getQueue()

      const kept = await trimQueueTo(2)

      expect(kept).toBe(2)
      const queue = await getQueue()
      expect(queue).toHaveLength(2)
      // Most recent retained, original ids + attempt counts untouched (the old
      // clearQueue()+re-enqueue loop regenerated both).
      expect(queue.map(it => it.id)).toEqual(before.slice(-2).map(it => it.id))
    })

    it('is a no-op when the queue is already at or under the cap', async () => {
      await enqueue('bookmark', { url: 'https://one.test' })
      await expect(trimQueueTo(50)).resolves.toBe(1)
      await expect(getQueue()).resolves.toHaveLength(1)
    })
  })

  it('waits longer after each failed try, up to an hour, and never drops the save', async () => {
    expect(retryDelayMs(1)).toBe(60_000)
    expect(retryDelayMs(2)).toBe(120_000)
    expect(retryDelayMs(3)).toBe(240_000)
    expect(retryDelayMs(7)).toBe(RETRY_MAX_MS)
    expect(retryDelayMs(500)).toBe(RETRY_MAX_MS)

    const item = await enqueue('capture', { sourceUrl: 'https://example.com' })
    const now = 1_000_000
    for (let i = 0; i < 12; i++) await applyFlushOutcomes({ increment: [item.id], now })
    const [stored] = await getQueue()
    expect(stored.attempts).toBe(12)
    expect(stored.nextAttemptAt).toBe(now + RETRY_MAX_MS)
    expect(isDue(stored, now)).toBe(false)
    expect(isDue(stored, now + RETRY_MAX_MS)).toBe(true)
  })

  it('treats saves queued before 2.21.7 (no nextAttemptAt) as due', () => {
    expect(isDue({ id: 'x', attempts: 4 })).toBe(true)
  })

  it('records the Glassy and account a save was queued for', async () => {
    await enqueue('note', { title: 't' }, { baseUrl: 'https://app.glassy.fyi', accountId: 'acct-1' })
    await enqueue('note', { title: 'u' })
    const [a, b] = await getQueue()
    expect(a).toMatchObject({ baseUrl: 'https://app.glassy.fyi', accountId: 'acct-1', nextAttemptAt: 0 })
    expect('baseUrl' in b).toBe(false)
    expect('accountId' in b).toBe(false)
  })

  it('runs queue changes one at a time, so a save queued during a flush is not overwritten', async () => {
    const first = await enqueue('note', { title: 'sent' })
    // Without the chain, both calls read the same queue and the last write wins.
    await Promise.all([
      applyFlushOutcomes({ remove: [first.id] }),
      enqueue('note', { title: 'queued meanwhile' }),
      enqueue('note', { title: 'and another' }),
    ])
    const titles = (await getQueue()).map(i => i.payload.title)
    expect(titles).toEqual(['queued meanwhile', 'and another'])
  })
})
