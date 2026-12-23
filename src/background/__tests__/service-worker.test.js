import { beforeEach, describe, expect, it, vi } from 'vitest'

// ── Mock all dependencies before importing the service worker ─────────────────

vi.mock('../../lib/auth.js', () => ({
  getToken: vi.fn(async () => 'test-token'),
  verifyToken: vi.fn(async () => ({ ok: true, user: { id: 'u1' } })),
  clearAuth: vi.fn(async () => {}),
  setActiveAccountId: vi.fn(async () => {}),
  getActiveAccountId: vi.fn(async () => null),
  getCachedUser: vi.fn(async () => null),
  renewSessionIfDue: vi.fn(async () => 'not-due'),
  setBaseUrl: vi.fn(async () => {}),
  getApiContext: vi.fn(async () => ({ baseUrl: 'https://app.glassy.fyi', activeAccountId: null })),
}))

vi.mock('../../lib/api.js', () => ({
  saveBookmark: vi.fn(async () => ({ id: 'bm-1' })),
  saveNote: vi.fn(async () => ({ id: 'note-1' })),
  saveDocument: vi.fn(async () => ({ id: 'doc-1' })),
  saveCapture: vi.fn(async () => ({ id: 'cap-1' })),
  searchBookmarks: vi.fn(async () => ({ bookmarks: [] })),
  checkUrl: vi.fn(async () => ({ exists: false })),
}))

vi.mock('../../lib/offlineQueue.js', () => ({
  enqueue: vi.fn(async () => {}),
  getQueue: vi.fn(async () => []),
  applyFlushOutcomes: vi.fn(async () => {}),
  clearQueue: vi.fn(async () => {}),
  isDue: vi.fn((item, now = Date.now()) => !(Number(item?.nextAttemptAt) > now)),
}))

vi.mock('../../lib/cache.js', () => ({
  getSettings: vi.fn(async () => ({
    aiAutoTag: true,
    showNotifications: true,
    badgeCount: true,
  })),
  invalidateAccountScopedCaches: vi.fn(async () => {}),
}))

vi.mock('../../lib/premiumMarkdown.js', () => ({
  assemblePremiumMarkdown: vi.fn((item) => {
    let md = `# ${item.title}\n\n`
    md += `**Source:** [${item.siteName || item.domain || 'Source'}](${item.sourceUrl})\n`
    if (item.author) md += `**Author:** ${item.author}\n`
    md += `**Captured on:** ${new Date().toLocaleDateString()}\n\n`
    if (item.note) md += `### Personal Note\n\n${item.note}\n\n---\n\n`
    if (item.highlights?.length) {
      md += `### Highlights\n\n`
      item.highlights.forEach(h => { md += `> ${h.text}\n\n` })
      md += `---\n\n`
    }
    return md + (item.contentMarkdown || '')
  }),
}))

vi.mock('../savePolicy.js', () => ({
  planBackgroundSaveFailure: vi.fn(() => ({ kind: 'error', queue: false })),
  planQueueFailure: vi.fn(() => ({ action: 'drop', kind: 'fatal' })),
}))

const sessionStore = {}

const handlers = {
  onInstalled: [],
  onStartup: [],
  onMessage: [],
  onAlarm: [],
  onClicked: [],
  onCommand: [],
  onActivated: [],
  onUpdated: [],
}

