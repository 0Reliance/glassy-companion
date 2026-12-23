import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readServerInput, checkGlassyAt, addressProblem, glassyName, localPermissionOrigin } from '../connection.js'

describe('readServerInput', () => {
  it.each([
    ['127.0.0.1:41625', 'http://127.0.0.1:41625'],
    ['192.168.1.20:3010/#/notes', 'http://192.168.1.20:3010'],
    ['http://127.0.0.1:41625/#/extension', 'http://127.0.0.1:41625'],
    ['notes.example.com', 'https://notes.example.com'],
    ['box.tail1.ts.net', 'https://box.tail1.ts.net'],
    ['glassy.fyi', 'https://app.glassy.fyi'],
    ['https://www.glassy.fyi/', 'https://app.glassy.fyi'],
    ['  https://clear.glassy.fyi/  ', 'https://clear.glassy.fyi'],
  ])('%s', (typed, address) => expect(readServerInput(typed)).toBe(address))

  it.each(['', '   ', 'not an address', 'https://a:b@example.com', null])('refuses %s', (t) => expect(readServerInput(t)).toBeNull())
})

describe('checkGlassyAt', () => {
  const json = (body, ok = true) => ({ ok, json: async () => body })
  beforeEach(() => { globalThis.fetch = vi.fn() })

  it('knows a Glassy by its capabilities', async () => {
    fetch.mockResolvedValueOnce(json({ capabilities: {} }))
    expect((await checkGlassyAt('https://x.test')).ok).toBe(true)
  })
  it('knows an older Glassy by its health check', async () => {
    fetch.mockResolvedValueOnce(json(null, false)).mockResolvedValueOnce(json({ status: 'ok' }))
    expect((await checkGlassyAt('https://x.test')).ok).toBe(true)
  })
  it('tells another program from no answer', async () => {
    fetch.mockResolvedValue(json({ hello: 1 }))
    expect(await checkGlassyAt('https://x.test')).toEqual({ ok: false, reason: 'not-glassy' })
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await checkGlassyAt('https://x.test')).toEqual({ ok: false, reason: 'no-answer' })
  })
  it('never asks an address it may not use', async () => {
    expect(await checkGlassyAt('http://example.com')).toEqual({ ok: false, reason: 'not-allowed' })
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('words', () => {
  it('names the place and says what to do', () => {
    expect(glassyName('http://127.0.0.1:41625')).toBe('Glassy on this computer')
    expect(addressProblem('no-answer', 'http://127.0.0.1:1')).toMatch(/Open Glassy on this computer/)
    expect(addressProblem('no-answer', 'https://x.test')).not.toMatch(/this computer/)
  })
  it('asks for access to this computer only', () => {
    expect(localPermissionOrigin('http://127.0.0.1:41625')).toBe('http://127.0.0.1/*')
    expect(localPermissionOrigin('https://x.test')).toBeNull()
  })
})
