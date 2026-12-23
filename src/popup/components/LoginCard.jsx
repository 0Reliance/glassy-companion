import React, { useState, useEffect, useCallback, useRef } from 'react'
import { login, loginWithCode, getBaseUrl } from '../../lib/auth.js'
import { getQueueLength, switchServer } from '../hooks/useExtensionBridge.js'
import ServerPicker from './ServerPicker.jsx'
import ConnectCard from './ConnectCard.jsx'
import FoundGlassy, { useFoundGlassy } from './FoundGlassy.jsx'
import { DEFAULT_BASE_URL } from '../../lib/constants.js'
import { checkGlassyAt, glassyName, isThisComputer } from '../../lib/connection.js'
import { connectWay } from '../../lib/connect.js'

/** Strip the scheme for a compact host display (e.g. "clear.glassy.fyi"). */
function displayHost(url) {
  try { return new URL(url).host } catch { return url }
}

export default function LoginCard({ onLoginSuccess, connectNow = false }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  // Set while an account with two-step sign-in is being asked for its code.
  const [mfaToken, setMfaToken] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Chosen BEFORE signing in, so people with their own Glassy never have to sign in to the
  // default one first.
  const [serverUrl, setServerUrl] = useState(null)
  const [editingServer, setEditingServer] = useState(false)
  const [elsewhere, setElsewhere] = useState(null)
  // How this Glassy is connected to: 'checking', 'code' or 'window' (Allow, lib/connect.js),
  // 'password' (an older Glassy, or the person's choice), or 'no-answer'.
  const [way, setWay] = useState('checking')
  const [usePassword, setUsePassword] = useState(false)
  const checkRef = useRef(0)
  const [auto, setAuto] = useState(connectNow)
  const [waiting, setWaiting] = useState(false)
  const found = useFoundGlassy(serverUrl)

  useEffect(() => {
    getBaseUrl().then(setServerUrl).catch(() => setServerUrl(DEFAULT_BASE_URL))
  }, [])

  const check = useCallback(async (url) => {
    const mine = ++checkRef.current
    setWay('checking')
    const found = await checkGlassyAt(url)
    if (mine !== checkRef.current) return
    setWay(found.ok ? connectWay(found.manifest) : 'no-answer')
  }, [])
  useEffect(() => { if (serverUrl) check(serverUrl) }, [serverUrl, check])
  useEffect(() => {
    if (!serverUrl) return
    getQueueLength()
      .then((r) => setElsewhere(r?.elsewhere ? { count: r.elsewhere, url: r.elsewhereUrl } : null))
      .catch(() => {})
  }, [serverUrl])

  async function useFound(url) {
    const res = await switchServer(url)
    if (!res?.ok) throw new Error('not switched')
    startOver()
    setUsePassword(false)
    setAuto(true)
    // Together with the address, so Connect never starts from the last one's answer.
    setWay('checking')
    setServerUrl(url)
  }

  function startOver() {
    setMfaToken(null)
    setCode('')
    setError('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (mfaToken ? !code.trim() : (!email || !password)) return
    setLoading(true)
    setError('')
    try {
      const result = mfaToken
        ? await loginWithCode(mfaToken, code)
        : await login(email.trim().toLowerCase(), password)
      if (result.needsCode) {
        setMfaToken(result.mfaToken)
        setPassword('')
        return
      }
      if (!result.ok) {
        setError(result.error)
        return
      }
      onLoginSuccess(result.user)
    } catch {
      setError('Capture couldn’t finish signing in. Close it, open it again and sign in once more.')
    } finally {
      setLoading(false)
    }
  }

  if (editingServer) {
    return (
      <div className="animate-in" style={{ paddingTop: 4 }}>
        <ServerPicker
          current={serverUrl || DEFAULT_BASE_URL}
          found={found?.baseUrl}
          onCancel={() => setEditingServer(false)}
          onDone={(url) => { setAuto(false); setServerUrl(url); setEditingServer(false); setUsePassword(false); startOver() }}
        />
      </div>
    )
  }

  const canAllow = way === 'code' || way === 'window'
  const showForm = way === 'password' || (canAllow && usePassword)

  return (
    <div className="animate-in" style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 4 }}>
      {found && !waiting && !mfaToken && (
        <FoundGlassy found={found} onUse={useFound} />
      )}
      {way === 'checking' && (
        <div role="status" style={{ textAlign: 'center', padding: '22px 0', fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
          Looking for {glassyName(serverUrl || DEFAULT_BASE_URL)}…
        </div>
      )}
      {way === 'no-answer' && (
        <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: 16, color: 'rgba(255,255,255,0.92)' }}>{glassyName(serverUrl)} isn’t answering</div>
          <div style={{ fontSize: 12, lineHeight: 1.5, color: '#fcd34d' }}>
            {isThisComputer(serverUrl)
              ? 'It may be closed. Open it, then check again.'
              : 'Check your connection, and that the address below is right.'}
          </div>
          <button type="button" className="btn-accent" onClick={() => check(serverUrl)}>Check again</button>
        </div>
      )}
      {canAllow && !usePassword && (
        <ConnectCard key={serverUrl} way={way} serverUrl={serverUrl} auto={auto} onWaiting={setWaiting} onConnected={onLoginSuccess} onUsePassword={() => setUsePassword(true)} />
      )}
      {showForm && (<>
      {/* Heading — header already shows the brand chip, so keep this lean. */}
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontWeight: 700, fontSize: 16, color: 'rgba(255,255,255,0.92)', letterSpacing: '-0.01em' }}>
          {mfaToken ? 'Enter your code' : 'Sign in to Glassy'}
        </div>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>
          {mfaToken
            ? 'Use the six-digit code from your authenticator app, or a recovery code.'
            : 'Save bookmarks, notes, and pages from anywhere.'}
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {mfaToken ? (
          <div>
            <label htmlFor="companion-code" style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.6)', marginBottom: 5 }}>
              Code
            </label>
            <input
              id="companion-code"
              name="code"
              className="glass-input"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code"
              autoFocus
              disabled={loading}
              style={{ width: '100%', boxSizing: 'border-box', letterSpacing: '0.12em' }}
            />
          </div>
        ) : (<>
        <div>
          <label htmlFor="companion-email" style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.45)', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Email
          </label>
          <input
            id="companion-email"
            name="email"
            className="glass-input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            autoFocus
            disabled={loading}
            style={{ width: '100%', boxSizing: 'border-box' }}
          />
        </div>
        <div>
          <label htmlFor="companion-password" style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.45)', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Password
          </label>
          <input
            id="companion-password"
            name="password"
            className="glass-input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            disabled={loading}
            style={{ width: '100%', boxSizing: 'border-box' }}
          />
        </div>
        </>)}

        {error && (
          <div role="alert" style={{
            background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)',
            borderRadius: 8, padding: '8px 12px',
            fontSize: 12, color: '#fca5a5',
          }}>
            {error}
          </div>
        )}

        <button type="submit" className="btn-accent" disabled={loading || (mfaToken ? !code.trim() : !email || !password)} style={{ marginTop: 4 }}>
          {loading ? <span className="spinner" /> : null}
          {loading ? 'Signing in…' : 'Sign in'}
        </button>

        {mfaToken ? (
          <button type="button" onClick={startOver} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#a5b4fc' }}>
            Use a different account
          </button>
        ) : (
          <div style={{ textAlign: 'center', fontSize: 11, color: 'rgba(255,255,255,0.5)', marginTop: 2 }}>
            You’ll stay signed in on this device.
          </div>
        )}
      </form>
      {canAllow && !mfaToken && (
        <button type="button" onClick={() => { setUsePassword(false); startOver() }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#a5b4fc' }}>
          Connect without a password
        </button>
      )}
      </>)}

      {/* Server selector — available before login to avoid the sign-in/switch/
          sign-out dance when pointing at a self-hosted or Clear instance. */}
      <div style={{
        background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)',
        borderRadius: 10, padding: '10px 12px',
      }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Saving to
              </div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }}>
                {serverUrl ? displayHost(serverUrl) : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditingServer(true)}
              style={{
                flexShrink: 0, padding: '5px 10px', borderRadius: 7, cursor: 'pointer', fontSize: 11,
                background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.10)',
                color: 'rgba(255,255,255,0.6)', fontWeight: 500,
              }}
            >
              Change
            </button>
          </div>
      </div>

      {elsewhere && (
        <div style={{ fontSize: 11.5, lineHeight: 1.5, color: 'rgba(255,255,255,0.65)' }}>
          {elsewhere.count === 1 ? '1 save is' : `${elsewhere.count} saves are`} waiting for {displayHost(elsewhere.url)}. {elsewhere.count === 1 ? 'It sends' : 'They send'} when you sign in there again.
        </div>
      )}

      {/* Footer link */}
      <div style={{ textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,0.35)', paddingBottom: 4 }}>
        Don't have an account?{' '}
        <a
          href="https://glassy.fyi"
          target="_blank"
          rel="noreferrer"
          style={{ color: '#818cf8', textDecoration: 'none' }}
          onClick={(e) => { e.preventDefault(); chrome.tabs.create({ url: 'https://glassy.fyi' }) }}
        >
          Get Glassy
        </a>
      </div>
    </div>
  )
}