const chromeMock = {
  _handlers: handlers,
  runtime: {
    id: 'test-ext-id',
    onInstalled: { addListener: vi.fn(fn => handlers.onInstalled.push(fn)) },
    onStartup: { addListener: vi.fn(fn => handlers.onStartup.push(fn)) },
    onMessage: { addListener: vi.fn(fn => handlers.onMessage.push(fn)) },
    sendMessage: vi.fn(async (msg, callback) => {
      if (callback) callback({ ok: true })
      return { ok: true }
    }),
  },
  alarms: {
    get: vi.fn(async () => null),
    create: vi.fn(async () => {}),
    clear: vi.fn(async () => true),
    onAlarm: { addListener: vi.fn(fn => handlers.onAlarm.push(fn)) },
  },
  contextMenus: {
    removeAll: vi.fn(cb => cb && cb()),
    create: vi.fn(),
    onClicked: { addListener: vi.fn(fn => handlers.onClicked.push(fn)) },
  },
  commands: {
    onCommand: { addListener: vi.fn(fn => handlers.onCommand.push(fn)) },
  },
  storage: {
    session: {
      get: vi.fn(async (keys) => {
        if (typeof keys === 'string') return { [keys]: sessionStore[keys] }
        const r = {}
        const kArr = Array.isArray(keys) ? keys : Object.keys(keys)
        for (const k of kArr) r[k] = sessionStore[k]
        return r
      }),
      set: vi.fn(async (obj) => Object.assign(sessionStore, obj)),
      remove: vi.fn(async (key) => {
        if (Array.isArray(key)) key.forEach(k => delete sessionStore[k])
        else delete sessionStore[key]
      }),
    },
    local: {
      get: vi.fn(async () => ({})),
      set: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
    },
  },
  action: {
    setBadgeText: vi.fn(async () => {}),
    setBadgeBackgroundColor: vi.fn(async () => {}),
    openPopup: vi.fn(async () => {}),
  },
  tabs: {
    query: vi.fn(async () => [{ id: 1, url: 'https://example.com', title: 'Test Tab', favIconUrl: '' }]),
    sendMessage: vi.fn(async () => ({ ok: true })),
    get: vi.fn(async () => ({ id: 1, url: 'https://example.com', title: 'Test Tab', favIconUrl: '' })),
    onActivated: { addListener: vi.fn(fn => handlers.onActivated.push(fn)) },
    onUpdated: { addListener: vi.fn(fn => handlers.onUpdated.push(fn)) },
  },
  notifications: {
    create: vi.fn(),
  },
}

globalThis.chrome = chromeMock
vi.stubGlobal('navigator', { onLine: true })

await import('../service-worker.js')

const { saveDocument, saveBookmark, saveNote, searchBookmarks, saveCapture } = await import('../../lib/api.js')
const { clearAuth, verifyToken, setBaseUrl } = await import('../../lib/auth.js')
const { getQueue, clearQueue } = await import('../../lib/offlineQueue.js')

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('navigator', { onLine: true })
  Object.keys(sessionStore).forEach(k => delete sessionStore[k])
})

function sendMessage(message, sender = { id: 'test-ext-id' }) {
  return new Promise((resolve) => {
    for (const fn of handlers.onMessage) {
      fn(message, sender, resolve)
    }
  })
}

describe('service-worker.js — who may send messages', () => {
  it('answers a page content script only for screenshots and error reports', async () => {
    const page = { id: 'test-ext-id', tab: { id: 7 } }
    expect(await sendMessage({ type: 'SEARCH_BOOKMARKS', query: 'x' }, page)).toEqual({ ok: false, error: 'Not allowed' })
    expect(await sendMessage({ type: 'LOGOUT' }, page)).toEqual({ ok: false, error: 'Not allowed' })
    expect(searchBookmarks).not.toHaveBeenCalled()
    expect(clearAuth).not.toHaveBeenCalled()
    expect(await sendMessage({ type: 'CONTENT_SCRIPT_ERROR', payload: {} }, page)).toEqual({ ok: true })
  })

  it('refuses another extension', async () => {
    expect(await sendMessage({ type: 'GET_QUEUE_LENGTH' }, { id: 'someone-else' })).toEqual({ ok: false, error: 'Not allowed' })
  })
})

