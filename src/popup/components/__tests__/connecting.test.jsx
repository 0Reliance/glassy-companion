// @vitest-environment jsdom
/** Choosing a Glassy, signing in with a code, and what is said when Glassy doesn't answer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

const checkGlassyAt = vi.fn()
const switchServer = vi.fn(async () => ({ ok: true }))
const getQueueLength = vi.fn(async () => ({ count: 0, elsewhere: 0 }))
const startConnect = vi.fn()
const getConnectState = vi.fn(async () => ({ state: { phase: 'idle' } }))
const checkAuth = vi.fn(async () => ({ authenticated: true, user: { id: 'u1' } }))
const login = vi.fn()
const loginWithCode = vi.fn()
const getBaseUrl = vi.fn(async () => 'https://app.glassy.fyi')

vi.mock('../../../lib/connection.js', async (importOriginal) => ({
  ...(await importOriginal()),
  checkGlassyAt: (...a) => checkGlassyAt(...a),
  needsLocalPermission: vi.fn(async () => false),
}))
vi.mock('../../hooks/useExtensionBridge.js', () => ({
  switchServer: (...a) => switchServer(...a),
  getQueueLength: (...a) => getQueueLength(...a),
  startConnect: (...a) => startConnect(...a),
  getConnectState: (...a) => getConnectState(...a),
  cancelConnect: vi.fn(async () => ({ ok: true })),
  checkAuth: (...a) => checkAuth(...a),
}))
const findGlassy = vi.fn(async () => null)
vi.mock('../../../lib/home.js', () => ({ findGlassy: (...a) => findGlassy(...a) }))
vi.mock('../../../lib/auth.js', () => ({
  login: (...a) => login(...a),
  loginWithCode: (...a) => loginWithCode(...a),
  getBaseUrl: (...a) => getBaseUrl(...a),
}))

const { default: LoginCard } = await import('../LoginCard.jsx')
const { default: ServerPicker } = await import('../ServerPicker.jsx')
const { default: ConnectionNotice } = await import('../ConnectionNotice.jsx')

let container, root
beforeEach(() => {
  vi.clearAllMocks()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

const render = (el) => act(async () => { root.render(el) })
const text = () => container.textContent
const type = (selector, value) => act(async () => {
  const input = container.querySelector(selector)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
const click = (label) => act(async () => {
  const button = [...container.querySelectorAll('button')].find(b => b.textContent === label)
  expect(button, `no "${label}" button`).toBeTruthy()
  button.click()
})

describe('ServerPicker', () => {
  it('changes nothing until that Glassy answers', async () => {
    checkGlassyAt.mockResolvedValueOnce({ ok: false, reason: 'no-answer' })
    const onDone = vi.fn()
    await render(createElement(ServerPicker, { current: 'http://127.0.0.1:41999', onDone, onCancel: vi.fn() }))
    await click('Use this Glassy')
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/No Glassy is answering/)
    expect(switchServer).not.toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('takes an address without http:// and uses it once it answers', async () => {
    checkGlassyAt.mockResolvedValueOnce({ ok: true })
    const onDone = vi.fn()
    await render(createElement(ServerPicker, { current: 'http://127.0.0.1:41999', onDone, onCancel: vi.fn() }))
    await type('#companion-server', '127.0.0.1:41625')
    await click('Use this Glassy')
    expect(switchServer).toHaveBeenCalledWith('http://127.0.0.1:41625')
    expect(onDone).toHaveBeenCalledWith('http://127.0.0.1:41625')
  })
})

const older = { ok: true, manifest: null }
const allows = (nearby) => ({ ok: true, manifest: { capabilities: { browserConnect: { available: true, nearby } } } })

describe('LoginCard', () => {
  beforeEach(() => { checkGlassyAt.mockResolvedValue(older) })

  it('offers Allow where Glassy can, and keeps email and password one step away', async () => {
    checkGlassyAt.mockResolvedValue(allows(true))
    startConnect.mockResolvedValueOnce({ state: { phase: 'code', code: 'KTMW' } })
    await render(createElement(LoginCard, { onLoginSuccess: vi.fn() }))
    expect(container.querySelector('input[type="password"]')).toBeNull()
    await click('Use email and password instead')
    expect(container.querySelector('input[type="password"]')).toBeTruthy()
    await click('Connect without a password')
    await click('Connect')
    expect(text()).toContain('KTMW')
    expect(text()).toContain('Choose Allow in Glassy')
  })

  it('finishes by itself when the person chose Allow', async () => {
    checkGlassyAt.mockResolvedValue(allows(false))
    const listeners = []
    globalThis.chrome = { storage: { onChanged: { addListener: (f) => listeners.push(f), removeListener: vi.fn() } } }
    const onLoginSuccess = vi.fn()
    await render(createElement(LoginCard, { onLoginSuccess }))
    await act(async () => listeners.forEach((f) => f({ glassy_connect: { newValue: { phase: 'connected' } } }, 'session')))
    expect(onLoginSuccess).toHaveBeenCalledWith({ id: 'u1' })
    delete globalThis.chrome
  })

  it('offers Connect again after the browser was turned off in Glassy', async () => {
    checkGlassyAt.mockResolvedValue(allows(true))
    getConnectState.mockResolvedValueOnce({ state: { phase: 'connected' } })
    checkAuth.mockResolvedValueOnce({ authenticated: false })
    const onLoginSuccess = vi.fn()
    await render(createElement(LoginCard, { onLoginSuccess }))
    expect(onLoginSuccess).not.toHaveBeenCalled()
    expect([...container.querySelectorAll('button')].find((b) => b.textContent === 'Connect').disabled).toBe(false)
  })

  it('says when that Glassy isn’t answering instead of asking for a password', async () => {
    checkGlassyAt.mockResolvedValue({ ok: false, reason: 'no-answer' })
    await render(createElement(LoginCard, { onLoginSuccess: vi.fn() }))
    expect(text()).toContain('Glassy isn’t answering')
    expect(container.querySelector('input[type="password"]')).toBeNull()
  })

  it('offers Glassy Desktop when it is open here, and goes straight on to Allow', async () => {
    checkGlassyAt.mockResolvedValue(allows(true))
    findGlassy.mockResolvedValue({ baseUrl: 'http://127.0.0.1:43210', where: 'desktop' })
    startConnect.mockResolvedValueOnce({ state: { phase: 'code', code: 'KTMW' } })
    await render(createElement(LoginCard, { onLoginSuccess: vi.fn() }))
    expect(text()).toContain('Glassy Desktop is open on this computer')
    await click('Connect')
    expect(switchServer).toHaveBeenCalledWith('http://127.0.0.1:43210')
    expect(startConnect).toHaveBeenCalledTimes(1)
    expect(text()).toContain('KTMW')
    expect(text()).not.toContain('Glassy Desktop is open')
    findGlassy.mockResolvedValue(null)
  })

  it('asks for the code, then signs in with it', async () => {
    login.mockResolvedValueOnce({ ok: false, needsCode: true, mfaToken: 'mfa1' })
    loginWithCode.mockResolvedValueOnce({ ok: true, user: { id: 'u1' } })
    const onLoginSuccess = vi.fn()
    await render(createElement(LoginCard, { onLoginSuccess }))
    await type('#companion-email', 'a@example.com')
    await type('#companion-password', 'pw')
    await click('Sign in')
    expect(text()).toContain('Enter your code')
    expect(onLoginSuccess).not.toHaveBeenCalled()
    await type('#companion-code', '123456')
    await click('Sign in')
    expect(loginWithCode).toHaveBeenCalledWith('mfa1', '123456')
    expect(onLoginSuccess).toHaveBeenCalledWith({ id: 'u1' })
  })

  it('says which Glassy waiting saves belong to', async () => {
    getQueueLength.mockResolvedValueOnce({ count: 3, elsewhere: 3, elsewhereUrl: 'http://127.0.0.1:41625' })
    await render(createElement(LoginCard, { onLoginSuccess: vi.fn() }))
    expect(text()).toContain('3 saves are waiting for 127.0.0.1:41625')
  })
})

describe('ConnectionNotice', () => {
  it('names the Glassy, counts what is waiting and checks again', async () => {
    getBaseUrl.mockResolvedValueOnce('http://127.0.0.1:41625')
    getQueueLength.mockResolvedValueOnce({ count: 2 })
    const onCheckAgain = vi.fn(async () => {})
    await render(createElement(ConnectionNotice, { onCheckAgain }))
    expect(text()).toContain('Glassy on this computer isn’t answering')
    expect(text()).toContain('2 saves are waiting here')
    await click('Check again')
    expect(onCheckAgain).toHaveBeenCalledTimes(1)
  })
})
