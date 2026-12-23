// @vitest-environment jsdom
/** Choosing a Glassy, signing in with a code, and what is said when Glassy doesn't answer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

const checkGlassyAt = vi.fn()
const switchServer = vi.fn(async () => ({ ok: true }))
const getQueueLength = vi.fn(async () => ({ count: 0, elsewhere: 0 }))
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
}))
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

describe('LoginCard', () => {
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