describe('service-worker.js — message handler', () => {
  it('no longer answers SAVE_PAGE (nothing sends it since the capture pipeline)', async () => {
    const res = await sendMessage({ type: 'SAVE_PAGE', payload: { url: 'https://example.com' } })
    expect(res).toEqual({ ok: false, error: 'Unknown message type' })
  })

  describe('SAVE_CAPTURE', () => {
    it('calls saveCapture with payload', async () => {
      const result = await sendMessage({
        type: 'SAVE_CAPTURE',
        payload: { sourceUrl: 'https://example.com', title: 'Test', siteName: 'Example' },
      })
      expect(result.ok).toBe(true)
      expect(saveCapture).toHaveBeenCalled()
      const call = saveCapture.mock.calls[0][0]
      expect(call.title).toBe('Test')
      expect(call.contentMarkdown).toContain('# Test')
    })

    it('assemblePremiumMarkdown includes author, source link, and personal note', async () => {
      await sendMessage({
        type: 'SAVE_CAPTURE',
        payload: {
          sourceUrl: 'https://blog.example/post-1',
          title: 'My Article',
          siteName: 'Example Blog',
          author: 'Jane Doe',
          note: 'Worth revisiting',
        },
      })
      const { contentMarkdown } = saveCapture.mock.calls[0][0]
      expect(contentMarkdown).toContain('# My Article')
      expect(contentMarkdown).toContain('**Author:** Jane Doe')
      expect(contentMarkdown).toContain('**Source:**')
      expect(contentMarkdown).toContain('### Personal Note')
      expect(contentMarkdown).toContain('Worth revisiting')
    })

    it('returns duplicate flag and skips badge update when server returns 409 duplicate', async () => {
      saveCapture.mockResolvedValueOnce({ duplicate: true, id: 'existing-cap-1' })

      const result = await sendMessage({
        type: 'SAVE_CAPTURE',
        payload: { sourceUrl: 'https://example.com', title: 'Already saved' },
      })
      expect(result.ok).toBe(true)
      expect(result.data.duplicate).toBe(true)
      expect(result.data.id).toBe('existing-cap-1')
      expect(chromeMock.action.setBadgeText).not.toHaveBeenCalled()
    })
  })

  describe('SAVE_BOOKMARK', () => {
    it('calls saveBookmark with payload', async () => {
      const result = await sendMessage({
        type: 'SAVE_BOOKMARK',
        payload: { url: 'https://example.com', title: 'Test' },
      })
      expect(result.ok).toBe(true)
      expect(saveBookmark).toHaveBeenCalledWith({ url: 'https://example.com', title: 'Test' })
    })

    it('passes the saved page id back on "already saved", so the popup can offer to add to it', async () => {
      const err = Object.assign(new Error('You’ve already saved this link.'), { status: 409, body: { id: 77, duplicate: true } })
      saveBookmark.mockRejectedValueOnce(err)
      const result = await sendMessage({ type: 'SAVE_BOOKMARK', payload: { url: 'https://example.com', tags: ['a'] } })
      expect(result.ok).toBe(false)
      expect(result.status).toBe(409)
      expect(result.body.id).toBe(77)
    })
  })

  describe('SAVE_NOTE', () => {
    it('calls saveNote with payload', async () => {
      const result = await sendMessage({
        type: 'SAVE_NOTE',
        payload: { content: 'My note', title: 'Note title' },
      })
      expect(result.ok).toBe(true)
      expect(saveNote).toHaveBeenCalledWith({ content: 'My note', title: 'Note title' })
    })
  })

  describe('CHECK_AUTH', () => {
    it('returns authenticated:true when token is verified', async () => {
      const result = await sendMessage({ type: 'CHECK_AUTH' })
      expect(result.authenticated).toBe(true)
      expect(result.user).toMatchObject({ id: 'u1' })
    })
  })

  describe('LOGOUT', () => {
    it('clears auth and resets badge', async () => {
      const result = await sendMessage({ type: 'LOGOUT' })
      expect(result.ok).toBe(true)
      expect(clearAuth).toHaveBeenCalled()
      expect(chromeMock.action.setBadgeText).toHaveBeenCalledWith({ text: '' })
    })
  })

  describe('SET_ACTIVE_ACCOUNT', () => {
    it('persists the account id and clears account-scoped caches', async () => {
      const { setActiveAccountId } = await import('../../lib/auth.js')
      const { invalidateAccountScopedCaches } = await import('../../lib/cache.js')

      const result = await sendMessage({ type: 'SET_ACTIVE_ACCOUNT', accountId: 'acc-2' })

      expect(result.ok).toBe(true)
      expect(result.accountId).toBe('acc-2')
      expect(setActiveAccountId).toHaveBeenCalledWith('acc-2')
      expect(invalidateAccountScopedCaches).toHaveBeenCalled()
    })
  })

  describe('SEARCH_BOOKMARKS', () => {
    it('returns bookmarks from search', async () => {
      searchBookmarks.mockResolvedValueOnce({ bookmarks: [{ id: 'bm-1' }] })

      const result = await sendMessage({ type: 'SEARCH_BOOKMARKS', query: 'glassy' })
      expect(result.ok).toBe(true)
      expect(result.bookmarks).toHaveLength(1)
      // limit 12 matches the popup SearchView's result cap
      expect(searchBookmarks).toHaveBeenCalledWith('glassy', 12)
    })
  })

  describe('GET_QUEUE_LENGTH', () => {
    it('returns item count from queue', async () => {
      getQueue.mockResolvedValueOnce([{ id: 1 }, { id: 2 }])

      const result = await sendMessage({ type: 'GET_QUEUE_LENGTH' })
      expect(result.ok).toBe(true)
      expect(result.count).toBe(2)
    })
  })
})

