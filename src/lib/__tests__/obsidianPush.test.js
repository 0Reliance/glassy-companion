import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../obsidianBridge.js', () => ({
  getBridgeSettings: async () => ({ enabled: true, url: 'http://127.0.0.1:27123/', token: 'key', clipsPath: 'My Clips' }),
}))

const { pushCaptureToVault } = await import('../obsidianPush.js')

/**
 * Obsidian's Local REST API as it answered on a real vault (Obsidian 1.16.2, 2027-01-01):
 * PUT replaces, POST makes a missing file and adds to an existing one, and If-None-Match is
 * ignored before version 5.5.
 */
function fakeVault({ honoursConditions }) {
  const files = new Map()
  const methods = []
  globalThis.fetch = vi.fn(async (url, { method, body, headers }) => {
    const name = decodeURIComponent(new URL(url).pathname.replace('/vault/', ''))
    methods.push(method)
    const answer = (status, text = '') => ({ ok: status < 300, status, text: async () => text, headers: { forEach() {} } })
    if (method === 'GET') return files.has(name) ? answer(200, files.get(name)) : answer(404, '{"errorCode":40400}')
    if (honoursConditions && headers['If-None-Match'] === '*' && files.has(name)) return answer(412)
    if (method === 'PUT') files.set(name, body)
    if (method === 'POST') files.set(name, files.has(name) ? `${files.get(name)}\n${body}` : body)
    return answer(204)
  })
  return { files, methods }
}

const day = new Date().toISOString().slice(0, 10)
const capture = (over = {}) => ({ title: 'Release notes', contentMarkdown: 'First page', sourceUrl: 'https://a.example/1', capturedAt: '2027-01-01T08:00:00Z', ...over })

describe.each([
  ['version 5.5 and later', true],
  ['older versions', false],
])('pushCaptureToVault, %s', (_name, honoursConditions) => {
  let vault
  beforeEach(() => { vault = fakeVault({ honoursConditions }) })

  it('keeps two pages that share a title on one day', async () => {
    const first = await pushCaptureToVault(capture())
    const second = await pushCaptureToVault(capture({ contentMarkdown: 'Another page', sourceUrl: 'https://b.example/2' }))
    expect(first).toEqual({ ok: true, path: `My Clips/Release-notes-${day}.md`, error: null })
    expect(second).toEqual({ ok: true, path: `My Clips/Release-notes-${day} (1).md`, error: null })
    expect(vault.files.get(first.path)).toContain('First page')
    expect(vault.files.get(first.path)).not.toContain('Another page')
    expect(vault.files.get(second.path)).toContain('Another page')
  })

  it('leaves the person’s own note with that name alone', async () => {
    const name = `My Clips/Release-notes-${day}.md`
    vault.files.set(name, 'mine')
    expect((await pushCaptureToVault(capture())).path).toBe(`My Clips/Release-notes-${day} (1).md`)
    expect(vault.files.get(name)).toBe('mine')
  })

  it('makes no second file when the same page is saved again', async () => {
    await pushCaptureToVault(capture())
    const again = await pushCaptureToVault(capture({ capturedAt: '2027-01-01T09:30:00Z' }))
    expect(again).toEqual({ ok: true, path: `My Clips/Release-notes-${day}.md`, error: null })
    expect(vault.files.size).toBe(1)
  })

  it('never uses PUT, which replaces', async () => {
    await pushCaptureToVault(capture())
    await pushCaptureToVault(capture({ contentMarkdown: 'Another page' }))
    expect(vault.methods).not.toContain('PUT')
  })
})

it('writes nothing when Obsidian’s answer is neither yes nor no', async () => {
  const methods = []
  globalThis.fetch = vi.fn(async (_url, { method }) => {
    methods.push(method)
    return { ok: false, status: 500, text: async () => 'broken', headers: { forEach() {} } }
  })
  expect(await pushCaptureToVault(capture())).toEqual({ ok: false, path: null, error: 'HTTP 500: broken' })
  expect(methods).toEqual(['GET'])
})
