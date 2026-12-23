import React, { useCallback, useEffect, useRef, useState } from 'react'
import { cancelConnect, checkAuth, getConnectState, startConnect } from '../hooks/useExtensionBridge.js'
import { CONNECT_KEY, publicState } from '../../lib/connect.js'
import { glassyName } from '../../lib/connection.js'

const title = { fontWeight: 700, fontSize: 16, color: 'rgba(255,255,255,0.92)', letterSpacing: '-0.01em', textAlign: 'center' }
const body = { fontSize: 12, lineHeight: 1.5, color: 'rgba(255,255,255,0.7)', textAlign: 'center' }
const link = { background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#a5b4fc', padding: 4 }

/**
 * Connect by choosing Allow in Glassy. The background worker does it (lib/connect.js); this
 * shows where it is, also when the popup was closed and opened again meanwhile.
 */
export default function ConnectCard({ way, serverUrl, auto, onConnected, onUsePassword, onWaiting }) {
  const [state, setState] = useState({ phase: 'idle' })
  const name = glassyName(serverUrl)
  const doneRef = useRef(false)

  const connected = useCallback(async () => {
    if (doneRef.current) return
    doneRef.current = true
    const res = await checkAuth().catch(() => null)
    if (res?.authenticated) onConnected(res.user)
    else {
      // Turned off since: 'connected' is old news.
      doneRef.current = false
      setState({ phase: 'idle' })
    }
  }, [onConnected])

  useEffect(() => {
    let alive = true
    getConnectState().then((r) => {
      if (!alive || !r?.state) return
      setState(r.state)
      if (r.state.phase === 'connected') connected()
    }).catch(() => {})
    const onChanged = (changes, area) => {
      if (area !== 'session' || !changes?.[CONNECT_KEY]) return
      const next = publicState(changes[CONNECT_KEY].newValue)
      setState(next)
      if (next.phase === 'connected') connected()
    }
    const events = globalThis.chrome?.storage?.onChanged
    events?.addListener?.(onChanged)
    return () => { alive = false; events?.removeListener?.(onChanged) }
  }, [connected])

  async function start() {
    setState({ phase: 'starting' })
    const r = await startConnect().catch(() => null)
    if (r?.state) setState(r.state)
    else setState({ phase: 'stopped', message: 'Capture couldn’t start connecting. Close it, open it again and choose Connect.' })
  }

  // The person already chose Connect on "Glassy Desktop is open on this computer".
  const autoRef = useRef(auto)
  useEffect(() => { if (autoRef.current) { autoRef.current = false; start() } }, [])
  const waiting = state.phase === 'code' || state.phase === 'window'
  useEffect(() => { onWaiting?.(waiting) }, [waiting, onWaiting])

  async function cancel() {
    await cancelConnect().catch(() => {})
    setState({ phase: 'idle' })
  }

  if (state.phase === 'code') {
    return (
      <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={title}>Choose Allow in Glassy</div>
        <div aria-label={`Code ${[...state.code].join(' ')}`} style={{
          textAlign: 'center', fontSize: 30, fontWeight: 700, letterSpacing: '0.24em', textIndent: '0.24em', color: '#fff',
          padding: '14px 0', borderRadius: 12, background: 'rgba(99,102,241,0.14)', border: '1px solid rgba(129,140,248,0.4)',
        }}>
          {state.code}
        </div>
        <div style={body}>
          {name} is showing this code. Check that it matches. Nothing is shared until you choose Allow.
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 14 }}>
          <button type="button" style={link} onClick={() => chrome.tabs.create({ url: serverUrl })}>Open Glassy in a tab</button>
          <button type="button" style={link} onClick={cancel}>Cancel</button>
        </div>
      </div>
    )
  }

  if (state.phase === 'window') {
    return (
      <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={title}>Continue in the Glassy window</div>
        <div style={body}>Sign in there if you’re asked to, then choose Allow. Capture connects by itself.</div>
        <button type="button" style={link} onClick={cancel}>Cancel</button>
      </div>
    )
  }

  const busy = state.phase === 'starting' || state.phase === 'connected'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={title}>Connect to {name}</div>
      <div style={body}>
        {way === 'code'
          ? 'Choose Connect here, then Allow in Glassy. There is no password to type.'
          : 'Glassy opens in a window. Choose Allow there and you’re connected.'}
      </div>
      {state.phase === 'stopped' && state.message && (
        <div role="alert" style={{ fontSize: 12, lineHeight: 1.5, color: '#fcd34d', textAlign: 'center' }}>{state.message}</div>
      )}
      <button type="button" className="btn-accent" onClick={start} disabled={busy} autoFocus>
        {busy ? <span className="spinner" /> : null}
        {busy ? 'Connecting…' : 'Connect'}
      </button>
      <button type="button" style={link} onClick={onUsePassword}>Use email and password instead</button>
    </div>
  )
}