describe('service-worker.js — context menu captures', () => {
  it('saves a link without extracting metadata from the surrounding page', async () => {
    const clickHandler = handlers.onClicked[0]

    await clickHandler(
      { menuItemId: 'glassy_save_link', linkUrl: 'https://target.example/post', linkText: 'Target post' },
      { id: 1, url: 'https://source.example/page', title: 'Source Page' }
    )

    expect(chromeMock.tabs.sendMessage).not.toHaveBeenCalled()
    expect(saveCapture).toHaveBeenCalled()
    const payload = saveCapture.mock.calls[0][0]
    expect(payload.sourceUrl).toBe('https://target.example/post')
    expect(payload.title).toBe('Target post')
    expect(payload.contentType).toBe('bookmark')
  })
})

describe('service-worker.js — which Glassy, and is it there', () => {
  it('a Glassy that does not answer leaves the person signed in', async () => {
    verifyToken.mockResolvedValueOnce({ ok: false, reason: 'no-answer', user: { id: 'u1' } })
    expect(await sendMessage({ type: 'CHECK_AUTH' })).toEqual({ authenticated: true, reachable: false, user: { id: 'u1' } })
    verifyToken.mockResolvedValueOnce({ ok: false, reason: 'signed-out' })
    expect(await sendMessage({ type: 'CHECK_AUTH' })).toEqual({ authenticated: false, reachable: true, user: null })
  })

  it('sends waiting saves at once when Glassy answers, whatever their wait', async () => {
    getQueue.mockResolvedValue([{ id: 'w', type: 'note', payload: {}, attempts: 6, nextAttemptAt: Date.now() + 3e6, baseUrl: 'https://app.glassy.fyi' }])
    await sendMessage({ type: 'CHECK_AUTH' })
    await vi.waitFor(() => expect(saveNote).toHaveBeenCalledTimes(1))
    getQueue.mockResolvedValue([])
  })

  it('changing Glassy keeps waiting saves', async () => {
    expect(await sendMessage({ type: 'SWITCH_SERVER', url: 'https://clear.glassy.fyi' })).toEqual({ ok: true, changed: true })
    expect(setBaseUrl).toHaveBeenCalledWith('https://clear.glassy.fyi')
    expect(clearQueue).not.toHaveBeenCalled()
  })

  it('counts saves waiting for another Glassy', async () => {
    getQueue.mockResolvedValueOnce([{ id: 1, baseUrl: 'http://127.0.0.1:41625' }, { id: 2, baseUrl: 'https://app.glassy.fyi' }])
    expect(await sendMessage({ type: 'GET_QUEUE_LENGTH' })).toEqual({ ok: true, count: 2, elsewhere: 1, elsewhereUrl: 'http://127.0.0.1:41625' })
  })
})

describe('service-worker.js — offline queue flush', () => {
  it('registers an alarm listener on startup', () => {
    expect(handlers.onAlarm.length).toBeGreaterThan(0)
  })

  it('skips flush when navigator is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false })

    const alarmHandler = handlers.onAlarm[0]
    await alarmHandler({ name: 'glassy_offline_sync' })

    expect(getQueue).not.toHaveBeenCalled()
  })

  it('ignores alarms with a different name', async () => {
    const alarmHandler = handlers.onAlarm[0]
    await alarmHandler({ name: 'some_other_alarm' })

    expect(getQueue).not.toHaveBeenCalled()
  })

  it('processes empty queue without sending notifications', async () => {
    const alarmHandler = handlers.onAlarm[0]
    await alarmHandler({ name: 'glassy_offline_sync' })

    expect(getQueue).toHaveBeenCalled()
    expect(chromeMock.notifications.create).not.toHaveBeenCalled()
  })

  it('replays queued page saves through saveDocument', async () => {
    getQueue.mockResolvedValueOnce([
      { id: 'queued-page-1', type: 'page', payload: { url: 'https://example.com/page', title: 'Queued page' }, attempts: 0 },
    ])

    const alarmHandler = handlers.onAlarm[0]
    await alarmHandler({ name: 'glassy_offline_sync' })

    expect(saveDocument).toHaveBeenCalledWith({ url: 'https://example.com/page', title: 'Queued page' }, {})
  })

  it('applies a synced item via a single batched applyFlushOutcomes call', async () => {
    const { applyFlushOutcomes } = await import('../../lib/offlineQueue.js')
    getQueue.mockResolvedValueOnce([
      { id: 'queued-page-2', type: 'page', payload: { url: 'https://example.com/2' }, attempts: 0 },
    ])

    const alarmHandler = handlers.onAlarm[0]
    await alarmHandler({ name: 'glassy_offline_sync' })

    expect(applyFlushOutcomes).toHaveBeenCalledTimes(1)
    const arg = applyFlushOutcomes.mock.calls[0][0]
    expect([...arg.remove]).toContain('queued-page-2')
  })

  it('halts the flush and keeps ALL items queued when a save fails on sign-in (auth)', async () => {
    // Regression: planQueueFailure('auth') says 'pause' — the item (and every
    // item after it) must stay queued untouched until re-auth, not be retried
    // to max_attempts and dropped.
    const { applyFlushOutcomes } = await import('../../lib/offlineQueue.js')
    getQueue.mockResolvedValueOnce([
      { id: 'q-p1', type: 'capture', payload: { sourceUrl: 'https://a.example' }, attempts: 0 },
      { id: 'q-p2', type: 'capture', payload: { sourceUrl: 'https://b.example' }, attempts: 0 },
    ])
    const { planQueueFailure } = await import('../savePolicy.js')
    saveCapture.mockRejectedValueOnce(Object.assign(new Error('Session expired'), { status: 401 }))
    planQueueFailure.mockReturnValueOnce({ kind: 'auth', action: 'pause' })

    const alarmHandler = handlers.onAlarm[0]
    await alarmHandler({ name: 'glassy_offline_sync' })

    expect(applyFlushOutcomes).toHaveBeenCalledTimes(1)
    const arg = applyFlushOutcomes.mock.calls[0][0]
    expect([...arg.remove]).toHaveLength(0)
    expect([...arg.increment]).toHaveLength(0) // paused: nothing removed, nothing bumped
  })

  it('never drops a save for failing: a retryable failure defers it and ends the pass', async () => {
    // Regression (2.21.6): an item with attempts >= 5 was removed without a word, so a
    // Glassy down for ~5 minutes lost every save made meanwhile.
    const { applyFlushOutcomes } = await import('../../lib/offlineQueue.js')
    const { planQueueFailure } = await import('../savePolicy.js')
    getQueue.mockResolvedValueOnce([
      { id: 'old-1', type: 'capture', payload: { sourceUrl: 'https://a.example' }, attempts: 9 },
      { id: 'old-2', type: 'capture', payload: { sourceUrl: 'https://b.example' }, attempts: 0 },
    ])
    saveCapture.mockRejectedValueOnce(Object.assign(new Error('Bad gateway'), { status: 502 }))
    planQueueFailure.mockReturnValueOnce({ kind: 'retryable', action: 'retry' })

    await handlers.onAlarm[0]({ name: 'glassy_offline_sync' })

    expect(saveCapture).toHaveBeenCalledTimes(1) // stops at the first failure: Glassy is down
    const arg = applyFlushOutcomes.mock.calls[0][0]
    expect([...arg.remove]).toHaveLength(0)
    expect([...arg.increment]).toEqual(['old-1']) // only the save that failed waits longer
    expect(chromeMock.notifications.create).not.toHaveBeenCalled()
  })

  it('skips saves that are waiting for their next try', async () => {
    getQueue.mockResolvedValueOnce([
      { id: 'later', type: 'capture', payload: { sourceUrl: 'https://a.example' }, attempts: 3, nextAttemptAt: Date.now() + 60_000 },
    ])
    await handlers.onAlarm[0]({ name: 'glassy_offline_sync' })
    expect(saveCapture).not.toHaveBeenCalled()
  })

  it('sends a queued save to the account it was made in, and keeps saves for another Glassy', async () => {
    const { applyFlushOutcomes } = await import('../../lib/offlineQueue.js')
    getQueue.mockResolvedValueOnce([
      { id: 'here', type: 'bookmark', payload: { url: 'https://a.example' }, attempts: 0, baseUrl: 'https://app.glassy.fyi/', accountId: 'acct-2' },
      { id: 'elsewhere', type: 'bookmark', payload: { url: 'https://b.example' }, attempts: 0, baseUrl: 'http://localhost:3000', accountId: null },
    ])
    await handlers.onAlarm[0]({ name: 'glassy_offline_sync' })

    expect(saveBookmark).toHaveBeenCalledTimes(1)
    expect(saveBookmark).toHaveBeenCalledWith({ url: 'https://a.example' }, { accountId: 'acct-2' })
    const arg = applyFlushOutcomes.mock.calls[0][0]
    expect([...arg.remove]).toEqual(['here'])
    expect([...arg.increment]).toHaveLength(0)
  })

  it('tells the person when Glassy refuses a queued save for good', async () => {
    const { planQueueFailure } = await import('../savePolicy.js')
    getQueue.mockResolvedValueOnce([
      { id: 'refused', type: 'capture', payload: { sourceUrl: 'https://a.example', title: 'A page' }, attempts: 0 },
    ])
    saveCapture.mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status: 403 }))
    planQueueFailure.mockReturnValueOnce({ kind: 'entitlement', action: 'drop' })

    await handlers.onAlarm[0]({ name: 'glassy_offline_sync' })

    expect(chromeMock.notifications.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Glassy — Queued save not kept',
      message: expect.stringContaining('A page'),
    }))
  })

  it('queues a save with the Glassy and account it was made for', async () => {
    const { enqueue } = await import('../../lib/offlineQueue.js')
    const { getApiContext } = await import('../../lib/auth.js')
    const { planBackgroundSaveFailure } = await import('../savePolicy.js')
    getApiContext.mockResolvedValueOnce({ baseUrl: 'https://clear.glassy.fyi/', activeAccountId: 'acct-9' })
    saveNote.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 503 }))
    planBackgroundSaveFailure.mockReturnValueOnce({ kind: 'retryable', queue: true })
    enqueue.mockResolvedValueOnce({ id: 'q1' })

    const res = await sendMessage({ type: 'SAVE_NOTE', payload: { title: 'n', content: 'x' } })

    expect(res).toMatchObject({ ok: true, queued: true })
    expect(enqueue).toHaveBeenCalledWith('note', expect.any(Object), { baseUrl: 'https://clear.glassy.fyi', accountId: 'acct-9' })
  })
})

describe('service-worker.js — popup save offline-queue parity', () => {
  it('queues a popup SAVE_CAPTURE on a retryable failure and reports queued', async () => {
    const { planBackgroundSaveFailure } = await import('../savePolicy.js')
    const { enqueue } = await import('../../lib/offlineQueue.js')
    planBackgroundSaveFailure.mockReturnValueOnce({ kind: 'retryable', queue: true })
    saveCapture.mockRejectedValueOnce(Object.assign(new Error('offline'), { status: 0 }))

    const result = await sendMessage({
      type: 'SAVE_CAPTURE',
      payload: { sourceUrl: 'https://example.com/post', title: 'Offline save' },
    })

    expect(result).toMatchObject({ ok: true, queued: true })
    expect(enqueue).toHaveBeenCalledWith(
      'capture',
      expect.objectContaining({ sourceUrl: 'https://example.com/post' }),
      { baseUrl: 'https://app.glassy.fyi', accountId: null }
    )
  })

  it('does not queue when the failure policy says not to (e.g. entitlement)', async () => {
    const { planBackgroundSaveFailure } = await import('../savePolicy.js')
    const { enqueue } = await import('../../lib/offlineQueue.js')
    planBackgroundSaveFailure.mockReturnValueOnce({ kind: 'entitlement', queue: false })
    saveCapture.mockRejectedValueOnce(Object.assign(new Error('Keep required'), { status: 403 }))

    const result = await sendMessage({
      type: 'SAVE_CAPTURE',
      payload: { sourceUrl: 'https://example.com/post', title: 'X' },
    })

    expect(result).toMatchObject({ ok: false, status: 403, kind: 'entitlement' })
    expect(enqueue).not.toHaveBeenCalled()
  })
})

describe('session renewal wiring', () => {
  it('schedules the renew alarm and renews on its tick', async () => {
    const { renewSessionIfDue } = await import('../../lib/auth.js')
    for (const fn of handlers.onInstalled) fn()
    await new Promise(r => setTimeout(r, 0))
    expect(renewSessionIfDue).toHaveBeenCalled()
    expect(chrome.alarms.create).toHaveBeenCalledWith('glassy_session_renew', expect.objectContaining({ periodInMinutes: 360 }))
    renewSessionIfDue.mockClear()
    for (const fn of handlers.onAlarm) await fn({ name: 'glassy_session_renew' })
    expect(renewSessionIfDue).toHaveBeenCalledTimes(1)
  })
})

describe('service-worker.js — one failing save does not hold up the rest', () => {
  it('sends the next save on the next tick while the first one waits', async () => {
    const { applyFlushOutcomes } = await import('../../lib/offlineQueue.js')
    const { planQueueFailure } = await import('../savePolicy.js')
    const now = Date.now()
    // First save already failed and waits; the second is due.
    getQueue.mockResolvedValueOnce([
      { id: 'stuck', type: 'capture', payload: { sourceUrl: 'https://a.example' }, attempts: 7, nextAttemptAt: now + 3_600_000 },
      { id: 'fine', type: 'capture', payload: { sourceUrl: 'https://b.example' }, attempts: 7, nextAttemptAt: now - 1 },
    ])
    planQueueFailure.mockReturnValue({ action: 'drop', kind: 'fatal' })

    await handlers.onAlarm[0]({ name: 'glassy_offline_sync' })

    expect(saveCapture).toHaveBeenCalledTimes(1)
    expect(saveCapture.mock.calls[0][0]).toEqual({ sourceUrl: 'https://b.example' })
    expect([...applyFlushOutcomes.mock.calls[0][0].remove]).toEqual(['fine'])
  })
})

describe('service-worker.js — the queue alarm runs only while saves wait', () => {
  it('stops the alarm when the queue is empty and starts it when a save is queued', async () => {
    getQueue.mockResolvedValueOnce([])
    await handlers.onAlarm[0]({ name: 'glassy_offline_sync' })
    expect(chromeMock.alarms.clear).toHaveBeenCalledWith('glassy_offline_sync')

    const { planBackgroundSaveFailure } = await import('../savePolicy.js')
    const { enqueue } = await import('../../lib/offlineQueue.js')
    saveNote.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 503 }))
    planBackgroundSaveFailure.mockReturnValueOnce({ kind: 'retryable', queue: true })
    enqueue.mockResolvedValueOnce({ id: 'q1' })
    chromeMock.alarms.get.mockResolvedValueOnce(null)
    await sendMessage({ type: 'SAVE_NOTE', payload: { title: 'n', content: 'x' } })
    expect(chromeMock.alarms.create).toHaveBeenCalledWith('glassy_offline_sync', { periodInMinutes: 1 })
  })

  it('signing out also clears the account\'s caches, drafts and pending clips', async () => {
    await sendMessage({ type: 'LOGOUT' })
    expect(chromeMock.storage.local.remove).toHaveBeenCalledWith(expect.arrayContaining(['glassy_note_draft', 'glassy_pending_screenshot']))
  })
})
